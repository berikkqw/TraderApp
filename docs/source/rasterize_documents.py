from pathlib import Path
from pdf2image import convert_from_path, pdfinfo_from_path
import json
root = Path(__file__).resolve().parents[2]
folder = root / '.artifacts/documentation'
summary = []
for pdf in sorted(folder.glob('*.pdf')):
    target = folder / pdf.stem
    target.mkdir(exist_ok=True)
    pages = convert_from_path(str(pdf), dpi=110, fmt='png', output_folder=str(target), paths_only=True)
    for i, path in enumerate(pages, 1):
        Path(path).replace(target / f'page-{i:02}.png')
    summary.append({'file': pdf.stem, 'pages':len(pages), 'pdf_pages':pdfinfo_from_path(str(pdf))['Pages']})
(folder / 'page_counts.json').write_text(json.dumps(summary, indent=2), encoding='utf-8')
print(json.dumps(summary, indent=2))
