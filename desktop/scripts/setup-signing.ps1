# Run ONCE on the repository owner's Windows computer. No Rust/compiler needed.
$ErrorActionPreference = 'Stop'
$repo = 'Walleyfire/Tyopaikkatutka'
Get-Command npx.cmd,gh.exe -ErrorAction Stop | Out-Null
& gh.exe auth status
if ($LASTEXITCODE -ne 0) {
    & gh.exe auth login --hostname github.com --web --scopes repo
    if ($LASTEXITCODE -ne 0) { throw 'GitHub authentication failed.' }
}
$secrets = & gh.exe secret list --repo $repo --json name | ConvertFrom-Json
if ($LASTEXITCODE -ne 0) { throw 'Cannot read secret names.' }
$variables = & gh.exe variable list --repo $repo --json name | ConvertFrom-Json
if ($LASTEXITCODE -ne 0) { throw 'Cannot read variable names.' }
$keyDir = Join-Path $env:USERPROFILE '.tauri'
$key = Join-Path $keyDir 'tyopaikkatutka.key'
$pub = "$key.pub"
$hasSecret = $secrets.name -contains 'TAURI_SIGNING_PRIVATE_KEY'
$hasVar = $variables.name -contains 'TAURI_UPDATER_PUBLIC_KEY'
if ($hasSecret -or $hasVar) {
    throw 'Signing is already partially or fully configured. Do not replace the original key. Use GitHub repository settings to inspect the existing configuration.'
}
if (!(Test-Path $key) -and !(Test-Path $pub)) {
    New-Item -ItemType Directory -Force $keyDir | Out-Null
    # Tauri CLI prints the private key in its output. Suppress output.
    # Windows PowerShell 5.1 can turn harmless native stderr warnings into terminating errors when redirected.
    $previousPreference = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        & npx.cmd --yes @tauri-apps/cli@2 signer generate --ci -w $key *> $null
        $signerExit = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $previousPreference
    }
    if ($signerExit -ne 0) { throw 'Updater key generation failed.' }
}
if (!(Test-Path $key) -or !(Test-Path $pub)) { throw 'Incomplete local key pair. Do not overwrite or delete existing keys.' }
$publicKey = (Get-Content -Raw $pub).Trim()
# The private key is piped directly to GitHub's encrypted secret API.
Get-Content -Raw $key | & gh.exe secret set TAURI_SIGNING_PRIVATE_KEY --repo $repo
if ($LASTEXITCODE -ne 0) { throw 'Setting the signing secret failed.' }
& gh.exe variable set TAURI_UPDATER_PUBLIC_KEY --repo $repo --body $publicKey
if ($LASTEXITCODE -ne 0) { throw 'Setting the public variable failed. The private key is already set; do not generate another key.' }
Write-Host "Signing configured. Back up $key securely; never commit or send it."
& gh.exe workflow run desktop-release.yml --repo $repo --ref main
if ($LASTEXITCODE -ne 0) { throw 'Unable to start release workflow. Run it from GitHub Actions.' }
Write-Host 'Release build requested. Check GitHub Actions.'
