param([string]$DocumentPattern = '*.docx')
$ErrorActionPreference = 'Stop'
$taskRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$documentsPath = Join-Path $taskRoot 'docs/0.6.25'
$renderPath = Join-Path $taskRoot '.artifacts/documentation-0.6.25'
New-Item -ItemType Directory -Force -Path $renderPath | Out-Null
$wordInstance = $null
$openedDocument = $null
try {
    $wordInstance = New-Object -ComObject Word.Application
    $wordInstance.Visible = $false
    $wordInstance.DisplayAlerts = 0
    $wordInstance.AutomationSecurity = 3
    $wordInstance.Options.CheckSpellingAsYouType = $false
    $wordInstance.Options.CheckGrammarAsYouType = $false
    foreach ($file in Get-ChildItem -LiteralPath $documentsPath -Filter $DocumentPattern) {
        Write-Output ('Opening '+$file.Name)
        $openedDocument = $wordInstance.Documents.Open($file.FullName, $false, $false)
        Write-Output ('Updating '+$file.Name)
        $openedDocument.Fields.Update() | Out-Null
        for ($tocIndex=1; $tocIndex -le $openedDocument.TablesOfContents.Count; $tocIndex++) { $openedDocument.TablesOfContents.Item($tocIndex).Update() }
        Write-Output ('Paginating '+$file.Name)
        $openedDocument.Repaginate()
        for ($tocIndex=1; $tocIndex -le $openedDocument.TablesOfContents.Count; $tocIndex++) { $openedDocument.TablesOfContents.Item($tocIndex).UpdatePageNumbers() }
        Write-Output ('Saving '+$file.Name)
        $openedDocument.Save()
        Write-Output ('Exporting '+$file.Name)
        $pdfOutput = Join-Path $renderPath ($file.BaseName + '.pdf')
        $openedDocument.ExportAsFixedFormat($pdfOutput, 17)
        Write-Output ($file.Name + ': ' + $openedDocument.ComputeStatistics(2) + ' pages')
        $openedDocument.Close(0)
        [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($openedDocument)
        $openedDocument = $null
    }
} finally {
    if ($null -ne $openedDocument) { $openedDocument.Close(0) }
    if ($null -ne $wordInstance) {
        $wordInstance.Quit(0)
        [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($wordInstance)
    }
}
