param(
  [string]$JavaPath = "$env:USERPROFILE/.jdks/jbr-21.0.11",
  [string]$SdkPath = "$env:USERPROFILE/AppData/Local/Android/Sdk"
)
$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$appVersion = (Get-Content -LiteralPath (Join-Path $projectRoot 'package.json') -Raw | ConvertFrom-Json).version
if ($appVersion -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid package version' }
if (!(Test-Path (Join-Path $JavaPath 'bin/java.exe'))) { throw 'Java 21 path missing. Pass -JavaPath with your JDK directory.' }
if (!(Test-Path $SdkPath)) { throw 'Android SDK missing. Pass -SdkPath with your SDK directory.' }
$env:JAVA_HOME = [IO.Path]::GetFullPath($JavaPath)
$env:ANDROID_HOME = [IO.Path]::GetFullPath($SdkPath)
$env:PATH = "$env:JAVA_HOME/bin;$env:PATH"
Push-Location (Join-Path $projectRoot 'android')
try {
  & ./gradlew.bat --no-daemon assembleDebug
  if ($LASTEXITCODE -ne 0) { throw "Android build failed: $LASTEXITCODE" }
  $destination = Join-Path $projectRoot "release/TraderApp-Android-$appVersion-debug.apk"
  New-Item -ItemType Directory -Force (Split-Path $destination) | Out-Null
  Copy-Item -LiteralPath 'app/build/outputs/apk/debug/app-debug.apk' -Destination $destination -Force
  Write-Output "APK: $destination"
  Get-FileHash -Algorithm SHA256 -LiteralPath $destination
} finally { Pop-Location }
