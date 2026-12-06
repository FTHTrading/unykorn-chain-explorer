$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Push-Location $RootDir

try {
    Write-Output "[1/3] Checking JavaScript syntax..."
    Get-ChildItem "src/*.js", "scripts-*.mjs" | ForEach-Object {
        node --check $_.FullName
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    }

    Write-Output "[2/3] Running test suite..."
    npm test
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    Write-Output "[3/3] Scanning tracked files for secret patterns..."
    $SecretHits = git grep -n -E "(sk_live_|pk_live_|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----)" -- ":!scripts/*" 2>&1
    if ($LASTEXITCODE -eq 0 -and $SecretHits) {
        Write-Output $SecretHits
        Write-Error "Potential secret detected."
        exit 1
    }
    $global:LASTEXITCODE = 0

    Write-Output "PASS: unykorn-chain-explorer verification complete."
}
finally {
    Pop-Location
}
