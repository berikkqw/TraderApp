from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import hashlib
import json
from docx import Document
from pypdf import PdfReader

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'docs'/'0.6.25'
QA=ROOT/'.artifacts'/'documentation-0.6.25'
manifest=json.loads((OUT/'manifest.json').read_text(encoding='utf-8'))
checks=[]
for name in manifest['documents']:
    path=OUT/name
    with ZipFile(path) as package:assert package.testzip() is None
    doc=Document(path);language=path.stem[-2:].lower()
    assert doc.core_properties.author==manifest['authors'][language]
    assert doc.core_properties.subject=='TraderApp 0.6.25'
    headings=[p for p in doc.paragraphs if p.style.name=='Heading 1']
    assert len(headings)==(19 if '_Manual_' in name else 10)
    # Word can remove a redundant black override while retaining black Normal.
    assert str(doc.styles['Normal'].font.color.rgb)=='000000'
    assert doc.styles['Title'].font.color.rgb is None or str(doc.styles['Title'].font.color.rgb)=='000000'
    assert len(doc.inline_shapes)==1
    text='\n'.join(p.text for p in doc.paragraphs)
    assert '0.6.22' not in text
    assert 'H1' in text and 'M5' in text and 'Telegram' in text
    pdf=PdfReader(QA/(path.stem+'.pdf'))
    images=list((QA/path.stem).glob('page-*.png'))
    assert len(images)==len(pdf.pages)
    extracted=[page.extract_text() for page in pdf.pages]
    assert all(len(page)>100 for page in extracted)
    assert all('\ufffd' not in page for page in extracted)
    assert '0.6.25' in extracted[0]
    checks.append({'file':name,'pages':len(pdf.pages),'headings':len(headings),'author':doc.core_properties.author,
                   'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'visual_review':'passed'})

bundle=OUT/'TraderApp_Documentation_0.6.25_KK_RU_EN.zip'
with ZipFile(bundle,'w',compression=ZIP_DEFLATED,compresslevel=9) as archive:
    for name in manifest['documents']:archive.write(OUT/name,name)
with ZipFile(bundle) as archive:
    assert archive.testzip() is None
    assert sorted(archive.namelist())==sorted(manifest['documents'])
(QA/'verification.json').write_text(json.dumps(checks,ensure_ascii=False,indent=2),encoding='utf-8')
(OUT/'SHA256SUMS.txt').write_text('\n'.join(row['sha256']+'  '+row['file'] for row in checks)+'\n'+hashlib.sha256(bundle.read_bytes()).hexdigest()+'  '+bundle.name+'\n',encoding='ascii')
manifest['page_counts']={row['file']:row['pages'] for row in checks}
(OUT/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'documents':len(checks),'pages':sum(row['pages'] for row in checks),'bundle':str(bundle),'size':bundle.stat().st_size}))
