"""Collect pinned upstream source and license material for release redistribution."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import tarfile
import urllib.request
import zipfile
ROOT=Path(__file__).resolve().parents[1]
VERSION=json.loads((ROOT/'package.json').read_text())['version']
cache=ROOT/'build/release-sources';cache.mkdir(parents=True,exist_ok=True)
stage=ROOT/'dist'/VERSION;stage.mkdir(parents=True,exist_ok=True)
manifest=[]
parser=argparse.ArgumentParser();parser.add_argument('--reuse-manifest',type=Path);options=parser.parse_args()

def fetch(name,url,expected=None):
    path=cache/name
    if not path.exists():
        print('Source:',name,flush=True)
        part=path.with_suffix(path.suffix+'.part')
        with urllib.request.urlopen(url,timeout=120) as response,part.open('wb') as out:
            while chunk:=response.read(1024*1024):out.write(chunk)
        part.replace(path)
    with path.open('rb') as stream:sha=hashlib.file_digest(stream,'sha256').hexdigest()
    if expected and sha!=expected:raise RuntimeError('Source checksum mismatch: '+name)
    manifest.append(dict(file=name,url=url,sha256=sha,size=path.stat().st_size))
    return path

if options.reuse_manifest:
    previous=json.loads(options.reuse_manifest.read_text(encoding='utf-8'))
    current=json.loads((ROOT/'build/voice-engine/dependency-report.json').read_text(encoding='utf-8'))
    if previous['python_dependencies']!=current:raise RuntimeError('Dependency inputs changed; cannot reuse old source manifest.')
    required={'piper_tts-1.9.0.tar.gz','av-18.1.1.tar.gz','espeak-ng-724808c5a83f9ef95fdd0db886ba7ba537ff224a.tar.gz','ffmpeg-8.1.3.tar.xz'}
    if not required.issubset({x['file'] for x in previous['sources']}):raise RuntimeError('Missing pinned source material.')
    for entry in previous['sources']:fetch(entry['file'],entry['url'],entry['sha256'])
else:
    for package,version in [('piper-tts','1.9.0'),('av','18.1.1')]:
        data=json.load(urllib.request.urlopen(f'https://pypi.org/pypi/{package}/{version}/json',timeout=30))
        source=next(x for x in data['urls'] if x['packagetype']=='sdist')
        fetch(source['filename'],source['url'],source['digests']['sha256'])
    espeak='724808c5a83f9ef95fdd0db886ba7ba537ff224a'
    fetch('espeak-ng-'+espeak+'.tar.gz','https://codeload.github.com/espeak-ng/espeak-ng/tar.gz/'+espeak)
    headers={'User-Agent':'English-coach-source-bundle'}
    if os.environ.get('GITHUB_TOKEN'):headers['Authorization']='Bearer '+os.environ['GITHUB_TOKEN']
    tree=json.load(urllib.request.urlopen(urllib.request.Request('https://api.github.com/repos/espeak-ng/espeak-ng/git/trees/'+espeak+'?recursive=1',headers=headers),timeout=30))
    for item in tree['tree']:
        if item['mode']=='160000' and 'ucd' in item['path']:
            fetch('ucd-tools-'+item['sha']+'.tar.gz','https://codeload.github.com/espeak-ng/ucd-tools/tar.gz/'+item['sha'])
    fetch('ffmpeg-8.1.3.tar.xz','https://ffmpeg.org/releases/ffmpeg-8.1.3.tar.xz')
sources=stage/'SOURCE-MANIFEST.json'
sources.write_text(json.dumps({'version':VERSION,'sources':manifest,'runtime_branding':json.loads((ROOT/'installer/runtime/voca-branding.json').read_text(encoding='utf-8-sig')),'python_dependencies':json.loads((ROOT/'build/voice-engine/dependency-report.json').read_text(encoding='utf-8'))},ensure_ascii=False,indent=2),encoding='utf-8')
archive=stage/f'Voca-{VERSION}-ThirdParty-Sources.zip'
with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED) as out:
    for entry in manifest:out.write(cache/entry['file'],'sources/'+entry['file'])
    out.write(sources,'SOURCE-MANIFEST.json')
    for name in ['LICENSE','THIRD_PARTY_NOTICES.md','installer/voice-sources.json','installer/voice-requirements.lock','tools/build-voice.py','tools/vcrt.py','tools/brand-runtime.ps1','tools/build-icons.py','installer/runtime/voca-branding.json','build/tools/rcedit-x64.json']:
        out.write(ROOT/name,name)
    out.writestr('README.txt','Voca '+VERSION+' third-party source materials.\nApplication source is supplied by the matching Git tag.\nPiper source includes the exact CMake build and eSpeak patches; use the pinned eSpeak/ucd sources included here.\nOriginal component licenses remain applicable.\nPython dependency wheel sources and hashes are recorded in SOURCE-MANIFEST.json and voice-requirements.lock.\n')
print('Source archive ready:',archive,flush=True)
