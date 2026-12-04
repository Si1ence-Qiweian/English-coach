param(
 [Parameter(Mandatory=$true)][string]$Destination,
 [Parameter(Mandatory=$true)][string]$Metadata
)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$meta=Get-Content -LiteralPath $Metadata -Raw | ConvertFrom-Json
if($meta.name -ne 'voice-engine.zip' -or $meta.sha256 -notmatch '^[0-9a-f]{64}$'){throw 'Invalid voice metadata.'}
$parent=Split-Path -Parent $Destination
if(!(Test-Path -LiteralPath (Join-Path $parent 'speaking-coach.install') -PathType Leaf)){throw 'Not an application-owned directory.'}
$archive=Join-Path $PSScriptRoot $meta.name
if((Get-Item -LiteralPath $archive).Length -ne $meta.size -or (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $meta.sha256){throw 'Voice bundle checksum mismatch.'}
Expand-Archive -LiteralPath $archive -DestinationPath $Destination -Force
$engine=Get-Content -LiteralPath (Join-Path $Destination 'engine.json') -Raw | ConvertFrom-Json
if($engine.format -ne 1){throw 'Unsupported voice bundle format.'}
$resolvedRoot=[IO.Path]::GetFullPath($Destination).TrimEnd('\')+'\'
foreach($entry in $engine.files.PSObject.Properties){
 $target=[IO.Path]::GetFullPath((Join-Path $Destination $entry.Name))
 if(!$target.StartsWith($resolvedRoot,[StringComparison]::OrdinalIgnoreCase)){throw 'Voice file escaped installation directory.'}
 if(!(Test-Path -LiteralPath $target -PathType Leaf)){throw "Voice file missing: $($entry.Name)"}
 if((Get-Item -LiteralPath $target).Length -ne $entry.Value.size -or (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash -ne $entry.Value.sha256){throw "Voice file checksum mismatch: $($entry.Name)"}
}
Write-Host 'Bundled Python, Whisper and Piper verified. No network or pip required.'
