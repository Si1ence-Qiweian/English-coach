from io import BytesIO
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch
import wave
from voices import Voices


class FakeVoice:
    def __init__(self, value):self.value=value
    def synthesize_wav(self,text,out):
        out.setnchannels(1);out.setsampwidth(2);out.setframerate(22050);out.writeframes(bytes([self.value,0])*400)


class VoiceTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name)
        self.default=self.root/'engine/voices/default.onnx'
        self.other=self.root/'data/voices/other.onnx'
        for path in [self.default,self.other]:
            path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(b'model');Path(str(path)+'.json').write_text('{}')
        self.loads=[]
        def loader(path):self.loads.append(path);return FakeVoice(1 if path==self.default else 2)
        self.manager=Voices(self.default,self.root/'data',loader=loader)
        self.other_id='downloaded:other.onnx'

    def test_switch_synthesis_and_restart_restore(self):
        first,revision=self.manager.speak('Hi')
        state=self.manager.handle('select',{'id':self.other_id})
        second,next_revision=self.manager.speak('Hi')
        self.assertNotEqual(first,second);self.assertGreater(next_revision,revision)
        self.assertEqual(state['selected'],self.other_id)
        restored=Voices(self.default,self.root/'data',loader=self.manager.loader)
        self.assertEqual(restored.state()['selected'],self.other_id)
        self.assertEqual(restored.speak('Hi')[0],second)

    def test_preview_does_not_change_selection_or_persist(self):
        result=self.manager.handle('preview',{'id':self.other_id})
        self.assertTrue(result['audio']);self.assertEqual(self.manager.selected,'default')
        self.assertFalse(self.manager.settings.exists())

    def test_bad_voice_retains_previous_model(self):
        before=self.manager.speak('Hi')
        self.manager.loader=lambda _:(_ for _ in ()).throw(ValueError('bad model'))
        with self.assertRaisesRegex(RuntimeError,'保持不变'):
            self.manager.handle('select',{'id':self.other_id})
        self.assertEqual(self.manager.speak('Hi'),before)

    def test_save_failure_does_not_commit(self):
        before=self.manager.speak('Hi')
        with patch('voices.os.replace',side_effect=OSError('blocked')):
            with self.assertRaisesRegex(RuntimeError,'保持不变'):
                self.manager.handle('select',{'id':self.other_id})
        self.assertEqual(self.manager.speak('Hi'),before)

    def test_speech_settings_survive_voice_switch_and_reload(self):
        speech={'speed_percent':85,'pause_ms':240}
        self.assertEqual(self.manager.handle('speech',speech)['speech'],speech)
        with patch.object(Voices,'write_adjusted',side_effect=lambda model,text,out,settings:model.synthesize_wav(text,out)) as adjusted:
            self.manager.handle('select',{'id':self.other_id})
            restored=Voices(self.default,self.root/'data',loader=self.manager.loader)
            self.assertEqual(restored.selected,self.other_id)
            self.assertEqual(restored.state()['speech'],speech)
            restored.speak('Hello.')
            self.assertEqual(adjusted.call_count,2)
        with self.assertRaises(ValueError):
            self.manager.handle('speech',{'speed_percent':True,'pause_ms':5000})
        self.assertEqual(self.manager.state()['speech'],speech)

    def test_catalog_rejects_arbitrary_paths_and_missing_config(self):
        Path(str(self.other)+'.json').unlink()
        self.assertEqual(len(self.manager.state()['voices']),1)
        for ident in ['../escape','C:/secret.onnx',self.other_id,False]:
            with self.assertRaises(ValueError):self.manager.handle('select',{'id':ident})

    def test_deleted_saved_voice_falls_back_on_restart(self):
        self.manager.handle('select',{'id':self.other_id});self.other.unlink()
        restored=Voices(self.default,self.root/'data',loader=self.manager.loader)
        self.assertEqual(restored.selected,'default');self.assertTrue(restored.warning)

    def test_invalid_saved_voice_is_not_committed_as_default_model(self):
        self.manager.handle('select',{'id':self.other_id})
        def loader(path):
            if path==self.other:raise ValueError('invalid')
            return FakeVoice(1)
        restored=Voices(self.default,self.root/'data',loader=loader)
        with self.assertRaises(RuntimeError):restored.handle('select',{'id':self.other_id})
        restored.speak('Hello')
        self.assertEqual(restored.selected,'default');self.assertTrue(restored.warning)

    def test_switch_waits_for_synthesis_and_advances_revision(self):
        entered=threading.Event();release=threading.Event();switched=threading.Event()
        class Slow(FakeVoice):
            def synthesize_wav(self,text,out):entered.set();release.wait(3);super().synthesize_wav(text,out)
        self.manager.model=Slow(1);results=[]
        speaker=threading.Thread(target=lambda:results.append(self.manager.speak('Hi')));speaker.start();self.assertTrue(entered.wait(1))
        changer=threading.Thread(target=lambda:(self.manager.handle('select',{'id':self.other_id}),switched.set()));changer.start()
        self.assertFalse(switched.wait(.05));release.set();speaker.join();changer.join()
        self.assertEqual(results[0][1],0);self.assertEqual(self.manager.state()['revision'],1)


if __name__=='__main__':unittest.main()
