param([ValidateSet('Prepare','Install')][string]$Mode, [Parameter(Mandatory=$true)][string]$PlanFile)
$ErrorActionPreference = 'Stop'
$plan = Get-Content -LiteralPath $PlanFile -Raw -Encoding UTF8 | ConvertFrom-Json
function Full([string]$value) { return [IO.Path]::GetFullPath($value).TrimEnd('\') }
$root = Full $plan.root
$parent = Split-Path -Parent $root
$stage = Full $plan.stage
$backup = Full $plan.backup
$work = Full $plan.work
if (!$parent -or $root -eq [IO.Path]::GetPathRoot($root).TrimEnd('\')) { throw 'Invalid application root' }
if ((Split-Path -Parent $stage) -ne $parent -or (Split-Path -Leaf $stage) -notmatch '^\.TraderApp-update-[a-f0-9-]{36}$') { throw 'Invalid stage' }
if ((Split-Path -Parent $backup) -ne $parent -or (Split-Path -Leaf $backup) -notmatch '^\.TraderApp-backup-\d+\.\d+\.\d+-[a-f0-9-]{36}$') { throw 'Invalid backup' }
if (!(Test-Path -LiteralPath (Join-Path $root 'TraderApp.exe')) -or !(Test-Path -LiteralPath (Join-Path $root 'resources\app.asar'))) { throw 'Invalid app' }
foreach ($directory in @($root,$stage,$work)) {
  if ((Get-Item -LiteralPath $directory).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Reparse directory is not allowed' }
}
try {
  if ($Mode -eq 'Prepare') {
    $sha = [Security.Cryptography.SHA256]::Create()
    $archiveStream = [IO.File]::OpenRead($plan.archive)
    try { $actualHash = [BitConverter]::ToString($sha.ComputeHash($archiveStream)).Replace('-','').ToLowerInvariant() }
    finally { $archiveStream.Dispose(); $sha.Dispose() }
    if ($actualHash -ne $plan.sha256) { throw 'Hash mismatch' }
    if (@(Get-ChildItem -LiteralPath $stage -Force).Count -ne 0) { throw 'Stage is not empty' }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [IO.Compression.ZipFile]::OpenRead($plan.archive)
    try {
      if ($zip.Entries.Count -gt 20000) { throw 'Too many files' }
      $paths = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
      [long]$total = 0
      foreach ($entry in $zip.Entries) {
        $name = $entry.FullName.Replace('\','/')
        if ($name -eq 'README_KK.txt' -or $name -eq 'win-unpacked/') { continue }
        if (!$name.StartsWith('win-unpacked/')) { throw 'Unexpected archive root' }
        $relative = $name.Substring(13).TrimEnd('/')
        if (!$relative -or $relative -match '[:\x00]' -or $relative.StartsWith('/')) { throw 'Invalid entry path' }
        foreach ($segment in $relative.Split('/')) {
          if (!$segment -or $segment -eq '.' -or $segment -eq '..' -or $segment.TrimEnd('.',' ') -ne $segment -or $segment -match '^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\.|$)') { throw 'Unsafe entry' }
        }
        if (!$paths.Add($relative)) { throw 'Duplicate entry' }
        if ((($entry.ExternalAttributes -shr 16) -band 0xF000) -eq 0xA000) { throw 'Symbolic links not allowed' }
        $destination = Full (Join-Path $stage $relative)
        if (!$destination.StartsWith($stage+'\',[StringComparison]::OrdinalIgnoreCase)) { throw 'Path escapes stage' }
        $total += $entry.Length
        if ($total -gt 2147483648) { throw 'Expanded package too large' }
      }
      if (!$paths.Contains('TraderApp.exe') -or !$paths.Contains('resources/app.asar')) { throw 'Missing app files' }
      foreach ($entry in $zip.Entries) {
        $name = $entry.FullName.Replace('\','/')
        if (!$name.StartsWith('win-unpacked/') -or $name -eq 'win-unpacked/') { continue }
        $destination = Join-Path $stage $name.Substring(13)
        if ($name.EndsWith('/')) { [IO.Directory]::CreateDirectory($destination) | Out-Null }
        else { [IO.Directory]::CreateDirectory((Split-Path -Parent $destination)) | Out-Null; [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,$destination,$false) }
      }
    } finally { $zip.Dispose() }
    # Refuse to hide unrelated user files when replacing the application directory.
    foreach ($item in Get-ChildItem -LiteralPath $root -Force) {
      if (!(Test-Path -LiteralPath (Join-Path $stage $item.Name))) { throw 'Application directory contains extra files' }
    }
    Set-Content -LiteralPath (Join-Path $work 'prepared') -Value 'ok' -Encoding ascii
    exit 0
  }
  if (!(Test-Path -LiteralPath (Join-Path $work 'prepared')) -or !(Test-Path -LiteralPath (Join-Path $stage 'TraderApp.exe'))) { throw 'Not prepared' }
  if (Test-Path -LiteralPath $backup) { throw 'Backup already exists' }
  $process = Get-Process -Id ([int]$plan.pid) -ErrorAction SilentlyContinue
  Set-Content -LiteralPath (Join-Path $work 'waiting') -Value 'ok' -Encoding ascii
  if ($process -and !$process.WaitForExit(90000)) { throw 'Application is still running' }
  if (Test-Path -LiteralPath (Join-Path $work 'aborted')) { throw 'Update cancelled before handoff' }
  $moved = $false
  for ($attempt=0; $attempt -lt 30; $attempt++) {
    try { Move-Item -LiteralPath $root -Destination $backup; $moved=$true; break }
    catch { Start-Sleep -Milliseconds 500 }
  }
  if (!$moved) { throw 'Cannot move running app' }
  try {
    Move-Item -LiteralPath $stage -Destination $root
    Start-Process -FilePath (Join-Path $root 'TraderApp.exe') -WorkingDirectory $root -ErrorAction Stop | Out-Null
  } catch {
    # Restore the old directory when replacement or process creation fails.
    if ((Test-Path -LiteralPath $root) -and !(Test-Path -LiteralPath $stage)) { Move-Item -LiteralPath $root -Destination $stage }
    if (!(Test-Path -LiteralPath $root)) { Move-Item -LiteralPath $backup -Destination $root }
    throw
  }
  Set-Content -LiteralPath (Join-Path $work 'installed') -Value 'ok' -Encoding ascii
} catch {
  Set-Content -LiteralPath (Join-Path $work 'failed') -Value $_.Exception.Message -Encoding utf8
  exit 1
}
