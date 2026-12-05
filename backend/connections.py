"""Model transports and per-user connection settings. Never return secrets to the UI."""
import base64
import copy
import ctypes
import json
import os
from pathlib import Path
import socket
import tempfile
import threading
import urllib.error
import urllib.parse
import urllib.request


def protect(data, decrypt=False):
    if os.name != 'nt':
        raise RuntimeError('此平台暂不支持安全保存 API Key。')
    from ctypes import wintypes
    class Blob(ctypes.Structure):
        _fields_ = [('size', wintypes.DWORD), ('data', ctypes.POINTER(ctypes.c_ubyte))]
    buffer = ctypes.create_string_buffer(data)
    source = Blob(len(data), ctypes.cast(buffer, ctypes.POINTER(ctypes.c_ubyte)))
    target = Blob()
    crypt = ctypes.WinDLL('crypt32', use_last_error=True)
    kernel = ctypes.WinDLL('kernel32', use_last_error=True)
    fn = crypt.CryptUnprotectData if decrypt else crypt.CryptProtectData
    fn.argtypes = [ctypes.POINTER(Blob), ctypes.c_void_p, ctypes.c_void_p,
                   ctypes.c_void_p, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(Blob)]
    fn.restype = wintypes.BOOL
    kernel.LocalFree.argtypes = [ctypes.c_void_p]
    kernel.LocalFree.restype = ctypes.c_void_p
    if not fn(ctypes.byref(source), None, None, None, None, 1, ctypes.byref(target)):
        raise RuntimeError('Windows 无法保护或读取 API Key，请重新输入密钥。')
    try:
        return ctypes.string_at(target.data, target.size)
    finally:
        kernel.LocalFree(target.data)


def validate(data, *, require_model=True):
    if not isinstance(data, dict):
        raise ValueError('连接配置应为对象。')
    provider = data.get('provider')
    if provider not in {'ollama', 'cloud'}:
        raise ValueError('请选择 Ollama 或云端 API。')
    url = data.get('base_url', '')
    model = data.get('model', '')
    if not isinstance(url, str) or not isinstance(model, str):
        raise ValueError('地址和模型名称应为文本。')
    url, model = url.strip().rstrip('/'), model.strip()
    parsed = urllib.parse.urlsplit(url)
    if (parsed.scheme not in {'http', 'https'} or not parsed.hostname or parsed.username
            or parsed.password or parsed.query or parsed.fragment or len(url)>2048
            or any(c.isspace() or ord(c)<32 for c in url)):
        raise ValueError('请输入完整服务地址，不要在地址中包含密钥、查询参数或账号。')
    try:
        parsed.port
    except ValueError:
        raise ValueError('服务端口无效。') from None
    if provider == 'cloud' and parsed.scheme != 'https' and parsed.hostname not in {'127.0.0.1', 'localhost', '::1'}:
        raise ValueError('云端 API 必须使用 HTTPS；本机调试地址除外。')
    if require_model and (not model or len(model)>128 or any(ord(c)<32 for c in model)):
        raise ValueError('请填写有效模型名称（最多 128 字符）。')
    if require_model and provider == 'ollama' and re_cloud(model):
        raise ValueError('Ollama 选项只支持本地模型，请选择不带 cloud 的模型。')
    mode = data.get('response_mode', 'json_object')
    if mode not in {'json_object', 'json_schema'}:
        raise ValueError('请选择有效的输出格式。')
    return dict(provider=provider, base_url=url, model=model, response_mode=mode)


