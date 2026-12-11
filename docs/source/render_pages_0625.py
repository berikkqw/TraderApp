"""Use the packaged DOCX rasterizer with PDFs exported by native Word on Windows.

The bundled renderer cannot convert here because no bundled LibreOffice exists
on this Windows host. Word export updates TOCs and supplies the verified PDF.
No installed LibreOffice or managed runtime files are changed.
"""
from pathlib import Path
import importlib.util
import tempfile
import json

ROOT=Path(__file__).resolve().parents[2]
QA=ROOT/'.artifacts'/'documentation-0.6.25'
TEMP=QA/'temp';TEMP.mkdir(parents=True,exist_ok=True)
tempfile.tempdir=str(TEMP)
renderer=Path('C:/Users/ASUS/.codex/plugins/cache/openai-primary-runtime/documents/26.1020.11348/skills/documents/render_docx.py')
spec=importlib.util.spec_from_file_location('packaged_docx_renderer',renderer)
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)

def use_word_pdf(doc_path,*args,**kwargs):
    pdf=QA/(Path(doc_path).stem+'.pdf')
    if not pdf.is_file():raise FileNotFoundError(pdf)
    return str(pdf),'Native Word PDF export'

module.convert_to_pdf=use_word_pdf
summary=[]
for doc in sorted((ROOT/'docs'/'0.6.25').glob('TraderApp_*.docx')):
    paths=module.rasterize(str(doc),str(QA/doc.stem),110,False,False)
    for stale in (QA/doc.stem).glob('page-*.png'):
        if int(stale.stem.split('-')[-1])>len(paths):stale.unlink()
    summary.append({'document':doc.name,'pages':len(paths)})
    print(doc.name,len(paths),flush=True)
(QA/'page_counts.json').write_text(json.dumps(summary,indent=2),encoding='utf-8')
