$ErrorActionPreference = 'Stop'
$root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$qa = Join-Path $root '.artifacts/desktop-test-kk'
New-Item -ItemType Directory -Force -Path $qa | Out-Null
$wordInstance = $null
$openedDocument = $null
try {
    $wordInstance = New-Object -ComObject Word.Application
    $wordInstance.Visible = $false
    $wordInstance.DisplayAlerts = 0
    $wordInstance.AutomationSecurity = 3
    $openedDocument = $wordInstance.Documents.Open((Join-Path $root 'docs/labs/TraderApp_Desktop_Test_Report_KK.docx'), $false, $true)
    $openedDocument.Repaginate()
    $openedDocument.ExportAsFixedFormat((Join-Path $qa 'report.pdf'), 17)
    Write-Output ('Pages: ' + $openedDocument.ComputeStatistics(2))
} finally {
    if ($null -ne $openedDocument) { $openedDocument.Close(0) }
    if ($null -ne $wordInstance) { $wordInstance.Quit(0); [void][System.Runtime.InteropServices.Marshal]::FinalReleaseComObject($wordInstance) }
}

