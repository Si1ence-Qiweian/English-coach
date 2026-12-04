"""Build a relocatable Windows x64 voice environment. Run with Python 3.12 x64."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import urllib.request
import zipfile

ROOT=Path(__file__).resolve().parents[1]

def digest(path):
    with open(path,'rb') as stream:
        return hashlib.file_digest(stream,'sha256').hexdigest()

def download(url, target, sha=None):
    target.parent.mkdir(parents=True,exist_ok=True)
    if not target.exists():
        partial=target.with_name(target.name+'.part')
        print('Download:',url,flush=True)
        with urllib.request.urlopen(url,timeout=120) as response, partial.open('wb') as out:
            shutil.copyfileobj(response,out)
        if sha and digest(partial)!=sha:
            raise RuntimeError('Checksum mismatch: '+target.name)
        partial.replace(target)
    if sha and digest(target)!=sha:
        raise RuntimeError('Checksum mismatch: '+target.name)

def run(args, **kwargs):
    subprocess.run([str(x) for x in args],check=True,**kwargs)

def build(output, resume=False):
    if os.name!='nt' or sys.version_info[:2]!=(3,12) or platform.architecture()[0]!='64bit':
        raise RuntimeError('Build requires Windows x64 Python 3.12.')
    output=output.resolve()
    if output.exists() and not (resume and (output/'build-state.json').is_file()):
        raise RuntimeError('Output already exists. Use a fresh --output directory: '+str(output))
    source=json.loads((ROOT/'installer/voice-sources.json').read_text())
    cache=ROOT/'build/downloads'
    archive=cache/'python-3.12.9-embed-amd64.zip'
    download(source['python']['url'],archive,source['python']['sha256'])
    runtime=output/'python';runtime.mkdir(parents=True,exist_ok=True)
    (output/'build-state.json').write_text('{"builder":1}',encoding='utf-8')
    with zipfile.ZipFile(archive) as z:
        for name in z.namelist():
            if not (runtime/name).resolve().is_relative_to(runtime):
                raise RuntimeError('Unsafe Python archive entry.')
        z.extractall(runtime)
    (runtime/'python312._pth').write_text('python312.zip\n.\nLib/site-packages\nimport site\n',encoding='ascii')
    site=runtime/'Lib/site-packages'
    from vcrt import extract
    vcrt=cache/'vc_redist.x64.exe'
    download(source['vcrt']['url'],vcrt,source['vcrt']['sha256'])
    extract(vcrt,runtime,cache/'vcrt-extracted')
    report=output/'dependency-report.json'
    lock=ROOT/'installer/voice-requirements.lock'
    args=[sys.executable,'-m','pip','install','--disable-pip-version-check','--only-binary=:all:',
          '--target',site,'--report',report]
    if lock.exists():
        args+=['--require-hashes','-r',lock]
    else:
        args+=['faster-whisper==1.2.1','piper-tts==1.9.0','av==18.1.1']
    if not (resume and report.exists()):
        run(args)
    packages=json.loads(report.read_text(encoding='utf-8'))['install']
    if not lock.exists():
        lines=['# Windows x64 / CPython 3.12. Generated from PyPI wheel hashes.']
        for package in packages:
            meta=package['metadata'];sha=package['download_info']['archive_info']['hashes']['sha256']
            lines.append(meta['name']+'=='+meta['version']+' --hash=sha256:'+sha)
        lock.write_text('\n'.join(lines)+'\n',encoding='utf-8')
    for model in ('whisper','voice'):
        spec=source[model]
        for remote,local in spec['files'].items():
            url='https://huggingface.co/'+spec['repository']+'/resolve/'+spec['revision']+'/'+remote
            cached=cache/model/spec['revision']/Path(remote).name
            download(url,cached)
            target=output/local;target.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(cached,target)
    licenses=output/'licenses';licenses.mkdir(exist_ok=True)
    shutil.copyfile(vcrt,licenses/'VC_redist.x64.exe')
    shutil.copyfile(site/'piper_tts-1.9.0.dist-info/licenses/COPYING',licenses/'Piper-COPYING')
    for name,url in source['licenses'].items():
        download(url,cache/'licenses'/name)
        shutil.copyfile(cache/'licenses'/name,licenses/name)
    shutil.copyfile(ROOT/'installer/voice-sources.json',output/'sources.json')
    shutil.copyfile(lock,output/'requirements.lock')
    (licenses/'NOTICE.txt').write_text('Python: see python/LICENSE.txt.\nPython packages: license files in python/Lib/site-packages/*.dist-info.\nPiper engine: GPL-3.0-or-later; see Piper-COPYING, dependency-report.json and sources.json.\nWhisper: MIT, see Whisper-LICENSE and models/whisper-base.en/README.md.\nDefault voice: Kristin, see voices/MODEL_CARD.\nSource and license materials must accompany redistribution.\n',encoding='utf-8')
    # Real synthesis + recognition, independent of the user's model cache and Python installation.
    env={**os.environ,'HF_HUB_OFFLINE':'1','HF_HUB_DISABLE_TELEMETRY':'1','PYTHONNOUSERSITE':'1'}
    for key in ('PYTHONPATH','PYTHONHOME','PYTHONSTARTUP'):
        env.pop(key,None)
    run([runtime/'python.exe','-B',ROOT/'tools/check-voice.py','--engine',output],env=env,cwd=output)
    files={str(p.relative_to(output)).replace('\\','/'):{'sha256':digest(p),'size':p.stat().st_size}
           for p in output.rglob('*') if p.is_file() and p.name!='engine.json'}
    manifest={'format':1,'python':'python/python.exe','voice':'voices/en_US-kristin-medium.onnx',
              'asr':'models/whisper-base.en','files':files}
    (output/'engine.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
    bundle=ROOT/'installer/vendor/voice-engine.zip';bundle.parent.mkdir(parents=True,exist_ok=True)
    with zipfile.ZipFile(bundle,'w',zipfile.ZIP_DEFLATED,compresslevel=6) as z:
        for p in output.rglob('*'):
            if p.is_file():z.write(p,p.relative_to(output))
    metadata={'name':bundle.name,'sha256':digest(bundle),'size':bundle.stat().st_size}
    (ROOT/'installer/voice-bundle.json').write_text(json.dumps(metadata,indent=2)+'\n',encoding='utf-8')
    print('Voice bundle ready:',metadata,flush=True)

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--output',type=Path,default=ROOT/'build/voice-engine');parser.add_argument('--resume',action='store_true')
    args=parser.parse_args();build(args.output,args.resume)
