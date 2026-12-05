param([Parameter(Mandatory=$true)][string]$RuntimeDirectory,[Parameter(Mandatory=$true)][string]$ResourceEditor)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$source=Join-Path $RuntimeDirectory 'electron.exe'
$target=Join-Path $RuntimeDirectory 'Voca.exe'
if(!(Test-Path -LiteralPath $ResourceEditor)){throw 'Provide the official electron/rcedit resource editor.'}
if(!(Test-Path -LiteralPath $source)){throw 'A clean Electron runtime is required before branding.'}
$original=(Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash.ToLowerInvariant()
Copy-Item -LiteralPath $source -Destination $target -Force
& $ResourceEditor $target --set-icon (Join-Path $root 'assets\voca.ico') --set-version-string ProductName Voca --set-version-string FileDescription Voca --set-version-string InternalName Voca --set-version-string OriginalFilename Voca.exe --set-file-version 1.0.0.3 --set-product-version 1.0.0.3
if($LASTEXITCODE -ne 0){throw 'Failed to brand Voca executable.'}
@{electronVersion='45.6.1';originalExecutableSHA256=$original;vocaExecutableSHA256=(Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant();resourceEditorSHA256=(Get-FileHash -LiteralPath $ResourceEditor -Algorithm SHA256).Hash.ToLowerInvariant();iconSHA256=(Get-FileHash -LiteralPath (Join-Path $root 'assets\voca.ico') -Algorithm SHA256).Hash.ToLowerInvariant()} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $RuntimeDirectory 'voca-branding.json') -Encoding utf8
