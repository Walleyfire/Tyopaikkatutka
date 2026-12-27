"""Integration tests use only synthetic databases and loopback fixtures."""
import json, os, sqlite3, subprocess, sys, tempfile, unittest
from contextlib import closing
from pathlib import Path
from datetime import datetime
ROOT=Path(__file__).resolve().parents[1]
ENGINE=ROOT/"engine"
def call(data, action, payload=None, check=True):
    env={**os.environ,"TYOPAIKKATUTKA_DATA_DIR":str(data),"PYTHONUTF8":"1"}
    p=subprocess.run([sys.executable,str(ENGINE/"bridge.py"),action], input=json.dumps(payload or {}),text=True,encoding="utf-8",capture_output=True,env=env)
    events=[json.loads(line) for line in p.stdout.splitlines()]
    if check and (p.returncode or events[-1]["event"]!="result"):
        raise AssertionError((p.returncode,p.stdout,p.stderr))
    return events[-1]["value"]
class BridgeTests(unittest.TestCase):
    def test_import_history_and_config_without_touching_original(self):
        with tempfile.TemporaryDirectory() as work:
            old=Path(work)/"old"; new=Path(work)/"new"
            state=call(old,"state")
            config=state["config"]
            config["sources"][0]["enabled"]=False
            config["profile"]["preferred_locations"]=["Vantaa"]
            call(old,"save",{"config":config})
            db=old/"data/jobs.db"
            with closing(sqlite3.connect(db)) as con, con:
                con.execute("""INSERT INTO jobs(fingerprint,canonical_key,url,title,company,location,source,links_json,score,status,applied_at,applied_once,first_seen,last_seen)
                VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",("test","key","https://example.com/job","Varastotyöntekijä","Testi Oy","Vantaa","Test", '[{"source":"Test","url":"https://example.com/job"}]',80,"ignored","2026-07-26T08:00:00",1,datetime.now().isoformat(),datetime.now().isoformat()))
                con.execute("INSERT INTO runs(started_at,finished_at,found_count,new_count) VALUES(?,?,?,?)",("2026-07-26","2026-07-26",1,1))
            before=db.read_bytes(); cfg_before=(old/"config.json").read_bytes()
            call(new,"state")
            self.assertEqual(call(new,"import",{"folder":str(old)}),{"jobs":1,"applied":1})
            copied=call(new,"state",{"include_ignored":True})
            self.assertEqual(copied["applied"][0]["applied_at"],"2026-07-26T08:00:00")
            self.assertEqual(copied["applied"][0]["status"],"ignored")
            self.assertEqual(copied["config"]["profile"]["preferred_locations"],["Vantaa"])
            self.assertFalse(copied["config"]["sources"][0]["enabled"])
            self.assertEqual(copied["runs"][0]["found_count"],1)
            again=call(new,"status",{"fingerprint":"test","status":"applied"})
            self.assertEqual(again["applied"][0]["applied_at"],"2026-07-26T08:00:00")
            self.assertIn("ei korvaa",call(new,"import",{"folder":str(old)},check=False))
            self.assertEqual(db.read_bytes(),before)
            self.assertEqual((old/"config.json").read_bytes(),cfg_before)
    def test_finalize_dedup_and_report(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            plan=call(root,"scan_plan")
            job={"title":"Varastotyöntekijä","company":"Testi Oy","location":"Vantaa","url":"https://example.com/job","source":"Test","description":"Keräilyä ja pakkaamista.","deadline":"2099-12-31"}
            out=call(root,"finalize",{"config":plan["config"],"run_id":plan["run_id"],"jobs":[job,dict(job)],"errors":[],"blocked":[]})
            self.assertEqual(out["found_count"],1)
            self.assertEqual(out["new_count"],1)
            self.assertTrue(Path(out["report_path"]).exists())
            state=call(root,"state")
            self.assertEqual(len(state["jobs"]),1)
            self.assertEqual(state["jobs"][0]["deadline_display"],"31.12.2099")
    def test_refuse_import_after_settings_edit(self):
        with tempfile.TemporaryDirectory() as tmp:
            old,new=Path(tmp)/"old",Path(tmp)/"new"
            call(old,"state")
            state=call(new,"state")
            call(new,"save",{"config":state["config"]})
            self.assertIn("ei korvaa",call(new,"import",{"folder":str(old)},check=False))
if __name__=="__main__":unittest.main()
