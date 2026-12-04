param(
 [string]$Nsis='makensis.exe',
 [string]$ElectronDirectory,
 [switch]$PackedElectron
)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$version=(Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
$installer=Join-Path $root 'installer'
$stage=Join-Path $root "dist\$version"
$payload=Join-Path $installer 'payload\app'
foreach($required in @('vendor\voice-engine.zip','voice-bundle.json')){
 if(!(Test-Path -LiteralPath (Join-Path $installer $required))){throw 'Build the bundled voice environment first.'}
}
New-Item -ItemType Directory -Force -Path (Join-Path $payload 'backend'),(Join-Path $payload 'licenses'),$stage | Out-Null
foreach($name in @('main.cjs','launcher.cjs','package.json')){Copy-Item -LiteralPath (Join-Path $root $name) -Destination $payload -Force}
Get-ChildItem -LiteralPath (Join-Path $root 'backend') -File | Where-Object {$_.Extension -in @('.py','.js','.html','.css','.txt')} | ForEach-Object {Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $payload 'backend') -Force}
foreach($name in @('LICENSE','THIRD_PARTY_NOTICES.md')){Copy-Item -LiteralPath (Join-Path $root $name) -Destination (Join-Path $payload 'licenses') -Force}
Copy-Item -LiteralPath (Join-Path $root "docs\releases\v$version.md") -Destination (Join-Path $payload 'RELEASE-NOTES.md') -Force
if($ElectronDirectory){
 if(!(Test-Path -LiteralPath (Join-Path $ElectronDirectory 'electron.exe'))){throw 'Electron executable missing.'}
 New-Item -ItemType Directory -Force -Path (Join-Path $installer 'runtime') | Out-Null
 if([IO.Path]::GetFullPath($ElectronDirectory).TrimEnd('\') -ne [IO.Path]::GetFullPath((Join-Path $installer 'runtime')).TrimEnd('\')){
   Copy-Item -Path (Join-Path $ElectronDirectory '*') -Destination (Join-Path $installer 'runtime') -Recurse -Force
 }
}
$out=Join-Path $stage "English-Coach-$version-Windows-x64-Setup.exe"
$argsList=@('/DOFFLINE_RUNTIME',"/DOUT=$out")
if($PackedElectron){$argsList+='/DPACKED_RUNTIME'}
$argsList+=(Join-Path $installer 'installer.nsi')
& $Nsis @argsList
if($LASTEXITCODE -ne 0){throw 'Installer compilation failed.'}
Copy-Item -LiteralPath (Join-Path $root "docs\releases\v$version.md") -Destination (Join-Path $stage 'RELEASE-NOTES.md') -Force
Write-Host "Release staging ready: $stage"
