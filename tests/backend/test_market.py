import hashlib
from io import BytesIO
import json
from pathlib import Path
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
from market import Market, normalize, public_url, PublicRedirect
from voices import Voices
from tests.backend.test_voices import FakeVoice

ENTRY=dict(slug='test-english',name='Test English',repo='author/voice',onnx='voice.onnx',json='voice.onnx.json',
           lang='en',quality='medium',author='Author',license='CC-BY-4.0',usable=True,piperPlus=False,phonemeType='espeak',voices=1)
CONFIG=json.dumps(dict(phoneme_type='espeak',phoneme_id_map={'a':[1]},audio={'sample_rate':22050})).encode()


class Response(BytesIO):
    def __init__(self,data):
        super().__init__(data);self.headers={'Content-Length':str(len(data))}


class MarketTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name);default=self.root/'engine/default.onnx';default.parent.mkdir()
        default.write_bytes(b'model');Path(str(default)+'.json').write_text('{}')
        self.voices=Voices(default,self.root/'data',loader=lambda _:FakeVoice(1))
        self.market=Market(self.voices);self.market.entries=normalize([ENTRY]);self.market.fetched=time.time()

    def wait(self):
        for _ in range(300):
            job=self.market.status()['jobs'][0]
            if job['state'] not in {'downloading','validating'}:return job
            time.sleep(.01)
        self.fail('download did not finish')

    def network(self,url):return Response(CONFIG if url.endswith('.json') else b'onnx-model')

    def test_pair_published_atomically_with_source_and_hashes_without_switching(self):
        before=self.voices.speak('Hello')
        with patch('market.open_public',side_effect=self.network):
            self.market.start(ENTRY['slug']);job=self.wait()
        self.assertEqual(job['state'],'done')
        ident=self.market.installed_id(ENTRY['slug']);self.assertIn(ident,self.voices.catalog())
        metadata=json.loads((self.market.installed_path(ENTRY['slug'])/'market.json').read_text())
        self.assertEqual(metadata['model_sha256'],hashlib.sha256(b'onnx-model').hexdigest())
        self.assertEqual(metadata['license'],'CC-BY-4.0');self.assertEqual(metadata['repo'],'author/voice')
        self.assertEqual(self.voices.speak('Hello'),before);self.assertEqual(self.voices.selected,'default')
        self.voices.handle('select',{'id':ident});self.assertEqual(self.voices.selected,ident)

    def test_invalid_model_or_config_does_not_publish_or_replace_current_voice(self):
        self.voices.loader=lambda _:(_ for _ in ()).throw(ValueError('broken'))
        with patch('market.open_public',side_effect=self.network):
            self.market.start(ENTRY['slug']);job=self.wait()
        self.assertEqual(job['state'],'error');self.assertFalse(self.market.installed_path(ENTRY['slug']).exists())
        self.assertEqual(self.voices.selected,'default');self.assertEqual(len(self.voices.catalog()),1)
        self.assertFalse(list(self.market.directory.glob('download-*')))

    def test_cancel_during_download_cleans_partial_files_and_rejects_parallel_job(self):
        entered=threading.Event();release=threading.Event()
        def network(url):
            if url.endswith('.onnx'):entered.set();release.wait(3)
            return self.network(url)
        with patch('market.open_public',side_effect=network):
            self.market.start(ENTRY['slug']);self.assertTrue(entered.wait(1))
            with self.assertRaisesRegex(ValueError,'已有音色'):self.market.start(ENTRY['slug'])
            self.market.handle('cancel',{'id':ENTRY['slug']});release.set();self.assertEqual(self.wait()['state'],'cancelled')
        self.assertEqual(len(self.voices.catalog()),1);self.assertFalse(self.market.installed_path(ENTRY['slug']).exists())

    def test_delete_requires_confirmation_and_cannot_delete_active_voice(self):
        with patch('market.open_public',side_effect=self.network):self.market.start(ENTRY['slug']);self.wait()
        ident=self.market.installed_id(ENTRY['slug']);self.voices.handle('select',{'id':ident})
        with self.assertRaises(ValueError):self.market.handle('delete',{'id':ENTRY['slug']})
        with self.assertRaisesRegex(ValueError,'先切换'):self.market.handle('delete',{'id':ENTRY['slug'],'confirmed':True})
        self.voices.handle('select',{'id':'default'})
        self.market.handle('delete',{'id':ENTRY['slug'],'confirmed':True});self.assertNotIn(ident,self.voices.catalog())

    def test_catalog_cache_survives_network_failure_and_restart(self):
        with patch('market.read_public',return_value=json.dumps([ENTRY]).encode()):self.market.catalog(refresh=True)
        other=Market(self.voices)
        with patch('market.read_public',side_effect=OSError('offline')):
            state=other.catalog(refresh=True)
        self.assertEqual(state['items'][0]['id'],ENTRY['slug']);self.assertTrue(state['warning'])

    def test_unknown_path_and_unsupported_models_cannot_download(self):
        self.market.entries.update(normalize([{**ENTRY,'slug':'plus','piperPlus':True},{**ENTRY,'slug':'special','phonemeType':'pinyin'}]))
        for slug in ['../escape','https://evil.test/voice','plus','special','missing']:
            with self.assertRaises(ValueError):self.market.start(slug)
        with self.assertRaises(ValueError):normalize([{**ENTRY,'onnx':'../../secret.onnx'}])
        with self.assertRaises(ValueError):normalize([{**ENTRY,'repo':'author/..'}])

    def test_network_allowlist_and_redirects(self):
        self.assertTrue(public_url('https://huggingface.co/author/model'))
        self.assertTrue(public_url('https://cas-bridge.xethub.hf.co/file'))
        for url in ['http://huggingface.co/file','https://huggingface.co.evil.test/file','https://user:secret@huggingface.co/file','https://127.0.0.1/a','https://huggingface.co:8080/a']:
            self.assertFalse(public_url(url))
        with self.assertRaises(ValueError):PublicRedirect().redirect_request(None,None,302,'',{},'http://127.0.0.1/private')

    def test_preview_uses_sample_not_chat_and_does_not_select_voice(self):
        with patch('market.read_public',return_value=b'RIFF'+b'\0'*100) as read:
            result=self.market.preview(ENTRY['slug'])
        self.assertTrue(result['audio']);self.assertIn('/datasets/fox3000foxy/piper-samples/',read.call_args.args[0])
        self.assertEqual(self.voices.selected,'default')


if __name__=='__main__':unittest.main()
