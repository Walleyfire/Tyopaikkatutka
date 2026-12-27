use fs2::FileExt;
use serde_json::{json, Value};
use std::{fs::{self, File, OpenOptions}, io::{BufRead, BufReader, Write}, path::PathBuf, process::{Command, Stdio}};
#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[derive(Clone, Debug)]
pub struct Engine {
    pub program: PathBuf,
    pub script: Option<PathBuf>,
    pub data: PathBuf,
}

impl Engine {
    pub fn lock(&self) -> Result<File, String> {
        fs::create_dir_all(&self.data).map_err(|e| e.to_string())?;
        let file = OpenOptions::new().create(true).truncate(false).read(true).write(true)
            .open(self.data.join("desktop.lock")).map_err(|e| e.to_string())?;
        file.try_lock_exclusive().map_err(|_| "Toinen Työpaikkatutkan toiminto on käynnissä. Yritä uudelleen myöhemmin.".to_string())?;
        Ok(file)
    }

    fn worker(&self, action: &str, payload: &Value, progress: &(impl Fn(String) + Sync)) -> Result<Value, String> {
        let mut command = Command::new(&self.program);
        if let Some(script) = &self.script { command.arg(script); }
        command.arg(action).env("TYOPAIKKATUTKA_DATA_DIR", &self.data)
            .env("PYTHONUTF8", "1").stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
        #[cfg(windows)]
        command.creation_flags(0x08000000); // CREATE_NO_WINDOW
        let mut child = command.spawn().map_err(|e| format!("Hakumoottoria ei voitu käynnistää: {e}"))?;
        let mut input = child.stdin.take().ok_or("Hakumoottorin syöte puuttuu")?;
        if let Err(e) = input.write_all(payload.to_string().as_bytes()) {
            let _ = child.kill(); let _ = child.wait();
            return Err(e.to_string());
        }
        drop(input);
        let stdout = child.stdout.take().ok_or("Hakumoottorin tuloste puuttuu")?;
        let mut result = None;
        let mut error = None;
        for line in BufReader::new(stdout).lines() {
            match line {
                Ok(line) => {
                    let parsed: Value = match serde_json::from_str(&line) {
                        Ok(v) => v, Err(_) => continue,
                    };
                    match parsed["event"].as_str() {
                        Some("progress") => progress(parsed["value"].as_str().unwrap_or("").to_string()),
                        Some("result") => result = Some(parsed["value"].clone()),
                        Some("error") => error = Some(parsed["value"].as_str().unwrap_or("Tuntematon virhe").to_string()),
                        _ => {}
                    }
                }
                Err(e) => { error = Some(e.to_string()); break; }
            }
        }
        let status = child.wait().map_err(|e| e.to_string())?;
        if let Some(error) = error { return Err(error); }
        if !status.success() { return Err(format!("Hakumoottori keskeytyi ({status}). Katso logs-kansio.")); }
        result.ok_or_else(|| "Hakumoottori ei palauttanut tulosta.".to_string())
    }

    pub fn request(&self, action: &str, payload: &Value, progress: impl Fn(String) + Sync) -> Result<Value, String> {
        let _lock = self.lock()?;
        match action {
            "state" | "save" | "status" | "import" | "open_report" => self.worker(action, payload, &progress),
            "scan" => self.scan(&progress),
            _ => Err("Tuntematon toiminto.".into()),
        }
    }

