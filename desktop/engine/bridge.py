"""Private JSON-lines bridge; the desktop process is the only public entrypoint."""
import json
import logging
import os
import shutil
import sqlite3
import sys
import tempfile
from contextlib import closing
from dataclasses import asdict
from pathlib import Path

import tyopaikkatutka as t

def emit(event, value):
    print(json.dumps({"event": event, "value": value}, ensure_ascii=False), flush=True)

def progress(message):
    emit("progress", message)

def db(config, path=t.DB_PATH):
    return t.JobDatabase(path, int(config["app"].get("duplicate_window_days", 60)))

def row_json(row):
    result = dict(row)
    result["deadline_display"] = t.format_job_date(row["deadline"])
    result["applied_display"] = t.format_job_date(row["applied_at"])
    result["expired"] = t.deadline_has_passed(row["deadline"])
    date = t.parse_job_date(row["deadline"])
    result["deadline_sort"] = date.isoformat() if date else ""
    return result

def state(config, include_ignored=False):
    database = db(config)
    try:
        rows = database.list_jobs(max(0, int(config["app"]["minimum_score"])-12),
                                  int(config["app"]["days_to_show"]), include_ignored)
        jobs = [row_json(row) for row in rows if t.job_matches_location_filter(row, config)]
        applied = [row_json(row) for row in database.list_applied_jobs()]
        runs = [dict(row) for row in database.connection.execute("SELECT * FROM runs ORDER BY id DESC LIMIT 20")]
    finally:
        database.close()
    return {"config": config, "jobs": jobs, "applied": applied, "runs": runs,
            "categories": [list(t.source_job_categories(s)) for s in config["sources"]],
            "choices": {"locations": t.LOCATION_CHOICES, "roles": t.OCCUPATION_CHOICES,
                        "strengths": t.STRENGTH_CHOICES, "excluded": t.EXCLUDED_PHRASE_CHOICES},
            "data_dir": str(t.APP_DIR),
            "reports": [str(p) for p in sorted(t.REPORT_DIR.glob("tyopaikat_*.html"), reverse=True)[:30]]}

def import_old(folder, config):
    source = Path(folder).resolve()
    old_db = source / "data" / "jobs.db"
    old_cfg = source / "config.json"
    if source == t.APP_DIR or not old_db.is_file() or not old_cfg.is_file():
        raise ValueError("Valitse vanhan version kansio, jossa on config.json ja data/jobs.db.")
    current = db(config)
    try:
        if current.count() or current.connection.execute("SELECT COUNT(*) FROM runs").fetchone()[0]:
            raise ValueError("Uudessa versiossa on jo tietoja. Tuonti ei korvaa niitä.")
    finally:
        current.close()
    if (t.APP_DIR / ".settings-saved").exists() or (t.APP_DIR / ".imported").exists():
        raise ValueError("Uudessa versiossa on jo omia asetuksia tai aiempi tuonti. Tuonti ei korvaa niitä.")
    with tempfile.TemporaryDirectory(dir=t.APP_DIR) as tmp:
        tmp = Path(tmp)
        stage_db, stage_cfg = tmp/"jobs.db", tmp/"config.json"
        shutil.copy2(old_cfg, stage_cfg)
        imported = t.load_config(stage_cfg)
        # Read-only SQLite backup includes committed WAL data; no writes to the old DB.
        with closing(sqlite3.connect(old_db.as_uri()+"?mode=ro", uri=True, timeout=20)) as src:
            with closing(sqlite3.connect(stage_db)) as dest:
                columns = {row[1] for row in src.execute("PRAGMA table_info(jobs)")}
                if not {"fingerprint", "title", "url", "status", "first_seen", "last_seen"} <= columns:
                    raise ValueError("Vanha tiedosto ei ole Työpaikkatutkan tietokanta.")
                src.backup(dest)
                if dest.execute("PRAGMA quick_check").fetchone()[0] != "ok":
                    raise ValueError("Vanhan tietokannan eheystarkistus epäonnistui.")
        migrated = db(imported, stage_db)
        try:
            count = migrated.count()
            applied = len(migrated.list_applied_jobs())
        finally:
            migrated.close()
        # Save backups of the empty destination; rollback if second replace fails.
        original_db, original_cfg = tmp/"previous.db", tmp/"previous.json"
        shutil.copy2(t.DB_PATH, original_db)
        shutil.copy2(t.CONFIG_PATH, original_cfg)
        t.backup_file(t.DB_PATH, "jobs_ennen_tuontia")
        t.backup_file(t.CONFIG_PATH, "config_ennen_tuontia")
        try:
            os.replace(stage_db, t.DB_PATH)
            os.replace(stage_cfg, t.CONFIG_PATH)
            (t.APP_DIR / ".imported").touch()
        except BaseException:
            os.replace(original_db, t.DB_PATH)
            os.replace(original_cfg, t.CONFIG_PATH)
            raise
    return {"jobs": count, "applied": applied}

