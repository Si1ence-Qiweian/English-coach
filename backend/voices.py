"""Installed Piper voice selection, preview and atomic hot switching."""
import base64
from io import BytesIO
import json
import os
from pathlib import Path
import tempfile
import threading
import wave

PREVIEW='Hello. I am your English practice partner. What would you like to talk about today?'


class Voices:
    def __init__(self, default, directory, loader=None):
        self.default=Path(default).resolve()
        self.directory=Path(directory)
        self.settings=self.directory/'voice-selection.json'
        self.downloads=self.directory/'voices'
        self.lock=threading.RLock()
        self.loader=loader or self.load
        self.model=None
        self.selected='default'
        self.revision=0
        self.warning=''
        self.market_manager=None
        try:
            selected=json.loads(self.settings.read_text(encoding='utf-8'))['id']
            if selected in self.catalog():self.selected=selected
            else:self.warning='已保存音色不存在，已回退默认音色。'
        except FileNotFoundError:pass
        except (ValueError,KeyError,TypeError,OSError):self.warning='音色设置无法读取，已回退默认音色。'

    def catalog(self):
        result={}
        roots=[('bundled',self.default.parent),('downloaded',self.downloads)]
        if self.default.is_file() and Path(str(self.default)+'.json').is_file():
            result['default']=self.default
        for namespace,root in roots:
            if not root.is_dir():continue
            for model in sorted(root.rglob('*.onnx')):
                resolved=model.resolve()
                if not resolved.is_relative_to(root.resolve()) or resolved==self.default:continue
                if Path(str(model)+'.json').is_file():
                    key=namespace+':'+model.relative_to(root).as_posix()
                    result[key]=resolved
        return result

    @staticmethod
    def load(path):
        try:
            from piper_tts import PiperVoice
        except ImportError:
            from piper import PiperVoice
        options={}
        if os.environ.get('COACH_ESPEAK_DATA'):options['espeak_data_dir']=os.environ['COACH_ESPEAK_DATA']
        return PiperVoice.load(str(path),**options)

    def resolve(self, ident):
        if not isinstance(ident,str) or ident not in self.catalog():
            raise ValueError('音色不存在或文件不完整，请刷新已安装音色。')
        return self.catalog()[ident]

    @staticmethod
    def render(model, text):
        out=BytesIO()
        with wave.open(out,'wb') as wav:model.synthesize_wav(text,wav)
        audio=out.getvalue()
        if len(audio)<=44 or not audio.startswith(b'RIFF'):
            raise RuntimeError('音色未能生成有效语音。')
        return base64.b64encode(audio).decode('ascii')

    def state(self):
        with self.lock:
            catalog=self.catalog()
            items=[]
            for ident,path in catalog.items():
                name=path.stem
                source='内置 / 环境' if not ident.startswith('downloaded:') else '用户音色'
                if ident.startswith('downloaded:market/'):
                    try:
                        metadata=json.loads(path.with_name('market.json').read_text(encoding='utf-8'))
                        if not isinstance(metadata,dict):raise ValueError('invalid metadata')
                        name=str(metadata.get('name',name))[:250];source='PiperHub · '+str(metadata.get('author',''))[:100]
                    except (OSError,ValueError,TypeError):pass
                items.append(dict(id=ident,name=name,default=ident=='default',source=source))
            return dict(selected=self.selected,revision=self.revision,voices=items,warning=self.warning)

    def active(self):
        if self.model is None:
            try:self.model=self.loader(self.resolve(self.selected))
            except Exception:
                if self.selected=='default':raise RuntimeError('默认音色加载失败，请检查内置语音环境。') from None
                fallback=self.loader(self.resolve('default'))
                self.selected='default';self.model=fallback;self.revision+=1
                self.warning='保存的音色加载失败，本次已回退默认音色。'
        return self.model

    def speak(self,text):
        with self.lock:
            return self.render(self.active(),text),self.revision

    def handle(self, action, data):
        if action.startswith('market-'):
            with self.lock:
                if self.market_manager is None:
                    from market import Market
                    self.market_manager=Market(self)
            return self.market_manager.handle(action.removeprefix('market-'),data)
        if action=='list':return self.state()
        with self.lock:
            ident=data.get('id');path=self.resolve(ident)
            try:
                candidate=self.model if ident==self.selected and self.model is not None else self.loader(path)
                sample=self.render(candidate,PREVIEW)
            except Exception:
                raise RuntimeError('此音色无法加载或合成，当前音色保持不变。请检查模型与配置是否匹配。') from None
            if action=='preview':return dict(audio=sample,id=ident)
            if action!='select':raise ValueError('未知音色操作。')
            self.settings.parent.mkdir(parents=True,exist_ok=True)
            filename=None
            try:
                with tempfile.NamedTemporaryFile('w',encoding='utf-8',dir=self.settings.parent,delete=False) as file:
                    filename=file.name;json.dump({'id':ident},file);file.flush();os.fsync(file.fileno())
                os.replace(filename,self.settings)
            except OSError:
                raise RuntimeError('无法保存音色设置，当前音色保持不变。') from None
            finally:
                if filename and os.path.exists(filename):os.unlink(filename)
            self.model=candidate;self.selected=ident;self.revision+=1;self.warning=''
            return self.state()
