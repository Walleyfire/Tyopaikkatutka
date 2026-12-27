"""Prepare signed NSIS release assets and the Tauri v2 update manifest."""
from datetime import datetime, timezone
from pathlib import Path
import base64
import json
import os
import re
import shutil
import sys
ROOT=Path(__file__).resolve().parents[1]
def main():
    conf=json.loads((ROOT/'src-tauri/tauri.conf.json').read_text(encoding='utf-8'))
    version=conf['version']
    if not re.fullmatch(r'2\.\d+\.\d+',version):
        raise SystemExit('Expected stable 2.x.y desktop version')
    candidates=list((ROOT/'src-tauri/target/release/bundle/nsis').glob('*.exe'))
    candidates=[p for p in candidates if p.with_suffix('.exe.sig').is_file()]
    if len(candidates)!=1:
        raise SystemExit(f'Expected exactly one signed NSIS installer; found {len(candidates)}')
    exe=candidates[0];signature=exe.with_suffix('.exe.sig').read_text(encoding='utf-8').strip()
    if not signature: raise SystemExit('Empty signature')
    # Tauri bundles minisign text in base64. Check both key IDs before publishing.
    pubkey=os.environ.get('TAURI_UPDATER_PUBLIC_KEY','').strip()
    def key_id(value):
        raw=base64.b64decode(value,validate=True).decode('utf-8')
        data=base64.b64decode(raw.splitlines()[1],validate=True)
        return data[2:10]
    if not pubkey or key_id(pubkey)!=key_id(signature):
        raise SystemExit('Signing key and public key do not match')
    dest=ROOT/'.build/release'
    dest.mkdir(parents=True,exist_ok=True)
    name=f'Tyopaikkatutka-{version}-x64-setup.exe'
    shutil.copy2(exe,dest/name)
    shutil.copy2(exe.with_suffix('.exe.sig'),dest/(name+'.sig'))
    tag=f'desktop-v{version}'
    url=f'https://github.com/Walleyfire/Tyopaikkatutka/releases/download/{tag}/{name}'
    manifest={'version':version,'notes':f'Työpaikkatutka {version}. Katso GitHubin julkaisutiedot.',
              'pub_date':datetime.now(timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z'),
              'platforms':{'windows-x86_64':{'signature':signature,'url':url}}}
    (dest/'latest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(tag)
if __name__=='__main__':main()
