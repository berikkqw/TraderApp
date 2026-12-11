$ErrorActionPreference = 'Stop'
$root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$qa = Join-Path $root '.artifacts/desktop-test-kk'
New-Item -ItemType Directory -Force -Path $qa | Out-Null
$wordInstance = $null
$openedDocument = $null
try {
    $wordInstance = [System.Runtime.InteropServices.Marshal]::GetActiveObject('Word.Application')
    
    
    
    $openedDocument = $wordInstance.Documents.Open((Join-Path $root 'docs/labs/TraderApp_Desktop_Test_Report_KK.docx'), $false, $true)
    
    $openedDocument.ExportAsFixedFormat((Join-Path $qa 'report.pdf'), 17)
    Write-Output ('Pages: ' + $openedDocument.ComputeStatistics(2))
} finally {
    if ($null -ne $openedDocument) { $openedDocument.Close(0) }
    if ($null -ne $wordInstance) {  [void][System.Runtime.InteropServices.Marshal]::FinalReleaseComObject($wordInstance) }
}



