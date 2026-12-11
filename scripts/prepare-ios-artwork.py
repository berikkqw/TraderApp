from pathlib import Path
from PIL import Image
root = Path(__file__).resolve().parents[1]
# Mechanical app-store sizing of the existing author-approved logo.
source = Image.open(root/'branding/TraderApp-logo-bw.png').convert('RGBA')
icon = Image.new('RGB', source.size, '#101214')
icon.paste(source, mask=source.getchannel('A'))
icon.resize((1024,1024), Image.Resampling.LANCZOS).save(root/'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png')
splash = Image.new('RGB', (2732,2732), '#101214')
logo = icon.resize((640,640), Image.Resampling.LANCZOS)
splash.paste(logo, ((2732-640)//2,(2732-640)//2))
for name in ('splash-2732x2732.png','splash-2732x2732-1.png','splash-2732x2732-2.png'):
    splash.save(root/'ios/App/App/Assets.xcassets/Splash.imageset'/name)
