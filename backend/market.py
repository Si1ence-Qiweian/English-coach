"""PiperHub catalog adapter. Downloads stay local and never replace the active voice."""
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import tempfile
import threading
import time
from urllib.parse import quote, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

CATALOG = 'https://raw.githubusercontent.com/fox3000foxy/piper-bank/main/src/data/models.json'
MAX_MODEL = 512 * 1024 * 1024


def public_url(url):
    p = urlsplit(url)
    host = p.hostname or ''
    return (p.scheme == 'https' and not p.username and not p.password and p.port in (None, 443)
            and (host in {'raw.githubusercontent.com', 'huggingface.co'}
                 or host.endswith('.huggingface.co') or host.endswith('.hf.co')))


class PublicRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not public_url(newurl):
            raise ValueError('下载源重定向到不受支持的地址。')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def open_public(url):
    if not public_url(url):
        raise ValueError('不支持的下载源。')
    return build_opener(PublicRedirect()).open(Request(url, headers={'User-Agent': 'English-Coach/1.0'}), timeout=25)


def read_public(url, limit):
    with open_public(url) as response:
        data = response.read(limit + 1)
        if len(data) > limit:
            raise ValueError('远程文件超过大小限制。')
        return data


def normalize(raw):
    if not isinstance(raw, list):
        raise ValueError('音色目录格式不正确。')
    result = {}
    for item in raw[:10000]:
        if not isinstance(item, dict):
            continue
        slug, repo = item.get('slug', ''), item.get('repo', '')
        if not isinstance(slug, str) or not re.fullmatch(r'[a-z0-9][a-z0-9_-]{0,159}', slug):
            continue
        if (not isinstance(repo, str) or not re.fullmatch(r'[\w.-]+/[\w.-]+', repo, re.ASCII)
                or any(part in {'.', '..'} for part in repo.split('/'))):
            continue
        paths = [item.get('onnx', ''), item.get('json', '')]
        if any(not isinstance(p, str) or not p or len(p) > 1000 or '\\' in p or
               p.startswith('/') or any(part in {'.', '..'} for part in p.split('/')) or
               ':' in p or '?' in p or '#' in p for p in paths):
            continue
        if not paths[0].endswith('.onnx') or not paths[1].endswith('.json'):
            continue
        reason = ''
        if item.get('piperPlus'):
            reason = '需要 Piper Plus 引擎'
        elif item.get('usable') is not True:
            reason = '目录标记为不可用'
        elif item.get('phonemeType', 'espeak') not in {'espeak', 'text'}:
            reason = '当前内置引擎未包含此语言的发音组件'
        def text(key, default=''):
            value = item.get(key, default)
            return str(value or default)[:250]
        result[slug] = dict(id=slug, name=text('name', slug), author=text('author'), repo=repo,
                            onnx=paths[0], config=paths[1], language=text('lang'), quality=text('quality'),
                            license=text('license', '未标注，请查看原始模型说明'), reason=reason,
                            speakers=item.get('voices') if isinstance(item.get('voices'), int) else 1,
                            source='https://piperhub.org/model/' + slug + '/',
                            repository='https://huggingface.co/' + repo,
                            speaker=item['voiceIds'][0] if isinstance(item.get('voiceIds'), list) and item['voiceIds'] else 0)
    if not result:
        raise ValueError('目录没有有效的音色条目。')
    return result


