"""Offline smoke test: import dependencies, synthesize WAV, transcribe it with bundled ASR."""
import argparse
import json
from pathlib import Path
import tempfile
import wave
import ctypes

parser=argparse.ArgumentParser();parser.add_argument('--engine',type=Path,required=True)
args=parser.parse_args();root=args.engine.resolve()
import av
import sqlite3
from faster_whisper import WhisperModel
from piper_tts import PiperVoice
voice=PiperVoice.load(str(root/'voices/en_US-kristin-medium.onnx'),espeak_data_dir='python/Lib/site-packages/piper_tts/espeak-ng-data')
model=WhisperModel(str(root/'models/whisper-base.en'),device='cpu',compute_type='int8',local_files_only=True)
kernel=ctypes.WinDLL('kernel32',use_last_error=True)
kernel.GetModuleHandleW.argtypes=[ctypes.c_wchar_p];kernel.GetModuleHandleW.restype=ctypes.c_void_p
kernel.GetModuleFileNameW.argtypes=[ctypes.c_void_p,ctypes.c_wchar_p,ctypes.c_uint]
for name in ('msvcp140.dll','msvcp140_1.dll','vcruntime140.dll','vcruntime140_1.dll'):
    handle=kernel.GetModuleHandleW(name);buffer=ctypes.create_unicode_buffer(32768)
    if not handle or not kernel.GetModuleFileNameW(handle,buffer,len(buffer)) or not Path(buffer.value).is_relative_to(root):
        raise RuntimeError('Runtime unexpectedly depends on a system VC library: '+name+' '+buffer.value)
with tempfile.TemporaryDirectory() as directory:
    wav=Path(directory)/'speech.wav'
    with wave.open(str(wav),'wb') as output:
        voice.synthesize_wav('Hello. I would like to practice English today.',output)
    segments,_=model.transcribe(str(wav),language='en',vad_filter=True,beam_size=1)
    text=' '.join(x.text for x in segments).strip()
    if 'english' not in text.lower():
        raise RuntimeError('Bundled speech recognition smoke test failed: '+text)
    result=dict(python='independent embedded runtime',av=av.__version__,sqlite=sqlite3.sqlite_version,transcript=text,wav_bytes=wav.stat().st_size)
    print(json.dumps(result),flush=True)