    fn scan(&self, progress: &(impl Fn(String) + Sync)) -> Result<Value, String> {
        let plan = self.worker("scan_plan", &json!({}), progress)?;
        let sources = plan["sources"].as_array().ok_or("Lähdeluettelo puuttuu")?;
        let config = &plan["config"];
        let mut jobs = Vec::new();
        let mut errors = Vec::new();
        let mut blocked = Vec::new();
        // Keep deterministic source order despite concurrency. One source worker per
        // origin group; never run two LAURA sitemap sources simultaneously.
        let mut pending = sources.iter().enumerate().collect::<Vec<_>>();
        let mut results = vec![None; sources.len()];
        while !pending.is_empty() {
            let mut batch = Vec::new();
            let mut hosts = Vec::new();
            let mut rest = Vec::new();
            for (index, source) in pending {
                let origin = source["sitemap_urls"].get(0).and_then(Value::as_str)
                    .or_else(|| source["url"].as_str()).unwrap_or("");
                let host = origin.split("://").nth(1).unwrap_or(origin).split('/').next().unwrap_or("");
                if batch.len() < 3 && !hosts.contains(&host) {
                    hosts.push(host); batch.push((index, source));
                } else { rest.push((index, source)); }
            }
            pending = rest;
            std::thread::scope(|scope| {
                let handles: Vec<_> = batch.into_iter().map(|(index, source)| {
                    (index, source, scope.spawn(move || self.worker("collect", &json!({"config":config,"source":source}), progress)))
                }).collect();
                for (index, source, handle) in handles {
                    let value = match handle.join() {
                        Ok(Ok(value)) => value,
                        Ok(Err(message)) => json!({"jobs":[],"errors":[format!("{}: {message}",source["name"])],"blocked":[]}),
                        Err(_) => json!({"jobs":[],"errors":[format!("{}: työntekijä keskeytyi",source["name"])],"blocked":[]}),
                    };
                    results[index] = Some(value);
                }
            });
        }
        for item in results.into_iter().flatten() {
            if let Some(values) = item["jobs"].as_array() { jobs.extend(values.iter().cloned()); }
            if let Some(values) = item["errors"].as_array() { errors.extend(values.iter().cloned()); }
            if let Some(values) = item["blocked"].as_array() { blocked.extend(values.iter().cloned()); }
        }
        progress("Pisteytetään ja tallennetaan ilmoitukset…".into());
        self.worker("finalize", &json!({"config":config,"run_id":plan["run_id"],"jobs":jobs,"errors":errors,"blocked":blocked}), progress)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_unknown_command() {
        let temp = std::env::temp_dir().join(format!("tyotutka-core-test-{}",std::process::id()));
        let engine = Engine{program:"not-executed".into(),script:None,data:temp.clone()};
        assert!(engine.request("shell",&json!({}), |_|{}).is_err());
        let _ = fs::remove_dir_all(temp);
    }
    #[test]
    fn lock_and_source_order() {
        let temp = std::env::temp_dir().join(format!("tyotutka-core-order-{}", std::process::id()));
        let _ = fs::remove_dir_all(&temp);
        fs::create_dir_all(&temp).unwrap();
        let script = temp.join("fixture.py");
        fs::write(&script, r#"
import sys,json,time
p=json.load(sys.stdin)
a=sys.argv[1]
if a=="scan_plan":
    v={"config":{},"run_id":1,"sources":[{"name":"first","url":"https://a.example"},{"name":"second","url":"https://b.example"},{"name":"third","url":"https://c.example"},{"name":"fourth","url":"https://a.example"}]}
elif a=="collect":
    if p["source"]["name"]=="first": time.sleep(.15)
    v={"jobs":[p["source"]["name"]],"errors":[],"blocked":[]}
elif a=="finalize":
    v=p["jobs"]
print(json.dumps({"event":"result","value":v}))
"#).unwrap();
        let engine=Engine{program:if cfg!(windows) {"python".into()} else {"python3".into()},script:Some(script),data:temp.clone()};
        let lock=engine.lock().unwrap();
        assert!(engine.request("scan",&json!({}), |_|{}).is_err());
        drop(lock);
        assert_eq!(engine.request("scan",&json!({}), |_|{}).unwrap(), json!(["first","second","third","fourth"]));
        let _=fs::remove_dir_all(temp);
    }
    #[test]
    fn engine_state_and_empty_scan() {
        let temp = std::env::temp_dir().join(format!("tyotutka-core-e2e-{}",std::process::id()));
        let _ = fs::remove_dir_all(&temp);
        let engine = Engine{program:if cfg!(windows) {"python".into()} else {"python3".into()},script:Some(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../engine/bridge.py")),data:temp.clone()};
        let mut config = engine.request("state",&json!({}), |_|{}).unwrap()["config"].clone();
        assert_eq!(config["sources"].as_array().unwrap().len(),24);
        for source in config["sources"].as_array_mut().unwrap() { source["enabled"] = json!(false); }
        engine.request("save",&json!({"config":config}), |_|{}).unwrap();
        let result=engine.request("scan",&json!({}), |_|{}).unwrap();
        assert_eq!(result["found_count"],0);
        let state=engine.request("state",&json!({}), |_|{}).unwrap();
        assert_eq!(state["runs"].as_array().unwrap().len(),1);
        assert!(PathBuf::from(result["report_path"].as_str().unwrap()).exists());
        let _ = fs::remove_dir_all(temp);
    }
}
