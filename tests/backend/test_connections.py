import json
import os
from pathlib import Path
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest.mock import patch
from urllib.request import Request, urlopen
from urllib.error import HTTPError

from connections import Connections, Client, validate, protect
from coach import Engines, make_server, handle, TURNS


class ConnectionTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.manager = Connections(self.tmp.name)
        self.requests = []
        self.status = 200
        self.raw = None
        self.redirect = False
        outer = self
        class Service(BaseHTTPRequestHandler):
            def do_GET(self):
                if self.path.endswith('/models'):
                    outer.requests.append((self.path, None, self.headers.get('Authorization')))
                    self.respond({'data':[{'id':'demo/chat'},{'id':'demo/chat'},{'id':None}]})
                    return
                self.respond({'models':[{'name':'local:4b'},{'name':'remote:cloud'}]})
            def do_POST(self):
                data = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
                outer.requests.append((self.path, data, self.headers.get('Authorization')))
                reply = {'feedback':[], 'retry':'Say it again.'} if 'learner_samples' in json.dumps(data) else {'reply':'Hello! How are you?'}
                if self.path.endswith('/chat/completions'):
                    self.respond({'choices':[{'message':{'content':json.dumps(reply)}}]})
                else:
                    self.respond({'message':{'content':json.dumps(reply)}})
            def respond(self, value):
                self.send_response(outer.status)
                self.send_header('Content-Type','application/json')
                if outer.redirect:
                    self.send_header('Location',outer.url+'/redirect-target')
                self.end_headers()
                self.wfile.write(outer.raw if outer.raw is not None else json.dumps(value).encode())
            def log_message(self, *_):
                pass
        self.service = ThreadingHTTPServer(('127.0.0.1',0), Service)
        self.thread = threading.Thread(target=self.service.serve_forever,daemon=True)
        self.thread.start()
        self.addCleanup(self.service.server_close)
        self.addCleanup(self.thread.join)
        self.addCleanup(self.service.shutdown)
        self.url = f'http://127.0.0.1:{self.service.server_port}'

    def config(self, provider='ollama', **extra):
        return dict(provider=provider,base_url=self.url+('/v1' if provider=='cloud' else ''),model='local:4b',**extra)

    def test_ollama_models_and_live_probe(self):
        self.assertEqual(self.manager.handle('/api/connection/models', self.config())['models'],['local:4b'])
        self.assertTrue(self.manager.handle('/api/connection/test',self.config())['ok'])
        self.assertEqual(self.requests[0][0],'/api/chat')
        self.assertIsInstance(self.requests[0][1]['format'],dict)

    def test_startup_health_checks_saved_profile_and_sends_no_chat_context(self):
        self.manager.save(self.config('cloud',api_key='saved-dummy-key'))
        result=self.manager.handle('/api/connection/health',{'provider':'ollama','base_url':'http://invalid','history':['private-chat']})
        self.assertTrue(result['ok']);self.assertEqual(result['provider'],'cloud')
        route,body,key=self.requests[-1]
        self.assertEqual(route,'/v1/chat/completions');self.assertEqual(key,'Bearer saved-dummy-key')
        self.assertEqual(body['max_tokens'],64);self.assertEqual(len(body['messages']),2)
        self.assertNotIn('private-chat',json.dumps(body));self.assertNotIn('saved-dummy-key',json.dumps(result))

    def test_health_failure_is_reported_without_saving_or_echoing_remote_body(self):
        self.manager.save(self.config('cloud',api_key='saved-dummy-key'))
        before=self.manager.path.read_bytes();self.status=401;self.raw=b'private-provider-response'
        with self.assertRaisesRegex(RuntimeError,'API Key') as error:self.manager.handle('/api/connection/health',{})
        self.assertNotIn('private-provider-response',str(error.exception));self.assertEqual(self.manager.path.read_bytes(),before)

    def test_cloud_modes_and_bearer(self):
        for mode in ['json_object','json_schema']:
            self.assertTrue(self.manager.handle('/api/connection/test',self.config('cloud',api_key='dummy-secret',response_mode=mode))['ok'])
            route,body,key=self.requests[-1]
            self.assertEqual(route,'/v1/chat/completions')
            self.assertEqual(key,'Bearer dummy-secret')
            self.assertEqual(body['response_format']['type'],mode)
            self.assertNotIn('think',body)
            self.assertNotIn('format',body)

    def test_cloud_models_work_before_model_is_selected_and_keep_key_bound_to_url(self):
        draft = {**self.config('cloud'), 'model':'', 'api_key':'discovery-key'}
        self.assertEqual(self.manager.handle('/api/connection/models', draft), {'models':['demo/chat']})
        self.assertEqual(self.requests[-1], ('/v1/models', None, 'Bearer discovery-key'))
        self.assertFalse(self.manager.path.exists())
        self.manager.save(self.config('cloud', api_key='saved-dummy-key'))
        draft.pop('api_key')
        self.manager.handle('/api/connection/models', draft)
        self.assertEqual(self.requests[-1], ('/v1/models', None, 'Bearer saved-dummy-key'))
        self.manager.handle('/api/connection/models', {**draft, 'base_url':self.url+'/other'})
        self.assertEqual(self.requests[-1], ('/other/models', None, None))

    def test_switch_snapshot_preserves_old_request(self):
        self.manager.save(self.config())
        engine=Engines(connections=self.manager)
        old=engine.for_request()
        self.manager.save(self.config('cloud'))
        old.chat_messages([{'role':'system','content':'Test'},{'role':'user','content':'Hi'}],TURNS)
        self.assertEqual(self.requests[-1][0],'/api/chat')
        history=[{'role':'learner','text':'I am fine.'},{'role':'coach','text':'What did you do?'}]
        handle(engine,'/api/turn',dict(history=history,text='I walked.',scenario='A park',voice=False))
        self.assertEqual(self.requests[-1][0],'/v1/chat/completions')
        self.assertEqual(self.requests[-1][1]['messages'][-1]['content'],'I walked.')
        self.assertEqual(len(history),2)
        handle(engine,'/api/review',dict(history=history,scenario='A park'))
        self.assertEqual(self.requests[-1][0],'/v1/chat/completions')

    def test_restart_restores_connection(self):
        self.manager.save(self.config('cloud'))
        restored=Connections(self.tmp.name)
        self.assertEqual(restored.public()['provider'],'cloud')
        self.assertEqual(restored.snapshot().config['base_url'],self.url+'/v1')

    @unittest.skipUnless(os.name=='nt','Windows DPAPI integration')
    def test_dpapi_persistence_no_plaintext_or_key_echo(self):
        state=self.manager.save(self.config('cloud',api_key='test-key-only-not-real'))
        disk=self.manager.path.read_text()
        self.assertNotIn('test-key-only-not-real',disk)
        self.assertNotIn('key_protected',json.dumps(state))
        self.assertTrue(state['profiles']['cloud']['has_key'])
        restored=Connections(self.tmp.name)
        self.assertEqual(restored.snapshot().key,'test-key-only-not-real')
        self.assertEqual(restored.candidate(self.config('cloud',model_unused='ignored')).key,'test-key-only-not-real')
        changed=self.config('cloud');changed['base_url']=self.url+'/other'
        self.assertEqual(restored.candidate(changed).key,'')
        restored.save(self.config('cloud',clear_key=True))
        self.assertFalse(restored.public()['profiles']['cloud']['has_key'])

    def test_bad_save_does_not_replace_current(self):
        self.manager.save(self.config())
        original=self.manager.public()
        with patch('connections.os.replace',side_effect=OSError('blocked')):
            with self.assertRaisesRegex(RuntimeError,'无法保存'):
                self.manager.save(self.config('cloud'))
        self.assertEqual(self.manager.public(),original)
        self.assertEqual(Connections(self.tmp.name).public(),original)

    def test_error_messages_do_not_echo_remote_body(self):
        self.raw=b'private-provider-error-with-secret'
        for status,label in [(401,'Key'),(404,'不存在'),(429,'额度'),(400,'JSON')]:
            self.status=status
            with self.assertRaisesRegex(RuntimeError,label) as error:
                self.manager.handle('/api/connection/test',self.config('cloud'))
            self.assertNotIn('private-provider',str(error.exception))

    def test_invalid_json_response(self):
        self.raw=b'not json'
        with self.assertRaisesRegex(RuntimeError,'JSON'):
            self.manager.handle('/api/connection/test',self.config())

    def test_redirect_does_not_forward_key(self):
        self.redirect=True
        self.status=302
        with self.assertRaisesRegex(RuntimeError,'302'):
            self.manager.handle('/api/connection/test',self.config('cloud',api_key='dummy-secret'))
        self.assertEqual(len(self.requests),1)

    def test_corrupt_config_uses_defaults_and_reports_warning(self):
        self.manager.path.parent.mkdir(parents=True,exist_ok=True)
        self.manager.path.write_text('{"profiles": []}',encoding='utf-8')
        restored=Connections(self.tmp.name)
        self.assertEqual(restored.public()['provider'],'ollama')
        self.assertTrue(restored.public()['warning'])

    def test_invalid_urls_models_and_key(self):
        for change in [dict(base_url='https://name:secret@example.com/v1'),dict(base_url='http://example.com/v1'),dict(base_url='https://example.com/v1?key=secret'),dict(base_url='https://example.com:wrong'),dict(model='')]:
            data=self.config('cloud');data.update(change)
            with self.assertRaises(ValueError):validate(data)
        with self.assertRaises(ValueError):validate(self.config(model_unused='x')|{'model':'qwen:cloud'})
        with self.assertRaises(ValueError):self.manager.candidate(self.config('cloud',api_key='bad\nkey'))

    def test_http_routes_and_origin_protection(self):
        server=make_server(Engines(connections=self.manager),0)
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        try:
            url=f'http://127.0.0.1:{server.server_port}'
            def post(path,data,origin=url):
                return urlopen(Request(url+path,json.dumps(data).encode(),{'Content-Type':'application/json','Origin':origin}))
            with post('/api/connection/save',self.config('cloud')) as response:
                self.assertEqual(json.load(response)['provider'],'cloud')
            with self.assertRaises(HTTPError) as error:
                post('/api/connection/get',{},'https://other.example')
            self.assertEqual(error.exception.code,403)
        finally:
            server.shutdown();thread.join();server.server_close()


if __name__=='__main__':unittest.main()
