$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$workspace = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$qa = Join-Path $workspace ('.artifacts\update-helper-'+[guid]::NewGuid())
[IO.Directory]::CreateDirectory($qa) | Out-Null
$fixtureExe = Join-Path $qa 'fixture.exe'
Add-Type -TypeDefinition 'public class TestUpdate { public static void Main() { System.IO.File.WriteAllText(System.IO.Path.Combine(System.AppDomain.CurrentDomain.BaseDirectory,"launched"),"ok"); } }' -OutputAssembly $fixtureExe -OutputType WindowsApplication
function Case([string]$name,[bool]$badExe=$false,[bool]$traversal=$false) {
  $base=Join-Path $qa $name
  $root=Join-Path $base 'app'
  $stage=Join-Path $base ('.TraderApp-update-'+[guid]::NewGuid())
  $backup=Join-Path $base ('.TraderApp-backup-0.6.29-'+[guid]::NewGuid())
  $work=Join-Path $base 'work'
  $source=Join-Path $base 'source\win-unpacked'
  foreach($dir in @($root,$stage,$work,(Join-Path $root 'resources'),(Join-Path $source 'resources'))) { [IO.Directory]::CreateDirectory($dir) | Out-Null }
  Copy-Item -LiteralPath $fixtureExe -Destination (Join-Path $root 'TraderApp.exe')
  Set-Content -LiteralPath (Join-Path $root 'resources\app.asar') -Value 'old'
  if($badExe){Set-Content -LiteralPath (Join-Path $source 'TraderApp.exe') -Value 'invalid exe'}else{Copy-Item -LiteralPath $fixtureExe -Destination (Join-Path $source 'TraderApp.exe')}
  Set-Content -LiteralPath (Join-Path $source 'resources\app.asar') -Value 'new'
  $archive=Join-Path $base 'update.zip'
  [IO.Compression.ZipFile]::CreateFromDirectory((Split-Path -Parent $source),$archive)
  if($traversal){$zip=[IO.Compression.ZipFile]::Open($archive,[IO.Compression.ZipArchiveMode]::Update);try{$entry=$zip.CreateEntry('win-unpacked/../../escaped.txt');$writer=[IO.StreamWriter]::new($entry.Open());$writer.Write('bad');$writer.Dispose()}finally{$zip.Dispose()}}
  $plan=Join-Path $work 'plan.json'
  @{root=$root;stage=$stage;backup=$backup;work=$work;archive=$archive;sha256=(Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant();pid=2147483647} | ConvertTo-Json | Set-Content -LiteralPath $plan -Encoding utf8
  & powershell -NoProfile -NonInteractive -File (Join-Path $workspace 'electron\update-helper.ps1') -Mode Prepare -PlanFile $plan
  if($traversal){if($LASTEXITCODE -eq 0 -or (Test-Path -LiteralPath (Join-Path $base 'escaped.txt'))){throw 'Traversal accepted'};return}
  if($LASTEXITCODE -ne 0){throw "Preparation failed: $name"}
  & powershell -NoProfile -NonInteractive -File (Join-Path $workspace 'electron\update-helper.ps1') -Mode Install -PlanFile $plan
  if($badExe){if($LASTEXITCODE -eq 0 -or (Get-Content -LiteralPath (Join-Path $root 'resources\app.asar')).Trim() -ne 'old'){throw 'Rollback failed'}}
  else {if($LASTEXITCODE -ne 0){throw 'Replacement failed'};Start-Sleep -Milliseconds 500;if(!(Test-Path -LiteralPath (Join-Path $root 'launched')) -or (Get-Content -LiteralPath (Join-Path $backup 'resources\app.asar')).Trim() -ne 'old'){throw 'Launch/backup failed'}}
}
Case 'success'
Case 'rollback' $true
Case 'traversal' $false $true
Write-Output 'Update helper smoke passed: extraction, replacement, relaunch, old-version backup, rollback and ZIP traversal rejection.'
