from pathlib import Path
import importlib.util
import tempfile
from PIL import Image, ImageOps, ImageDraw
root=Path(__file__).resolve().parents[2]
qa=root/'.artifacts/labs'
(qa/'temp').mkdir(exist_ok=True)
tempfile.tempdir=str(qa/'temp')
path=Path('C:/Users/ASUS/.codex/plugins/cache/openai-primary-runtime/documents/26.1104.11149/skills/documents/render_docx.py')
spec=importlib.util.spec_from_file_location('renderer',path)
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
m.convert_to_pdf=lambda *a,**k:(str(qa/'report.pdf'),'Native Word export after LibreOffice unavailable')
pages=m.rasterize(str(root/'docs/labs/TraderApp_Laboratory_Report_1-7_RU.docx'),str(qa/'pages'),100,False,False)
for start in range(0,len(pages),4):
 sheet=Image.new('RGB',(1224,1584),'#bbb')
 for i,path in enumerate(pages[start:start+4]):
  im=Image.open(path).convert('RGB');im.thumbnail((602,772));sheet.paste(im,((i%2)*612,(i//2)*792))
 sheet.save(qa/f'preview-{start//4}.jpg')
print('Pages',len(pages))
