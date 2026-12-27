param([switch]$Msi, [switch]$SignedRelease)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$root = (Get-Location).Path
function Check-Exit($step) {
    if ($LASTEXITCODE -ne 0) { throw "$step failed (exit code $LASTEXITCODE)." }
}
if ($env:OS -ne 'Windows_NT') { throw 'Tama skripti vaatii Windowsin.' }
Get-Command node.exe,npm.cmd,cargo.exe -ErrorAction Stop | Out-Null
if (Get-Command py.exe -ErrorAction SilentlyContinue) {
    & py.exe -3 -m venv .build/venv
} else {
    & python.exe -m venv .build/venv
}
Check-Exit 'Python virtual environment'
$python = Join-Path $root '.build/venv/Scripts/python.exe'
& $python -m pip install 'pyinstaller>=6.11,<7'
Check-Exit 'PyInstaller installation'
$pyArgs = @('--noconfirm','--clean','--console','--onedir','--name','tyopaikkatutka-engine','--distpath',"$root/src-tauri/worker",'--workpath',"$root/.build/pyinstaller",'--specpath',"$root/.build",'--add-data',"$root/engine/config.default.json;.",'--add-data',"$root/engine/resources;resources",'--add-data',"$root/engine/assets;assets","$root/engine/bridge.py")
& $python -m PyInstaller @pyArgs
Check-Exit 'Engine packaging'
$worker = Join-Path $root 'src-tauri/worker/tyopaikkatutka-engine/tyopaikkatutka-engine.exe'
if (!(Test-Path $worker)) { throw 'Engine executable was not generated.' }
$testData = Join-Path ([System.IO.Path]::GetTempPath()) ("tyopaikkatutka-build-test-" + [guid]::NewGuid())
$previous = $env:TYOPAIKKATUTKA_DATA_DIR
try {
    $env:TYOPAIKKATUTKA_DATA_DIR = $testData
    $response = '{}' | & $worker state
    Check-Exit 'Packaged engine smoke test'
    if ($response -notmatch '"event": "result"') { throw 'Packaged engine did not return state.' }
} finally {
    $env:TYOPAIKKATUTKA_DATA_DIR = $previous
    if (Test-Path $testData) { Remove-Item -Recurse -Force $testData }
}
& npm.cmd ci
Check-Exit 'NPM install'
$buildArgs = @('run','tauri','build','--','--bundles')
if ($Msi) { $buildArgs += 'nsis,msi' } else { $buildArgs += 'nsis' }
if ($SignedRelease) {
    if (!$env:TAURI_UPDATER_PUBLIC_KEY -or !$env:TAURI_SIGNING_PRIVATE_KEY) {
        throw 'Signed release requires TAURI_UPDATER_PUBLIC_KEY and TAURI_SIGNING_PRIVATE_KEY.'
    }
    # Windows PowerShell stdin may prepend UTF-8 BOM to the GitHub secret.
    # The Tauri signing key is ASCII base64; normalize only encoding/whitespace, never rotate keys.
    $env:TAURI_SIGNING_PRIVATE_KEY = $env:TAURI_SIGNING_PRIVATE_KEY.Trim().TrimStart([char]0xFEFF).Trim() -replace '\s', ''
    try {
        $null = [Convert]::FromBase64String($env:TAURI_SIGNING_PRIVATE_KEY)
    } catch { throw 'Signing secret is not valid base64 after UTF-8 normalization.' }
    if ([string]::IsNullOrWhiteSpace($env:TAURI_SIGNING_PRIVATE_KEY)) { throw 'Signing secret is empty.' }
    $override = Join-Path $root '.build/release-config.json'
    $config = @{
        bundle = @{ createUpdaterArtifacts = $true }
        plugins = @{ updater = @{
            pubkey = $env:TAURI_UPDATER_PUBLIC_KEY.Trim()
            endpoints = @('https://github.com/Walleyfire/Tyopaikkatutka/releases/latest/download/latest.json')
            windows = @{ installMode = 'passive' }
        }}
    }
    [System.IO.File]::WriteAllText($override, ($config | ConvertTo-Json -Depth 8), (New-Object System.Text.UTF8Encoding($false)))
    $env:TYOPAIKKATUTKA_SIGNED_BUILD = '1'
    $buildArgs += @('--config',$override)
} else {
    Remove-Item Env:TYOPAIKKATUTKA_SIGNED_BUILD -ErrorAction SilentlyContinue
}
& npm.cmd @buildArgs
Check-Exit 'Tauri build'
Write-Host "Installer: $root/src-tauri/target/release/bundle"
