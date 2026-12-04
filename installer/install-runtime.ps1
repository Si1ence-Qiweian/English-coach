param(
 [Parameter(Mandatory=$true)][string]$Destination,
 [Parameter(Mandatory=$true)][string]$Metadata,
 [switch]$Offline
)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$release=Get-Content -LiteralPath $Metadata -Raw | ConvertFrom-Json
if($release.sha256 -notmatch '^[0-9a-f]{64}$' -or $release.name -ne 'electron-v45.6.1-win32-x64.zip'){throw 'Invalid release metadata.'}
$ownerMarker=Join-Path (Split-Path -Parent $Destination) 'speaking-coach.install'
if(!(Test-Path -LiteralPath $ownerMarker -PathType Leaf)){throw 'This is not the managed application directory.'}
$ready=Join-Path $Destination 'runtime.sha256'
$electron=Join-Path $Destination 'electron.exe'
if((Test-Path -LiteralPath $ready -PathType Leaf) -and (Test-Path -LiteralPath $electron -PathType Leaf)){
 if((Get-Content -LiteralPath $ready -Raw).Trim() -eq $release.sha256){Write-Host 'Electron runtime already installed.';exit 0}
}
$asset=Join-Path $PSScriptRoot $release.name
$known=@(
 (Join-Path $env:USERPROFILE "Downloads\speaking-coach-electron-win-v0.4\coach-desktop\.electron-cache\$($release.name)"),
 (Join-Path $env:USERPROFILE "Downloads\coach-desktop\.electron-cache\$($release.name)")
)
function Test-RuntimeArchive([string]$p) {
 if(-not (Test-Path -LiteralPath $p -PathType Leaf)){return $false}
 if((Get-Item -LiteralPath $p).Length -ne $release.size){return $false}
 return (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash -eq $release.sha256
}
foreach($k in $known){if(Test-RuntimeArchive $k){$asset=$k;Write-Host 'Reusing verified existing Electron download.';break}}
if(-not (Test-RuntimeArchive $asset)){
 if($Offline){throw 'Bundled Electron checksum did not match.'}
 $curl=Join-Path $env:WINDIR 'Sysnative\curl.exe'
 if(-not (Test-Path -LiteralPath $curl -PathType Leaf)){$curl=(Get-Command curl.exe -ErrorAction SilentlyContinue).Source}
 $ok=$false
 foreach($url in @($release.api_url,$release.browser_url)){
  try{
   Write-Host 'Downloading official Electron runtime (about 159 MB)...'
   if($curl){
      & $curl --fail --location --retry 1 --connect-timeout 15 --max-time 1200 --max-filesize 220000000 --silent --show-error --header 'Accept: application/octet-stream' --output $asset $url
      if($LASTEXITCODE -ne 0){throw "curl exit $LASTEXITCODE"}
   }else{
      Invoke-WebRequest -UseBasicParsing -Uri $url -Headers @{Accept='application/octet-stream'} -OutFile $asset -TimeoutSec 1200
   }
   if(-not (Test-RuntimeArchive $asset)){throw 'Package SHA-256 mismatch.'}
   $ok=$true
   break
  }catch{Write-Host ('Download failed: '+$_.Exception.Message)}
 }
 if(-not $ok){throw 'Could not obtain a verified Electron runtime.'}
}
Write-Host 'Verified runtime checksum; extracting runtime...'
Expand-Archive -LiteralPath $asset -DestinationPath $Destination -Force
if(!(Test-Path -LiteralPath $electron -PathType Leaf)){throw 'Electron executable missing after extraction.'}
Set-Content -LiteralPath $ready -Value $release.sha256 -Encoding ascii
Write-Host 'Electron runtime ready.'
exit 0
