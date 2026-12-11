from pathlib import Path
from PIL import Image
root=Path(__file__).resolve().parents[1]
res=root/'android/app/src/main/res'
source=Image.open(root/'branding/TraderApp-logo-bw.png').convert('RGBA')
base=Image.new('RGB',source.size,'#101214');base.paste(source,mask=source.getchannel('A'))
for density,size in [('mdpi',48),('hdpi',72),('xhdpi',96),('xxhdpi',144),('xxxhdpi',192)]:
    folder=res/('mipmap-'+density);folder.mkdir(exist_ok=True)
    for name in ['ic_launcher.png','ic_launcher_round.png']:
        base.resize((size,size),Image.Resampling.LANCZOS).save(folder/name)
    full=int(size*2.25); logo=base.resize((size,size),Image.Resampling.LANCZOS)
    foreground=Image.new('RGBA',(full,full),'#101214');foreground.paste(logo,((full-size)//2,(full-size)//2))
    foreground.save(folder/'ic_launcher_foreground.png')
for path in res.glob('drawable*/splash.png'):
    with Image.open(path) as old: w,h=old.size
    splash=Image.new('RGB',(w,h),'#101214');side=max(48,min(w,h)//4)
    splash.paste(base.resize((side,side),Image.Resampling.LANCZOS),((w-side)//2,(h-side)//2));splash.save(path)