def re_cloud(model):
    import re
    return bool(re.search(r'[-:]cloud$', model, re.I))


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def request_json(url, payload=None, key='', timeout=120):
    headers = {'Content-Type': 'application/json'}
    if key:
        headers['Authorization'] = 'Bearer ' + key
    req = urllib.request.Request(url, None if payload is None else json.dumps(payload).encode(), headers)
    try:
        # Do not forward credentials to redirect targets or inherit system proxy settings.
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
        with opener.open(req, timeout=timeout) as response:
            raw = response.read(2_000_001)
        if len(raw)>2_000_000:
            raise RuntimeError('模型响应过大。')
        return json.loads(raw)
    except urllib.error.HTTPError as exc:
        messages = {401:'API Key 无效或已过期。',403:'服务拒绝访问，请检查密钥权限。',
                    404:'接口或模型不存在，请检查服务地址与模型名称。',429:'请求过于频繁或额度不足，请稍后重试。',
                    400:'服务不接受请求，请检查模型及 JSON 输出格式兼容性。',
                    422:'服务不接受请求，请检查模型及 JSON 输出格式兼容性。'}
        code = exc.code
        exc.close()
        raise RuntimeError(messages.get(code, '模型服务请求失败（HTTP '+str(code)+'）。')) from None
    except (TimeoutError, socket.timeout):
        raise RuntimeError('模型请求超时，请稍后重试或更换模型。') from None
    except (urllib.error.URLError, OSError, ValueError):
        raise RuntimeError('连接失败或服务返回非 JSON 数据，请检查地址、网络和服务状态。') from None


class Client:
    def __init__(self, config, key=''):
        self.config, self.key = dict(config), key

    def chat(self, messages, fmt, temperature=.3, *, timeout=120, max_tokens=None):
        c = self.config
        if c['provider']=='ollama':
            result = request_json(c['base_url']+'/api/chat', {
                'model':c['model'], 'messages':messages, 'stream':False, 'think':False,
                'format':fmt, 'options':{'temperature':temperature, 'num_predict':max_tokens or 450}},timeout=timeout)
            if not isinstance(result, dict) or not isinstance(result.get('message'), dict):
                raise RuntimeError('Ollama 未返回有效回复。')
            content = result['message'].get('content')
        else:
            messages = copy.deepcopy(messages)
            messages[0]['content'] += '\nReturn only a JSON object matching this schema: '+json.dumps(fmt)
            response_format = {'type':'json_object'} if c['response_mode']=='json_object' else {
                'type':'json_schema', 'json_schema':{'name':'coach_response', 'strict':True, 'schema':fmt}}
            payload = {
                'model':c['model'], 'messages':messages, 'stream':False,
                'temperature':temperature, 'response_format':response_format}
            if max_tokens is not None:payload['max_tokens']=max_tokens
            result = request_json(c['base_url']+'/chat/completions',payload,self.key,timeout=timeout)
            try:
                content = result['choices'][0]['message']['content']
            except (KeyError, IndexError, TypeError):
                raise RuntimeError('模型未返回有效回复，请检查接口兼容性。') from None
        try:
            obj = json.loads(content)
            if not isinstance(obj, dict):
                raise ValueError()
            return obj
        except (ValueError, TypeError):
            raise RuntimeError('模型未返回有效 JSON，请尝试另一种输出格式或模型。') from None


