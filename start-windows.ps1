$ErrorActionPreference = 'Stop'
$version = '45.6.1'
$name = "electron-v${version}-win32-x64.zip"
$base = "https://github.com/electron/electron/releases/download/v${version}"
$cache = Join-Path $PSScriptRoot '.electron-cache'
$runtime = Join-Path $cache "electron-v${version}-win32-x64"
$exe = Join-Path $runtime 'electron.exe'
$ready = Join-Path $runtime 'ready-Electron.txt'
if(!(Test-Path -LiteralPath $exe -PathType Leaf) -or !(Test-Path -LiteralPath $ready -PathType Leaf)){
  Write-Host 'Downloading the official Electron runtime (first launch only)...'
  New-Item -ItemType Directory -Force -Path $cache | Out-Null
  $archive = Join-Path $cache $name
  $list = Join-Path $cache 'SHASUMS256.txt'
  & curl.exe --fail --location --retry 2 --connect-timeout 15 --max-time 900 --output $list "$base/SHASUMS256.txt"
  if($LASTEXITCODE -ne 0){throw 'Unable to download Electron release checksums from GitHub.'}
  $rx = '^([0-9A-Fa-f]{64})\s+\*?' + [regex]::Escape($name) + '$'
  $m = @(Select-String -LiteralPath $list -Pattern $rx)
  if($m.Count -ne 1){throw 'The official checksums file has no unique match for the Windows runtime.'}
  $expected = $m[0].Matches[0].Groups[1].Value
  if(!(Test-Path -LiteralPath $archive) -or (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $expected){
    & curl.exe --fail --location --retry 2 --connect-timeout 15 --max-time 900 --output $archive "$base/$name"
    if($LASTEXITCODE -ne 0){throw 'Unable to download the official Electron runtime from GitHub.'}
  }
  if((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $expected){throw 'Electron runtime checksum did not match; the app was not launched.'}
  Expand-Archive -LiteralPath $archive -DestinationPath $runtime -Force
  if(!(Test-Path -LiteralPath $exe -PathType Leaf)){throw 'Electron executable is missing.'}
  Set-Content -LiteralPath $ready -Value $expected -Encoding ascii
}
# Launch a visible desktop app. No Node.js installation is required.
Start-Process -FilePath $exe -WorkingDirectory $PSScriptRoot -ArgumentList @('"' + $PSScriptRoot + '"')
