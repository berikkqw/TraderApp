param([string]$MetaEditor = 'C:\Program Files\MetaTrader 5\MetaEditor64.exe')
$ErrorActionPreference = 'Stop'
$botFolder = Join-Path $PSScriptRoot 'TraderApp_ICT_M15_M1'
$sourceFile = Join-Path $botFolder 'TraderApp_ICT_M15_M1.mq5'
if (!(Test-Path -LiteralPath $MetaEditor -PathType Leaf)) { throw 'MetaEditor not found. Pass -MetaEditor with your installed compiler path.' }
$compilerArgs = '/compile:"' + $sourceFile + '" /log'
Start-Process -FilePath $MetaEditor -ArgumentList $compilerArgs -WindowStyle Hidden -Wait
$compileLog = Get-Content -LiteralPath (Join-Path $botFolder 'TraderApp_ICT_M15_M1.log') -Raw
if ($compileLog -notmatch 'Result: 0 errors, 0 warnings') { throw 'Compilation failed or contains warnings. Inspect the compiler log.' }
$outputFolder = Join-Path $PSScriptRoot 'release'
$packageFolder = Join-Path $outputFolder 'TraderApp_ICT_M15_M1_v1.00'
New-Item -ItemType Directory -Path $packageFolder -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $botFolder 'TraderApp_ICT_M15_M1.ex5') -Destination $packageFolder
Copy-Item -LiteralPath (Join-Path $botFolder 'Demo.set') -Destination $packageFolder
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'README_kk.html') -Destination $packageFolder
$manualText = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'README.md') -Raw
[System.IO.File]::WriteAllText((Join-Path $packageFolder 'README_kk.txt'), $manualText, [System.Text.UTF8Encoding]::new($true))
$zipPath = Join-Path $outputFolder 'TraderApp_ICT_M15_M1_v1.00.zip'
Compress-Archive -LiteralPath @((Join-Path $packageFolder 'TraderApp_ICT_M15_M1.ex5'),(Join-Path $packageFolder 'Demo.set'),(Join-Path $packageFolder 'README_kk.html'),(Join-Path $packageFolder 'README_kk.txt')) -DestinationPath $zipPath -Force
$zipHash = Get-FileHash -LiteralPath $zipPath -Algorithm SHA256
Set-Content -LiteralPath ($zipPath + '.sha256') -Value ($zipHash.Hash + '  ' + (Split-Path $zipPath -Leaf)) -Encoding ascii
Write-Output 'MetaEditor: 0 errors, 0 warnings'
Write-Output $zipPath