class Market:
    def __init__(self, voices):
        self.voices = voices
        self.directory = voices.directory / 'market'
        self.cache = self.directory / 'catalog.json'
        self.entries = {}
        self.fetched = 0
        self.lock = threading.RLock()
        self.catalog_lock = threading.RLock()
        self.jobs = {}
        self.events = {}

    def installed_path(self, slug):
        target = self.voices.downloads / 'market' / slug
        if not target.resolve().is_relative_to(self.voices.downloads.resolve()):
            raise ValueError('音色路径不正确。')
        return target

    def installed_id(self, slug):
        return 'downloaded:market/' + slug + '/model.onnx'

    def catalog(self, refresh=False):
        with self.catalog_lock:
            warning = ''
            if not self.entries:
                try:
                    cached = json.loads(self.cache.read_text(encoding='utf-8'))
                    self.entries = normalize(cached['models'])
                    self.fetched = float(cached['fetched'])
                except (OSError, ValueError, KeyError, TypeError):
                    pass
            if refresh or not self.entries or time.time() - self.fetched > 3600:
                try:
                    raw = json.loads(read_public(CATALOG, 8 * 1024 * 1024))
                    entries = normalize(raw)
                    fetched = time.time()
                    self.directory.mkdir(parents=True, exist_ok=True)
                    with tempfile.NamedTemporaryFile('w', encoding='utf-8', dir=self.directory, delete=False) as file:
                        temporary = file.name
                        json.dump(dict(models=raw, fetched=fetched), file)
                    try:
                        os.replace(temporary, self.cache)
                    finally:
                        if os.path.exists(temporary): os.unlink(temporary)
                    self.entries, self.fetched = entries, fetched
                except Exception:
                    if not self.entries:
                        raise RuntimeError('无法读取 PiperHub 目录，请检查 GitHub 网络连接后重试。') from None
                    warning = '网络不可用，正在显示本机缓存目录。'
            installed = self.voices.catalog()
            items = [{**entry, 'installed': self.installed_id(slug) in installed,
                      'voice_id': self.installed_id(slug)} for slug, entry in self.entries.items()]
            return dict(items=items, warning=warning, source='PiperHub', fetched=self.fetched)

    def entry(self, slug):
        if not isinstance(slug, str) or not re.fullmatch(r'[a-z0-9][a-z0-9_-]{0,159}', slug):
            raise ValueError('音色标识不正确。')
        with self.lock:
            entry = self.entries.get(slug)
        if entry is None:
            self.catalog()
            entry = self.entries.get(slug)
        if entry is None:
            raise ValueError('音色不在当前目录中，请刷新后重试。')
        return dict(entry)

    def status(self):
        with self.lock:
            return dict(jobs=[dict(job) for job in self.jobs.values()])

    def update(self, slug, **values):
        with self.lock:
            self.jobs[slug].update(values)

    def start(self, slug):
        entry = self.entry(slug)
        if entry['reason']:
            raise ValueError(entry['reason'])
        with self.lock:
            if self.installed_id(slug) in self.voices.catalog():
                return dict(id=slug, state='done', voice_id=self.installed_id(slug))
            if any(job['state'] in {'downloading', 'validating'} for job in self.jobs.values()):
                raise ValueError('已有音色正在下载，请等待完成或取消。')
            self.jobs[slug] = dict(id=slug, state='downloading', received=0, total=0, message='正在连接下载源…')
            self.events[slug] = threading.Event()
            threading.Thread(target=self.download, args=(entry, self.events[slug]), daemon=True).start()
            return dict(self.jobs[slug])

    def file(self, slug, url, target, limit, event):
        digest = hashlib.sha256()
        with open_public(url) as response, target.open('wb') as file:
            total = int(response.headers.get('Content-Length', '0'))
            if total > limit:
                raise ValueError('音色文件超过大小限制。')
            self.update(slug, total=total, received=0)
            received = 0
            while True:
                if event.is_set():
                    raise InterruptedError()
                chunk = response.read(128 * 1024)
                if not chunk: break
                received += len(chunk)
                if received > limit:
                    raise ValueError('音色文件超过大小限制。')
                file.write(chunk);digest.update(chunk)
                self.update(slug, received=received)
            if received == 0 or (total and received != total):
                raise ValueError('音色下载不完整，请重试。')
        return digest.hexdigest()

    def download(self, entry, event):
        slug = entry['id']
        try:
            self.directory.mkdir(parents=True, exist_ok=True)
            with tempfile.TemporaryDirectory(prefix='download-', dir=self.directory) as temporary:
                stage = Path(temporary)
                config_url = 'https://huggingface.co/' + entry['repo'] + '/resolve/main/' + quote(entry['config'], safe='/')
                model_url = 'https://huggingface.co/' + entry['repo'] + '/resolve/main/' + quote(entry['onnx'], safe='/')
                config_sha = self.file(slug, config_url, stage/'model.onnx.json', 4*1024*1024, event)
                config = json.loads((stage/'model.onnx.json').read_bytes())
                if (not isinstance(config, dict) or config.get('phoneme_type', 'espeak') not in {'espeak', 'text'}
                        or not config.get('phoneme_id_map') or not isinstance(config.get('audio', {}).get('sample_rate'), int)):
                    raise ValueError('模型配置与当前 Piper 引擎不兼容。')
                self.update(slug, message='正在下载模型…')
                model_sha = self.file(slug, model_url, stage/'model.onnx', MAX_MODEL, event)
                if event.is_set(): raise InterruptedError()
                self.update(slug, state='validating', message='正在验证本地朗读…')
                # This candidate never replaces the currently active model.
                with self.voices.lock:
                    candidate = self.voices.loader(stage/'model.onnx')
                    try:
                        self.voices.render(candidate, 'Hello. This is a voice test.')
                    finally:
                        del candidate
                if event.is_set(): raise InterruptedError()
                metadata = {**entry, 'model_url':model_url, 'config_url':config_url,
                            'model_sha256':model_sha, 'config_sha256':config_sha, 'installed_at':time.time()}
                (stage/'market.json').write_text(json.dumps(metadata, ensure_ascii=False), encoding='utf-8')
                target = self.installed_path(slug)
                target.parent.mkdir(parents=True, exist_ok=True)
                if target.exists():
                    raise ValueError('音色目录已存在，请先删除后重试。')
                os.replace(stage, target)
                self.update(slug, state='done', voice_id=self.installed_id(slug), message='下载完成，可试听或应用。')
        except InterruptedError:
            self.update(slug, state='cancelled', message='下载已取消。')
        except Exception:
            self.update(slug, state='error', message='下载或朗读验证失败；当前音色保持不变。可重试或查看原始来源。')

    def preview(self, slug):
        entry = self.entry(slug)
        ident = self.installed_id(slug)
        if ident in self.voices.catalog():
            return self.voices.handle('preview', {'id':ident})
        sid = entry['speaker'] if isinstance(entry['speaker'], int) and entry['speaker'] >= 0 else 0
        name = entry['repo'].replace('/', '--') + '__' + entry['onnx'].replace('/', '_', 1).removesuffix('.onnx')
        name = re.sub(r'[^a-zA-Z0-9\-_.]', '_', name)
        url = 'https://huggingface.co/datasets/fox3000foxy/piper-samples/resolve/main/' + name + f'__sp{sid}__0.wav'
        try:
            audio = read_public(url, 10*1024*1024)
            if not audio.startswith(b'RIFF'):
                raise ValueError('试听格式不正确。')
        except Exception:
            raise RuntimeError('此音色的在线样本暂不可用；下载后可在本机试听。') from None
        return dict(audio=base64.b64encode(audio).decode('ascii'), id=slug)

    def handle(self, action, data):
        if action == 'catalog': return self.catalog(data.get('refresh') is True)
        if action == 'status': return self.status()
        slug = data.get('id')
        if action == 'download': return self.start(slug)
        if action == 'sample': return self.preview(slug)
        if action == 'cancel':
            self.entry(slug)
            with self.lock:
                if slug in self.events: self.events[slug].set()
            return self.status()
        if action == 'delete':
            self.entry(slug)
            if data.get('confirmed') is not True:
                raise ValueError('删除音色需要确认。')
            with self.lock, self.voices.lock:
                if self.voices.selected == self.installed_id(slug):
                    raise ValueError('请先切换到其他音色，再删除当前音色。')
                if self.jobs.get(slug, {}).get('state') in {'downloading', 'validating'}:
                    raise ValueError('请先取消下载。')
                target = self.installed_path(slug)
                if target.exists(): shutil.rmtree(target)
                self.jobs.pop(slug, None)
            return dict(deleted=True)
        raise ValueError('未知市场操作。')
