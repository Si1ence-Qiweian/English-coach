"""Format the user-supplied original PNG as a multi-resolution Windows icon."""
from pathlib import Path
from PIL import Image

root=Path(__file__).resolve().parents[1]
with Image.open(root/'assets/voca.png') as image:
    image.save(root/'assets/voca.ico',format='ICO',sizes=[(n,n) for n in (16,24,32,48,64,128,256)])
