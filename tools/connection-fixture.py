"""Isolated local services for Electron UI integration checks; no real credentials."""
import json
from pathlib import Path
import sys
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'backend'))
from coach import Engines, make_server
from connections import Connections
from chats import Chats
from voices import Voices


class FakeModel(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path.endswith('/models'):
            self.reply({'data':[{'id':'fixture:4b'}]})
        else:
            self.reply({'models':[{'name':'fixture:4b'}]})
    def do_POST(self):
        data=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        if self.path.startswith('/invalid'):
            self.reply({'error':'do not echo remote content'},401)
            return
        result={'reply':'Sounds good. What happened next?'}
        if 'learner_samples' in json.dumps(data):
            result={'feedback':[],'retry':'Tell me about your day.'}
        if self.path.endswith('/chat/completions'):
            self.reply({'choices':[{'message':{'content':json.dumps(result)}}]})
        else:
            self.reply({'message':{'content':json.dumps(result)}})
    def reply(self, value, status=200):
        body=json.dumps(value).encode()
        self.send_response(status);self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
    def log_message(self,*_):pass


with tempfile.TemporaryDirectory(prefix='coach-ui-check-') as directory:
    model=ThreadingHTTPServer(('127.0.0.1',0),FakeModel)
    threading.Thread(target=model.serve_forever,daemon=True).start()
    manager=Connections(directory)
    base=f'http://127.0.0.1:{model.server_port}'
    manager.save({'provider':'ollama','base_url':base,'model':'fixture:4b'})
    server=make_server(Engines(connections=manager,voices=Voices(Path(directory)/"default.onnx",directory)),0,Chats(directory))
    def stop():
        sys.stdin.buffer.read();server.shutdown()
    threading.Thread(target=stop,daemon=True).start()
    print(json.dumps({'origin':f'http://127.0.0.1:{server.server_port}','base':base}),flush=True)
    try:server.serve_forever()
    finally:
        server.server_close();model.shutdown();model.server_close()
