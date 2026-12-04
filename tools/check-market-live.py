"""Opt-in real Internet + Piper check; writes only disposable project build data."""
import argparse
import base64
import json
from pathlib import Path
import sys
import tempfile
import time

parser=argparse.ArgumentParser();parser.add_argument('--engine',type=Path,required=True);args=parser.parse_args()
root=Path(__file__).resolve().parents[1];sys.path.insert(0,str(root/'backend'))
import numpy
import av
from piper_tts import PiperVoice
from voices import Voices
from market import Market

directory=Path(tempfile.mkdtemp(prefix='market-live-',dir=root/'build'))
voices=Voices(args.engine/'voices/en_US-kristin-medium.onnx',directory)
market=Market(voices)
catalog=market.catalog()
print(json.dumps({'catalog':len(catalog['items']),'compatible':sum(not x['reason'] for x in catalog['items'])}),flush=True)
slug='alan-english-gb-low'
try:
    sample=market.preview(slug)
    (directory/'online-sample.wav').write_bytes(base64.b64decode(sample['audio']))
    print('PASS online sample',flush=True)
except RuntimeError as error:
    print('Online sample unavailable: '+str(error),flush=True)
market.start(slug)
deadline=time.monotonic()+180
previous=None
while time.monotonic()<deadline:
    job=market.status()['jobs'][0]
    progress=(job['state'],job['received']//(2*1024*1024))
    if progress!=previous:print(json.dumps(job,ensure_ascii=True),flush=True);previous=progress
    if job['state'] not in {'downloading','validating'}:break
    time.sleep(.3)
assert job['state']=='done',job
ident=market.installed_id(slug)
assert voices.selected=='default'
voices.handle('select',{'id':ident})
audio,revision=voices.speak('Hello. This voice was downloaded from the voice market. Let us practice English.')
(directory/'downloaded-voice.wav').write_bytes(base64.b64decode(audio))
restored=Voices(voices.default,directory)
assert restored.selected==ident
restored.speak('This selection is restored.')
print('PASS real catalog, atomic download, local Piper validation, select, synthesis, restart restore: '+str(directory),flush=True)
