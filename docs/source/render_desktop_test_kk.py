from pathlib import Path
import importlib.util
from PIL import Image
root=Path(__file__).resolve().parents[2]
qa=root/'.artifacts/desktop-test-kk'
script=Path('C:/Users/ASUS/.codex/plugins/cache/openai-primary-runtime/documents/26.1118.11504/skills/documents/render_docx.py')
spec=importlib.util.spec_from_file_location('renderer',script)
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
# Use the native Word PDF conversion because LibreOffice is absent on this host.
m.convert_to_pdf=lambda *a,**k:(str(qa/'report.pdf'),'Microsoft Word PDF export; LibreOffice unavailable')
pages=m.rasterize(str(root/'docs/labs/TraderApp_Desktop_Test_Report_KK.docx'),str(qa/'pages'),120,False,False)
for start in range(0,len(pages),3):
    sheet=Image.new('RGB',(1530,700),'#ccc')
    for i,path in enumerate(pages[start:start+3]):
        im=Image.open(path).convert('RGB');im.thumbnail((500,660));sheet.paste(im,(i*510,20))
    sheet.save(qa/f'preview-{start//3}.png')
print('Pages',len(pages))

