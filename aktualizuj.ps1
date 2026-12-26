param([Parameter(Mandatory=$true)][string]$Repo)
$ErrorActionPreference = 'Stop'
$Repo = (Resolve-Path -LiteralPath $Repo).Path
if (!(Test-Path -LiteralPath (Join-Path $Repo 'build.py')) -or !(Test-Path -LiteralPath (Join-Path $Repo 'wrangler.toml'))) {
    throw 'Wskaz folder repozytorium SlowPrint, nie katalog dist.'
}
$manifest = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'manifest.json') -Raw | ConvertFrom-Json
function Get-TextHash([string]$Path) {
    $str = [System.IO.File]::ReadAllText($Path).Replace("`r`n","`n")
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try { return ([BitConverter]::ToString($sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($str)))).Replace('-','') }
    finally { $sha.Dispose() }
}
$oldApp = Join-Path $Repo 'dist/assets/app.55c0e71372ba.js'
if (!(Test-Path -LiteralPath $oldApp) -or (Get-TextHash $oldApp) -ne '55C0E71372BA5D5C99D9AF926F8CA3ACBC3A1CF2E6DBE7982FEBE3D8C266ABA5') {
    throw 'Brak oczekiwanej wersji poprzedniego app. Wstrzymano aktualizacje.'
}
foreach ($f in $manifest) {
    $src=Join-Path (Join-Path $PSScriptRoot 'repo') $f.path
    $dst=Join-Path $Repo $f.path
    if ((Get-TextHash $src) -ne $f.after) { throw "Uszkodzona paczka: $($f.path)" }
    if (Test-Path -LiteralPath $dst) {
        $hash=Get-TextHash $dst
        if ($hash -ne $f.before -and $hash -ne $f.after) { throw "Plik zmieniony niezaleznie: $($f.path). Nic nie nadpisano." }
    } elseif ($null -ne $f.before) { throw "Brak pliku bazowego: $($f.path). Nic nie nadpisano." }
}
foreach ($f in $manifest) {
    $src=Join-Path (Join-Path $PSScriptRoot 'repo') $f.path
    $dst=Join-Path $Repo $f.path
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dst) | Out-Null
    Copy-Item -LiteralPath $src -Destination $dst -Force
    if ((Get-TextHash $dst) -ne $f.after) { throw "Blad zapisu: $($f.path)" }
}
Write-Host 'OK. Sprawdz zmiany w GitHub Desktop, commit i Push origin. Stare assety pozostawiono.'