class Connections:
    def __init__(self, directory, model='qwen3:8b'):
        self.path = Path(directory)/'model-connections.json'
        self.lock = threading.RLock()
        self.state = {'provider':'ollama', 'profiles':{
            'ollama':dict(base_url='http://127.0.0.1:11434', model=model, response_mode='json_object'),
            'cloud':dict(base_url='', model='', response_mode='json_object')}}
        self.warning = ''
        if self.path.exists():
            try:
                state = json.loads(self.path.read_text(encoding='utf-8'))
                if not isinstance(state, dict) or not isinstance(state.get('profiles'), dict):
                    raise ValueError()
                if set(state['profiles']) != {'ollama','cloud'}:
                    raise ValueError()
                clean = {'provider':state['provider'], 'profiles':{}}
                for provider, profile in state['profiles'].items():
                    if not isinstance(profile, dict):
                        raise ValueError()
                    if profile.get('base_url'):
                        config = validate(dict(profile, provider=provider))
                        config.pop('provider')
                    else:
                        config = dict(base_url='', model='', response_mode='json_object')
                    encrypted = profile.get('key_protected', '')
                    if not isinstance(encrypted, str):
                        raise ValueError()
                    if encrypted:
                        config['key_protected'] = encrypted
                    clean['profiles'][provider] = config
                if state['provider'] not in {'ollama','cloud'}:
                    raise ValueError()
                self.state = clean
            except (ValueError, KeyError, TypeError, OSError):
                self.warning = '保存的连接配置无法读取，已使用默认连接；请检查后重新保存。'

    def public(self):
        with self.lock:
            state = copy.deepcopy(self.state)
        for profile in state['profiles'].values():
            profile['has_key'] = bool(profile.pop('key_protected', ''))
        state['warning'] = self.warning
        return state

    def candidate(self, data, *, require_model=True):
        c = validate(data, require_model=require_model)
        key = data.get('api_key', '')
        if not isinstance(key, str) or len(key)>8192 or any(ord(ch)<32 for ch in key):
            raise ValueError('API Key 格式无效。')
        key = key.strip()
        if c['provider']=='cloud':
            with self.lock:
                saved = copy.deepcopy(self.state['profiles']['cloud'])
            if not key and not data.get('clear_key') and saved.get('key_protected') and c['base_url']==saved['base_url']:
                key = protect(base64.b64decode(saved['key_protected']), True).decode()
        else:
            key = ''
        return Client(c, key)

    def save(self, data):
        client = self.candidate(data)
        profile = {k:v for k,v in client.config.items() if k!='provider'}
        if client.key:
            profile['key_protected'] = base64.b64encode(protect(client.key.encode())).decode()
        with self.lock:
            state = copy.deepcopy(self.state)
            state['provider'] = client.config['provider']
            state['profiles'][state['provider']] = profile
            self.path.parent.mkdir(parents=True, exist_ok=True)
            name = None
            try:
                with tempfile.NamedTemporaryFile('w', encoding='utf-8', dir=self.path.parent, delete=False) as f:
                    name = f.name
                    json.dump(state, f, ensure_ascii=False)
                    f.flush()
                    os.fsync(f.fileno())
                os.replace(name, self.path)
            except OSError:
                raise RuntimeError('无法保存连接配置，请检查用户目录权限。') from None
            finally:
                if name and os.path.exists(name):
                    os.unlink(name)
            self.state = state
            self.warning = ''
        return self.public()

    def snapshot(self):
        with self.lock:
            provider = self.state['provider']
            return self.candidate(dict(self.state['profiles'][provider], provider=provider))

    def handle(self, path, data):
        if path=='/api/connection/get':
            return self.public()
        if path=='/api/connection/save':
            return self.save(data)
        if path=='/api/connection/health':
            client=self.snapshot()
            reply=client.chat([{'role':'system','content':'Connection test. Return JSON with reply set to Hello.'},
                               {'role':'user','content':'Say hello.'}],
                              {'type':'object','properties':{'reply':{'type':'string'}},'required':['reply'],'additionalProperties':False},timeout=20,max_tokens=64)
            if not isinstance(reply.get('reply'),str) or not reply['reply'].strip():
                raise RuntimeError('连接已建立，但模型回复格式不兼容。')
            return dict(ok=True,provider=client.config['provider'],model=client.config['model'],message='已连接，模型可正常回复。')
        if path=='/api/connection/models':
            client = self.candidate(data, require_model=False)
            base = client.config['base_url']
            cloud = client.config['provider']=='cloud'
            route = '/models' if cloud else '/api/tags'
            if base == 'https://api.siliconflow.cn/v1' and cloud:
                route += '?sub_type=chat'
            result = request_json(base+route, key=client.key, timeout=15)
            entries = result.get('data' if cloud else 'models') if isinstance(result, dict) else None
            if not isinstance(entries, list):
                raise RuntimeError('服务未返回有效的模型列表，可以手动填写模型 ID。')
            models = set()
            field = 'id' if cloud else 'name'
            for entry in entries:
                name = entry.get(field) if isinstance(entry, dict) else None
                if (isinstance(name, str) and 0 < len(name) <= 128 and name == name.strip()
                        and not any(ord(c)<32 for c in name) and (cloud or not re_cloud(name))):
                    models.add(name)
            return {'models':sorted(models)}
        if path=='/api/connection/test':
            client = self.candidate(data)
            reply = client.chat([{'role':'system','content':'Connection test. Return a JSON object with reply set to Hello.'},
                                 {'role':'user','content':'Say hello.'}],
                                {'type':'object','properties':{'reply':{'type':'string'}},'required':['reply'],'additionalProperties':False})
            if not isinstance(reply.get('reply'), str) or not reply['reply'].strip():
                raise RuntimeError('连接已建立，但模型回复格式不兼容。')
            return {'ok':True, 'message':'连接成功，模型可返回 JSON 回复。'}
        raise ValueError('未知连接操作。')
