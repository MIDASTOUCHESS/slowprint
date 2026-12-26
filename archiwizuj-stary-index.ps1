$ErrorActionPreference = 'Stop'
$file = Join-Path $PSScriptRoot 'index.html'
if (!(Test-Path -LiteralPath $file)) { exit 0 }
if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne 'c6d0f9e07eaf59a9c05d00a0676ba1150d8d561f4cab34a1c9f1409cdc6c6541') { throw 'Inna wersja index.html. Plik pozostawiono na miejscu.' }
$backup = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'slowprint-stary-index.html'
if (Test-Path -LiteralPath $backup) { throw 'Kopia juz istnieje.' }
Move-Item -LiteralPath $file -Destination $backup
