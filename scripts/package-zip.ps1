$ErrorActionPreference = 'Stop'
$workspaceRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$releaseRoot = (Resolve-Path (Join-Path $workspaceRoot 'release')).Path
$bundleRoot = (Resolve-Path (Join-Path $releaseRoot 'win-unpacked')).Path
if ([IO.Path]::GetDirectoryName($bundleRoot) -ne $releaseRoot) { throw 'Unexpected bundle directory' }
$package = Get-Content -LiteralPath (Join-Path $workspaceRoot 'package.json') -Raw | ConvertFrom-Json
if ($package.version -notmatch '^\d+\.\d+\.\d+$') { throw 'Unexpected version' }
$archivePath = Join-Path $releaseRoot ('TraderApp-' + $package.version + '-Windows.zip')
$partialPath = $archivePath + '.partial'
if ((Test-Path -LiteralPath $archivePath) -or (Test-Path -LiteralPath $partialPath)) { throw 'Archive already exists; refusing to overwrite' }
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($bundleRoot, $partialPath, [IO.Compression.CompressionLevel]::Optimal, $true)
$archive = [IO.Compression.ZipFile]::OpenRead($partialPath)
$verified = 0
try {
  foreach ($entry in $archive.Entries) {
    if ($entry.FullName.EndsWith('/')) { continue }
    $relative = $entry.FullName.Replace('/', [IO.Path]::DirectorySeparatorChar)
    $source = [IO.Path]::GetFullPath((Join-Path $releaseRoot $relative))
    if (-not $source.StartsWith($bundleRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw 'Unexpected archive entry' }
    $expected = (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash
    $stream = $entry.Open()
    $sha = [Security.Cryptography.SHA256]::Create()
    try { $actual = [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '') }
    finally { $sha.Dispose(); $stream.Dispose() }
    if ($expected -ne $actual) { throw ('Archive verification failed: ' + $relative) }
    $verified++
  }
  if ($verified -ne @(Get-ChildItem -LiteralPath $bundleRoot -Recurse -File -Force).Count) { throw 'Missing archive files' }
} finally { $archive.Dispose() }
Move-Item -LiteralPath $partialPath -Destination $archivePath
Get-Item -LiteralPath $archivePath | Select-Object FullName, Length
Get-FileHash -LiteralPath $archivePath -Algorithm SHA256
Write-Output ('Verified files: ' + $verified)
