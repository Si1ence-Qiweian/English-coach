"""Real Piper voices + isolated settings and a local delayed model for desktop tests."""
import argparse
import json
from pathlib import Path
import shutil
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer

root=Path(__file__).resolve().parents[1];sys.path.insert(0,str(root/'backend'))
import numpy
import av
from piper_tts import PiperVoice
from coach import Engines,make_server
from connections import Connections
from voices import Voices
from chats import Chats

parser=argparse.ArgumentParser();parser.add_argument('--engine',type=Path,required=True);args=parser.parse_args()
class Model(BaseHTTPRequestHandler):
    def do_POST(self):
        body=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        if any('Delay' in m.get('content','') for m in body['messages']):time.sleep(1.5)
        answer=json.dumps({'message':{'content':json.dumps({'reply':'Hello. Shall we practice English together today?'})}}).encode()
        self.send_response(200);self.send_header('Content-Length',str(len(answer)));self.end_headers();self.wfile.write(answer)
    def log_message(self,*_):pass
with tempfile.TemporaryDirectory(dir=root/'build',prefix='voice-ui-') as directory:
    installed=Path(directory)/'voices';installed.mkdir()
    for name in ['en_US-norman-medium.onnx','en_US-norman-medium.onnx.json']:
        shutil.copyfile(root/'build/voice-switch-fixture/voices/norman'/name,installed/name)
    (installed/'broken.onnx').write_bytes(b'invalid test model');(installed/'broken.onnx.json').write_text('{}')
    model=ThreadingHTTPServer(('127.0.0.1',0),Model);threading.Thread(target=model.serve_forever,daemon=True).start()
    connections=Connections(directory);connections.save(dict(provider='ollama',base_url=f'http://127.0.0.1:{model.server_port}',model='voice-ui-test'))
    voices=Voices(args.engine/'voices/en_US-kristin-medium.onnx',directory)
    server=make_server(Engines(connections=connections,voices=voices),0,Chats(directory))
    def stop():sys.stdin.buffer.read();server.shutdown()
    threading.Thread(target=stop,daemon=True).start()
    print(json.dumps({'origin':f'http://127.0.0.1:{server.server_port}'}),flush=True)
    try:server.serve_forever()
    finally:server.server_close();model.shutdown();model.server_close()
