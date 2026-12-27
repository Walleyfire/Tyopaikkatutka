#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde_json::{json, Value};
use std::{path::PathBuf, fs::File, sync::Mutex};
use tauri::{Emitter, Manager};
use tyopaikkatutka_core::Engine;

#[tauri::command]
async fn request(app: tauri::AppHandle, engine: tauri::State<'_, Engine>, action: String, payload: Value) -> Result<Value,String> {
    let engine = engine.inner().clone();
    tauri::async_runtime::spawn_blocking(move || engine.request(&action, &payload, |message| {
        let _ = app.emit("scan-progress", message);
    })).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn schedule(enabled: bool, time: String) -> Result<Value,String> {
    #[cfg(windows)] {
        use std::{process::Command, os::windows::process::CommandExt};
        tauri::async_runtime::spawn_blocking(move || {
            let task = "Tyopaikkatutka-2.0.0";
            let mut cmd = Command::new("schtasks.exe");
            cmd.creation_flags(0x08000000);
            if enabled {
                let parts: Vec<_> = time.split(':').collect();
                if parts.len()!=2 || parts.iter().any(|s| s.len()!=2 || !s.bytes().all(|b|b.is_ascii_digit()))
                    || parts[0].parse::<u8>().unwrap_or(99)>23 || parts[1].parse::<u8>().unwrap_or(99)>59 { return Err("Virheellinen aika. Käytä HH:mm.".into()); }
                let exe=std::env::current_exe().map_err(|e|e.to_string())?;
                let run=format!("\"{}\" --scan",exe.display());
                cmd.args(["/Create","/TN",task,"/TR",&run,"/SC","DAILY","/ST",&time,"/F"]);
            } else { cmd.args(["/Delete","/TN",task,"/F"]); }
            let out=cmd.output().map_err(|e|e.to_string())?;
            if !out.status.success(){return Err(format!("Ajastimen muutos epäonnistui: {}",String::from_utf8_lossy(&out.stderr)));}
            Ok(json!({"enabled":enabled,"time":time}))
        }).await.map_err(|e|e.to_string())?
    }
    #[cfg(not(windows))] { let _=(enabled,time); Err("Päivittäinen ajastus on käytettävissä Windowsissa.".into()) }
}

struct UpdateReservation(Mutex<Option<File>>);

#[tauri::command]
fn updates_enabled() -> bool {
    option_env!("TYOPAIKKATUTKA_SIGNED_BUILD") == Some("1")
}

#[tauri::command]
fn reserve_update(engine: tauri::State<'_, Engine>, reservation: tauri::State<'_, UpdateReservation>) -> Result<(),String> {
    let mut slot = reservation.0.lock().map_err(|_| "Päivityslukko ei ole käytettävissä".to_string())?;
    if slot.is_some() { return Err("Päivitys on jo käynnissä.".into()); }
    *slot = Some(engine.lock()?);
    Ok(())
}

#[tauri::command]
fn release_update(reservation: tauri::State<'_, UpdateReservation>) -> Result<(),String> {
    let mut slot = reservation.0.lock().map_err(|_| "Päivityslukko ei ole käytettävissä".to_string())?;
    *slot = None;
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(UpdateReservation(Mutex::new(None)))
        .setup(|app| {
            let data=app.path().app_local_data_dir()?;
            let resource=app.path().resource_dir()?.join("worker");
            let binary=resource.join("tyopaikkatutka-engine").join(if cfg!(windows) {"tyopaikkatutka-engine.exe"} else {"tyopaikkatutka-engine"});
            let (program,script)=if binary.is_file() {
                (binary,None)
            } else if cfg!(debug_assertions) {
                let script=PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../engine/bridge.py");
                (PathBuf::from(if cfg!(windows) {"python"} else {"python3"}),Some(script))
            } else { (binary,None) };
            let engine=Engine{program,script,data};
            app.manage(engine.clone());
            if std::env::args().any(|arg|arg=="--scan") {
                let handle=app.handle().clone();
                std::thread::spawn(move || {
                    let result=engine.request("scan",&json!({}), |_|{});
                    if let Err(ref error)=result {
                        let _=std::fs::write(engine.data.join("scheduled-error.txt"),error);
                    }
                    handle.exit(if result.is_ok(){0}else{1});
                });
            } else if let Some(window)=app.get_webview_window("main"){window.show()?;}
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![request,schedule,updates_enabled,reserve_update,release_update])
        .run(tauri::generate_context!())
        .expect("Työpaikkatutkan käynnistys epäonnistui");
}
