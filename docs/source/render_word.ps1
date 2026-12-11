param([string]$DocumentPattern = '*.docx')
$ErrorActionPreference = 'Stop'
$taskRoot = if ($PSScriptRoot) { [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..')) } else { (Get-Location).Path }
$documentsPath = Join-Path $taskRoot 'docs/0.6.22'
$renderPath = Join-Path $taskRoot '.artifacts/documentation'
New-Item -ItemType Directory -Force -Path $renderPath | Out-Null
$wordInstance = $null
$openedDocument = $null
try {
    $wordInstance = New-Object -ComObject Word.Application
    $wordInstance.Visible = $false
    $wordInstance.DisplayAlerts = 0
    $wordInstance.AutomationSecurity = 3
    foreach ($file in Get-ChildItem -LiteralPath $documentsPath -Filter $DocumentPattern) {
        $openedDocument = $wordInstance.Documents.Open($file.FullName, $false, $false)
        $openedDocument.Fields.Update() | Out-Null
        foreach ($toc in $openedDocument.TablesOfContents) { $toc.Update() }
        $openedDocument.Repaginate()
        foreach ($toc in $openedDocument.TablesOfContents) { $toc.UpdatePageNumbers() }
        $openedDocument.Save()
        $pdfPath = Join-Path $renderPath ($file.BaseName + '.pdf')
        $openedDocument.ExportAsFixedFormat($pdfPath, 17)
        $pages = $openedDocument.ComputeStatistics(2)
        Write-Output ($file.Name + ': ' + $pages + ' pages')
        $openedDocument.Close(0)
        [void][System.Runtime.InteropServices.Marshal]::FinalReleaseComObject($openedDocument)
        $openedDocument = $null
    }
} finally {
    if ($null -ne $openedDocument) { $openedDocument.Close(0) }
    if ($null -ne $wordInstance) {
        $wordInstance.Quit(0)
        [void][System.Runtime.InteropServices.Marshal]::FinalReleaseComObject($wordInstance)
    }
}
