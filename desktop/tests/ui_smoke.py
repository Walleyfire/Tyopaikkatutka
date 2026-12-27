"""Optional Chromium smoke test. Run after npm run build and starting:
python -m http.server 8765 -d dist
Requires playwright and a local Chromium browser. IPC is replaced with the
real Python bridge, not a native Tauri WebView; Rust is tested separately.
"""
import os, sys, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from test_bridge import call
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    plan=call(root,"scan_plan")
    job={"title":"Varastotyöntekijä","company":"Testi Oy","location":"Vantaa","url":"https://example.com/job","source":"Test","description":"Keräilyä ja pakkaamista.","deadline":"2099-12-31"}
    call(root,"finalize",{"config":plan["config"],"run_id":plan["run_id"],"jobs":[job],"errors":[],"blocked":[]})
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH","/usr/bin/chromium"),headless=True,args=["--no-sandbox"])
        page=browser.new_page(viewport={"width":1280,"height":810},color_scheme="dark")
        errors=[];page.on("pageerror",lambda e: errors.append(str(e)))
        def invoke(source, command, args):
            if command=="request":
                return call(root,args["action"],args["payload"])
            if command.startswith("plugin:event|"):
                return 1
            raise RuntimeError(command)
        page.expose_binding("__testInvoke",invoke)
        page.add_init_script("""window.__TAURI_INTERNALS__={invoke:(c,a)=>window.__testInvoke(c,a),transformCallback:()=>1};window.__TAURI_EVENT_PLUGIN_INTERNALS__={unregisterListener:()=>{}};""")
        page.goto("http://127.0.0.1:8765")
        page.get_by_text("Varastotyöntekijä",exact=True).wait_for()
        page.get_by_text("Varastotyöntekijä",exact=True).click()
        page.get_by_role("button",name="Merkitse haetuksi").click()
        page.get_by_text("Merkitty haetuksi",exact=True).wait_for()
        page.get_by_role("button",name="Haetut",exact=True).click()
        page.get_by_text("Varastotyöntekijä",exact=True).wait_for()
        page.get_by_role("button",name="Profiili",exact=True).click()
        page.get_by_role("heading",name="Parhaat sijainnit").wait_for()
        page.get_by_role("button",name="Lähteet",exact=True).click()
        page.get_by_text("Posti",exact=True).wait_for()
        page.get_by_role("button",name="Ylläpito",exact=True).click()
        page.get_by_text("Tietojen siirto",exact=True).wait_for()
        page.get_by_role("button",name="Työpaikat",exact=True).click()
        page.screenshot(path=str(Path(tmp)/"ui.png"))
        if os.environ.get("UI_SCREENSHOT"):page.screenshot(path=os.environ["UI_SCREENSHOT"])
        assert not errors, errors
        print("UI smoke OK: list, details, applied status, profile, sources, maintenance")
        browser.close()
