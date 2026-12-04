"""Offline catalog/download transport with real Piper models and real local HTTP routes."""
from io import BytesIO
import json
from pathlib import Path
import runpy
import sys
import time
import wave

root=Path(__file__).resolve().parents[1];sys.path.insert(0,str(root/'backend'))
import market
model=root/'build/voice-switch-fixture/voices/norman/en_US-norman-medium.onnx'
entry=dict(slug='norman-market-test',name='Norman English Test',repo='rhasspy/piper-voices',onnx='voice.onnx',json='voice.onnx.json',
           lang='en',quality='medium',author='Fixture',license='Test transport',usable=True,piperPlus=False,phonemeType='espeak',voices=1)
catalog=[entry,{**entry,'slug':'incompatible-test','name':'Piper Plus Test','piperPlus':True},
         {**entry,'slug':'french-test','name':'French Test','lang':'fr'}]
sample=BytesIO()
with wave.open(sample,'wb') as wav:wav.setnchannels(1);wav.setsampwidth(2);wav.setframerate(22050);wav.writeframes(b'\0\0'*2205)
market.read_public=lambda url,limit:json.dumps(catalog).encode() if url==market.CATALOG else sample.getvalue()

class Transport:
    def __init__(self,url):
        path=Path(str(model)+'.json') if url.endswith('.json') else model
        self.file=path.open('rb');self.headers={'Content-Length':str(path.stat().st_size)}
    def read(self,n):
        if n>65536:time.sleep(.006)
        return self.file.read(n)
    def __enter__(self):return self
    def __exit__(self,*_):self.file.close()

market.open_public=Transport
runpy.run_path(str(root/'tools/voice-fixture.py'),run_name='__main__')
