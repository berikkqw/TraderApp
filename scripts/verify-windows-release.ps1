$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$version = (Get-Content -LiteralPath (Join-Path $projectRoot 'package.json') -Raw | ConvertFrom-Json).version
$installer = Join-Path $projectRoot "release/TraderApp-$version-x64-Setup.exe"
$application = Join-Path $projectRoot 'release/win-unpacked/TraderApp.exe'
$elevationHelper = Join-Path $projectRoot 'release/win-unpacked/resources/elevate.exe'
foreach ($file in @($installer, $application, $elevationHelper)) {
    if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw "Release file missing: $file" }
    $signature = Get-AuthenticodeSignature -LiteralPath $file
    if ($signature.Status -ne 'Valid') {
        throw "Release signature is not valid: $file ($($signature.Status)). This is not an install-ready release."
    }
}
$hash = (Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash
Set-Content -LiteralPath "$installer.sha256" -Value "$hash  $(Split-Path -Leaf $installer)" -Encoding ascii
Write-Output "Signatures verified: $installer"
Write-Output 'Final deployment still requires administrator policy approval and an installation test on the target PC.'