def collect(payload):
    source, config = payload["source"], payload["config"]
    name = source["name"]
    progress(f"Tarkistetaan: {name}…")
    try:
        client = t.HttpClient(int(config["app"]["request_timeout_seconds"]))
        functions = {"html": t.html_source_jobs, "workday": t.workday_source_jobs,
                     "wordpress": t.wordpress_source_jobs, "feed": t.feed_source_jobs,
                     "sitemap": t.sitemap_source_jobs, "eezy": t.eezy_source_jobs}
        kind = source.get("type", "html").lower()
        if kind not in functions:
            raise RuntimeError(f"Tuntematon lähdetyyppi: {kind}")
        jobs = functions[kind](client, source, config, progress)
        return {"jobs": [asdict(j) for j in jobs], "errors": [], "blocked": []}
    except t.SourceBlockedError as exc:
        logging.info("%s: %s", name, exc)
        progress(f"Ohitetaan {name}: sivusto vaatii selaimen")
        return {"jobs": [], "errors": [], "blocked": [name]}
    except Exception as exc:
        logging.exception("Lähteen tarkistus epäonnistui: %s", name)
        return {"jobs": [], "errors": [f"{name}: {exc}"], "blocked": []}

def finalize(payload):
    config = payload["config"]
    errors = payload["errors"]
    found = t.deduplicate_jobs(t.Job(**job) for job in payload["jobs"])
    database = db(config)
    new_matches, stored = [], 0
    run_id = payload["run_id"]
    minimum = int(config["app"]["minimum_score"])
    try:
        for job in found:
            if not t.job_matches_location_filter(job, config):
                continue
            t.score_job(job, config)
            if job.score < max(1, minimum-12):
                continue
            job.is_new = database.upsert(job)
            stored += 1
            if job.is_new and job.score >= minimum and not t.deadline_has_passed(job.deadline):
                new_matches.append(job)
        report = t.write_report(new_matches, errors)
        return {"found_count": len(found), "stored_count": stored, "new_count": len(new_matches),
                "errors": errors, "blocked": payload["blocked"], "report_path": str(report)}
    except Exception as exc:
        errors.append(str(exc))
        raise
    finally:
        database.finish_run(run_id, len(found), len(new_matches), errors)
        database.close()

def main(action, payload):
    if action == "collect":
        return collect(payload)
    config = t.load_config()
    if action == "state":
        return state(config, payload.get("include_ignored", False))
    if action == "status":
        database = db(config)
        try:
            row = database.get_job(payload["fingerprint"])
            if not row:
                raise ValueError("Ilmoitusta ei löytynyt.")
            if payload["status"] != "seen" or row["status"] in ("new", "republished"):
                database.set_status(payload["fingerprint"], payload["status"])
        finally:
            database.close()
        return state(config, payload.get("include_ignored", False))
    if action == "save":
        incoming = payload["config"]
        values = {f"profile.{k}": v for k,v in incoming["profile"].items()}
        values.update({f"app.{k}": v for k,v in incoming["app"].items()})
        updated = t.update_config_from_settings(config, values, [s.get("enabled", True) for s in incoming["sources"]])
        t.write_config_file(updated)
        (t.APP_DIR / ".settings-saved").touch()
        return state(updated, payload.get("include_ignored", False))
    if action == "import":
        return import_old(payload["folder"], config)
    if action == "scan_plan":
        database = db(config)
        try:
            run_id = database.start_run()
        finally:
            database.close()
        return {"run_id": run_id, "config": config, "sources": [s for s in config["sources"] if s.get("enabled", True)]}
    if action == "finalize":
        return finalize(payload)
    if action == "open_report":
        path = Path(payload["path"]).resolve()
        if path.parent != t.REPORT_DIR.resolve() or path.suffix != ".html" or not path.is_file():
            raise ValueError("Raporttia ei löytynyt.")
        t.open_file(path)
        return None
    raise ValueError("Tuntematon toiminto.")

if __name__ == "__main__":
    try:
        sys.stdin.reconfigure(encoding="utf-8")
        sys.stdout.reconfigure(encoding="utf-8")
        t.APP_DIR.mkdir(parents=True, exist_ok=True)
        t.ensure_directories()
        logging.basicConfig(filename=t.LOG_PATH, encoding="utf-8", level=logging.INFO)
        emit("result", main(sys.argv[1], json.load(sys.stdin)))
    except Exception as exc:
        logging.exception("Toiminto epäonnistui")
        emit("error", str(exc))
        sys.exit(1)
