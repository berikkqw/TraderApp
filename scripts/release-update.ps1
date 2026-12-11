param([Parameter(Mandatory=$true)][ValidatePattern('^\d+\.\d+\.\d+$')][string]$Version,[switch]$Publish)
$ErrorActionPreference='Stop'
$project=Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $project
$current=(Get-Content -LiteralPath package.json -Raw | ConvertFrom-Json).version
if ($current -ne $Version) { throw "Set package.json and package-lock.json version to $Version before releasing." }
$releaseRoot=Join-Path $project "release\TraderApp-$Version-Windows"
$zip=Join-Path $project "release\TraderApp-$Version-Windows-x64.zip"
if(Test-Path -LiteralPath $zip){throw 'Release archive already exists; use a new version.'}
& npm run build
if($LASTEXITCODE -ne 0){throw 'Build failed'}
& npx vitest run electron/app-updates.test.ts
if($LASTEXITCODE -ne 0){throw 'Updater tests failed'}
& powershell -NoProfile -File scripts/update-helper-smoke.ps1
if($LASTEXITCODE -ne 0){throw 'Replacement tests failed'}
& node scripts/update-install-smoke.mjs
if($LASTEXITCODE -ne 0){throw 'Complete install cycle failed'}
& npx electron-builder --config electron-builder.cjs --win --x64 --dir --publish never "--config.directories.output=$releaseRoot"
if($LASTEXITCODE -ne 0){throw 'Packaging failed'}
$env:TRADERAPP_PACKAGE_DIR=Join-Path $releaseRoot 'win-unpacked'
& node scripts/license-package-smoke.mjs
if($LASTEXITCODE -ne 0){throw 'Packaged verification failed'}
Copy-Item -LiteralPath scripts/update-README_KK.txt -Destination (Join-Path $releaseRoot 'README_KK.txt')
Compress-Archive -LiteralPath (Join-Path $releaseRoot 'win-unpacked'),(Join-Path $releaseRoot 'README_KK.txt') -DestinationPath $zip -CompressionLevel Optimal
$manifest=Join-Path $releaseRoot 'traderapp-update.json'
& node scripts/license-owner.mjs sign-update $zip $manifest
if($LASTEXITCODE -ne 0){throw 'Manifest signing failed'}
$hash=(Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash
Set-Content -LiteralPath "$zip.sha256" -Value "$hash  $(Split-Path -Leaf $zip)" -Encoding ascii
if($Publish){
  & gh release create "v$Version" $manifest "$zip.sha256" --repo berikkqw/TraderApp-releases --title "TraderApp $Version" --notes-file scripts/update-README_KK.txt --draft
  if($LASTEXITCODE -ne 0){throw 'GitHub draft failed'}
  & gh release upload "v$Version" $zip --repo berikkqw/TraderApp-releases
  if($LASTEXITCODE -ne 0){throw 'Archive upload failed; draft was not published'}
  & gh release edit "v$Version" --repo berikkqw/TraderApp-releases --draft=false --latest
  if($LASTEXITCODE -ne 0){throw 'GitHub publication failed'}
}
Write-Output "Prepared signed update $Version. Publish=$Publish"
