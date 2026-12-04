"""Extract app-local x64 VC runtime DLLs from a hash-pinned Microsoft redistributable."""
from pathlib import Path
import shutil
import struct
import subprocess

def extract(archive, destination, work):
    tool=shutil.which('7z') or r'C:\Program Files\7-Zip\7z.exe'
    if not Path(tool).is_file():
        raise RuntimeError('Build requires 7-Zip to extract Microsoft app-local runtime DLLs.')
    work.mkdir(parents=True,exist_ok=True)
    data=archive.read_bytes();offset=0;folders=[]
    while True:
        pos=data.find(b'MSCF',offset)
        if pos<0:break
        offset=pos+4
        size=struct.unpack_from('<I',data,pos+8)[0]
        if size<36 or pos+size>len(data):continue
        cab=work/f'container-{pos}.cab';cab.write_bytes(data[pos:pos+size])
        folder=work/f'container-{pos}';folders.append(folder)
        subprocess.run([tool,'x','-y',str(cab),'-o'+str(folder)],check=True,stdout=subprocess.DEVNULL)
    for folder in folders:
        for item in list(folder.iterdir()):
            if item.is_file() and item.read_bytes()[:4]==b'MSCF':
                subprocess.run([tool,'x','-y',str(item),'-o'+str(folder/(item.name+'-files'))],check=True,stdout=subprocess.DEVNULL)
    found=[]
    for item in work.rglob('*.dll_amd64'):
        name=item.name.removesuffix('_amd64')
        shutil.copyfile(item,destination/name);found.append(name)
    if not {'msvcp140.dll','msvcp140_1.dll','vcruntime140.dll','vcruntime140_1.dll'}.issubset(found):
        raise RuntimeError('Microsoft app-local runtime files missing.')
    return sorted(set(found))
