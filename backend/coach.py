"""Local, single-user speaking practice server. Python 3.11+."""
import argparse, base64, json, os, re, tempfile, threading, unicodedata, urllib.request, wave
from html import escape
from difflib import SequenceMatcher
from functools import cached_property
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from copy import copy
from connections import Connections, Client
from chats import Chats
from voices import Voices

OLLAMA = "http://127.0.0.1:11434/api/chat"
MAX_BODY = 7_000_000
def schema(**fields):
    return {"type":"object","properties":fields,"required":list(fields),"additionalProperties":False}

STR = {"type":"string"}
REVIEW = schema(observed=STR, rewrite=STR, why_zh=STR)
TURNS = schema(reply=STR)
REVIEWS = schema(feedback={"type":"array","items":REVIEW,"maxItems":2}, retry=STR)

class Engines:
    def __init__(self, model="qwen3:4b", voice="voices/en_US-lessac-medium.onnx", connections=None, voices=None):
        self.model, self.voice_file = model, Path(voice)
        self.audio_lock = threading.Lock()
        self.connections = connections
        self.client = None
        self.voices = voices

    def chat(self, instructions, data, fmt):
        return self.chat_messages([
            {"role":"system","content":instructions},
            {"role":"user","content":json.dumps(data, ensure_ascii=False)},
        ], fmt)

    def chat_messages(self, messages, fmt, *, temperature=0.3):
        client = self.client or Client(dict(provider='ollama', base_url=OLLAMA.removesuffix('/api/chat'),
                                           model=self.model, response_mode='json_object'))
        return client.chat(messages, fmt, temperature)

    def for_request(self):
        if self.connections is None:
            return self
        snapshot = copy(self)
        snapshot.client = self.connections.snapshot()
        snapshot.speak = self.speak
        return snapshot

    @cached_property
    def asr(self):
        from faster_whisper import WhisperModel
        model = os.environ.get("COACH_ASR_MODEL", "base.en")
        return WhisperModel(model, device="cpu", compute_type="int8", local_files_only=True)

    @cached_property
    def voice(self):
        if not self.voice_file.is_file() or not Path(str(self.voice_file)+".json").is_file():
            raise RuntimeError("缺少 Piper 音色文件，请先按 README 下载。")
        try:
            from piper_tts import PiperVoice
        except ImportError:
            from piper import PiperVoice
        options = {}
        if os.environ.get('COACH_ESPEAK_DATA'):
            options['espeak_data_dir'] = os.environ['COACH_ESPEAK_DATA']
        return PiperVoice.load(str(self.voice_file), **options)

    def transcribe(self, data):
        with tempfile.TemporaryDirectory() as d:
            source = Path(d) / "mic.webm"
            source.write_bytes(data)
            with self.audio_lock:
                try:
                    segments, _ = self.asr.transcribe(str(source), language="en", vad_filter=True, beam_size=1)
                    return " ".join(seg.text.strip() for seg in segments).strip()
                except Exception as exc:
                    raise RuntimeError("转写未成功。请检查录音是否清晰，以及本地 Whisper 模型是否已按 README 准备。") from exc

    def speak(self, text):
        if self.voices is not None:
            return self.voices.speak(text)[0]
        from io import BytesIO
        out = BytesIO()
        with self.audio_lock, wave.open(out, "wb") as fp:
            self.voice.synthesize_wav(text, fp)
        return base64.b64encode(out.getvalue()).decode("ascii")

def clipped(value, n):
    if not isinstance(value, str):
        raise ValueError("输入应为文本。")
    return value.strip()[:n]

def normalized(text):
    return " ".join(re.findall(r"[^\W_]+", unicodedata.normalize("NFKC", text).casefold()))

def repeats(text, previous):
    fresh = normalized(text)
    if not fresh:
        return False
    for old in previous:
        prior = normalized(old)
        if fresh == prior:
            return True
        if min(len(fresh.split()), len(prior.split())) >= 6:
            if SequenceMatcher(None, fresh, prior, autojunk=False).ratio() >= 0.90:
                return True
    return False

def coach_turn(eng, scene, turns):
    instructions = (
        "You are an encouraging English conversation partner for a Chinese college student. "
        f"The starting scenario is {scene}; it is not a script. "
        "Respond to the learner's most recent message first, in natural English. "
        "If they ask to change topic or tone, follow that request. If they say you repeated "
        "yourself, acknowledge it briefly and move the conversation forward in a new way. "
        "Use at most two short sentences and at most one follow-up question. "
        "Do not correct their English during the conversation. Avoid repeating your last questions."
    )
    messages = [{"role":"system","content":instructions}]
    messages.extend({"role":"user" if t["role"]=="learner" else "assistant","content":t["text"]}
                    for t in turns)
    if len(messages)==1 or messages[-1]["role"]!="user":
        messages.append({"role":"user","content":"Please start the practice with one short question."})
    recent = [t["text"] for t in turns if t["role"]=="coach"][-2:]
    line = clipped(eng.chat_messages(messages, TURNS).get("reply",""), 800)
    if line and not repeats(line, recent):
        return line
    retry = [
        {"role":"system","content":instructions + " The previous draft was empty or too repetitive. "
         "Take a distinctly different approach and answer the learner's last turn directly."},
        *messages[1:],
    ]
    line = clipped(eng.chat_messages(retry, TURNS, temperature=0.55).get("reply",""), 800)
    if not line or repeats(line, recent):
        raise RuntimeError("这次没生成新的回复。你的原句仍在输入框里，可以再提交一次。")
    return line

def handle(eng, path, data):
    if not isinstance(data, dict):
        raise ValueError("请求格式错误。")
    if path == "/api/transcribe":
        audio = base64.b64decode(data["audio"], validate=True)
        if not audio or len(audio) > 5_000_000:
            raise ValueError("请录制一段不超过 5 MB 的短录音。")
        return {"text":eng.transcribe(audio)}
    if path == "/api/speak":
        text = clipped(data.get("text", ""), 1200)
        if not text:
            raise ValueError("没有可朗读的内容。")
        return {"audio": eng.speak(text)}
    if hasattr(eng, "for_request"):
        eng = eng.for_request()
    history = data.get("history", [])
    if not isinstance(history, list) or len(history) > 80:
        raise ValueError("练习记录格式错误或太长，请开启新一轮。")
    turns = []
    for item in history[-16:]:
        if not isinstance(item, dict) or item.get("role") not in {"learner", "coach"}:
            raise ValueError("练习记录格式错误。")
        turns.append({"role":item["role"],"text":clipped(item.get("text"), 1200)})
    scene = clipped(data.get("scenario", ""), 600)
    if not scene:
        scene = "Follow the learner's chosen topic; ask what they would like to practise if no topic is given."
    if path == "/api/review":
        samples = [t["text"] for t in turns if t["role"] == "learner"]
        if not samples:
            raise ValueError("请先说一句再复盘。")
        review = eng.chat(
            "Review only the confirmed learner text. Pick at most two concrete grammar or phrasing improvements "
            "and quote the learner exactly. No pronunciation judgment from transcripts. Use Chinese for "
            "why_zh and English for rewrite and one short retry prompt. Do not invent errors.",
            {"scene":scene,"learner_samples":samples}, REVIEWS)
        items = review.get("feedback", [])
        if not isinstance(items, list):
            raise ValueError("复盘格式错误，请重试。")
        safe = []
        for item in items[:2]:
            if not isinstance(item, dict):
                continue
            observed = clipped(item.get("observed", ""), 1200)
            if observed and any(observed in sample for sample in samples):
                safe.append({"observed":observed,"rewrite":clipped(item.get("rewrite",""), 500),
                             "why_zh":clipped(item.get("why_zh",""), 500)})
        return {"feedback":safe,"retry":clipped(review.get("retry",""),500)}
    if path == "/api/turn":
        utterance = clipped(data.get("text", ""), 1200)
        if utterance:
            turns.append({"role":"learner","text":utterance})
        line = coach_turn(eng, scene, turns)
        out = {"reply":line}
        if data.get("voice", True):
            try:
                if getattr(eng, 'voices', None) is not None:
                    out['audio'],out['voice_revision']=eng.voices.speak(line)
                    if eng.voices.warning:
                        out['warning']=eng.voices.warning
                else:
                    out["audio"] = eng.speak(line)
            except Exception:
                out["warning"] = "文字对话可用，但 Piper 播放失败。请检查音色文件和依赖。"
        return out
    raise ValueError("未知操作。")

def make_server(eng, port, chats=None):
    page = Path(__file__).with_name("index.html").read_bytes()
    try:
        package = Path(__file__).resolve().parents[1] / 'package.json'
        version = escape(str(json.loads(package.read_text(encoding='utf-8')).get('version', '')), quote=True)
    except (OSError, ValueError):
        version = ''
    language_file = chats.path.parent / 'ui-language.txt' if chats else None

    def language():
        try:
            return 'en' if language_file and language_file.read_text(encoding='utf-8').strip() == 'en' else 'zh-CN'
        except (OSError, UnicodeError):
            return 'zh-CN'

    def save_language(value):
        if value not in ('zh-CN', 'en'):
            raise ValueError('请选择支持的界面语言。')
        if language_file is None:
            raise RuntimeError('本机设置存储未初始化。')
        temp = None
        try:
            with tempfile.NamedTemporaryFile('w', encoding='utf-8', dir=language_file.parent, delete=False) as file:
                temp = file.name
                file.write(value)
            os.replace(temp, language_file)
        except OSError:
            raise RuntimeError('无法保存界面语言，请检查本机目录权限。') from None
        finally:
            if temp and os.path.exists(temp):
                os.unlink(temp)
        return {'language':value}
    class Handler(BaseHTTPRequestHandler):
        def send(self, code, value, mime="application/json"):
            body = value if isinstance(value, bytes) else json.dumps(value, ensure_ascii=False).encode()
            self.send_response(code)
            self.send_header("Content-Type", mime + "; charset=utf-8")
            self.send_header("Cache-Control","no-store")
            self.send_header("X-Content-Type-Options","nosniff")
            self.send_header("Content-Length",str(len(body)))
            try:
                self.end_headers()
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                # Live mode may cancel this response when the learner speaks again.
                pass
        def do_GET(self):
            if self.path == "/":
                element = f'<html lang="{language()}" data-app-version="{version}">'.encode()
                self.send(200, page.replace(b'<html lang="zh-CN">', element, 1), "text/html")
            elif self.path == '/voca.png':
                self.send(200,(Path(__file__).resolve().parents[1]/'assets/voca.png').read_bytes(),'image/png')
            elif self.path in {"/ui.css", "/ui.js", "/locale.js", "/connection-ui.js", "/chat-ui.js", "/voice-ui.js", "/market-ui.js"}:
                name = self.path[1:]
                mime = "text/css" if name.endswith(".css") else "text/javascript"
                self.send(200, Path(__file__).with_name(name).read_bytes(), mime)
            else:
                self.send(404, {"error":"Not found"})
        def do_POST(self):
            if (self.headers.get("Host") != "127.0.0.1:"+str(self.server.server_port)
                or self.headers.get("Origin") not in {None, "http://127.0.0.1:"+str(self.server.server_port)}
                or self.headers.get_content_type() != "application/json"):
                self.send(403,{"error":"请从本机网页操作。"}); return
            if self.path not in {"/api/transcribe","/api/turn","/api/review","/api/speak",
                                 "/api/voices/list","/api/voices/preview","/api/voices/select","/api/voices/speech",
                                 "/api/voices/market-catalog","/api/voices/market-download","/api/voices/market-status",
                                 "/api/voices/market-sample","/api/voices/market-cancel","/api/voices/market-delete",
                                 "/api/connection/get","/api/connection/save","/api/connection/test","/api/connection/models","/api/connection/health",
                                 "/api/participants/get","/api/participants/save","/api/preferences/language",
                                 *{"/api/chats/"+action for action in ("get","list","new","save","activate","archive","restore","delete","clear","export")}}:
                self.send(404,{"error":"Not found"}); return
            try:
                n = int(self.headers.get("Content-Length","0"))
                if not 0 < n <= MAX_BODY:
                    self.send(413,{"error":"请求太大或为空。"}); return
                data = json.loads(self.rfile.read(n))
                if not isinstance(data, dict):
                    raise ValueError('请求应为对象。')
                if self.path == '/api/preferences/language':
                    self.send(200, save_language(data.get('language')))
                elif self.path.startswith('/api/voices/'):
                    if eng.voices is None:
                        raise RuntimeError('音色管理未初始化。')
                    self.send(200, eng.voices.handle(self.path.rsplit('/',1)[1],data))
                elif self.path.startswith('/api/participants/'):
                    if chats is None:
                        raise RuntimeError('本机设置存储未初始化。')
                    self.send(200, chats.participants(self.path.rsplit('/', 1)[1], data))
                elif self.path.startswith('/api/chats/'):
                    if chats is None:
                        raise RuntimeError('聊天存储未初始化。')
                    self.send(200, chats.handle(self.path.rsplit('/',1)[1],data))
                elif self.path.startswith('/api/connection/'):
                    if eng.connections is None:
                        raise RuntimeError('连接设置未初始化。')
                    self.send(200, eng.connections.handle(self.path, data))
                else:
                    self.send(200, handle(eng, self.path, data))
            except (ValueError, KeyError, TypeError) as exc:
                message = str(exc) if self.path.startswith(("/api/connection/", "/api/chats/", "/api/voices/", "/api/participants/")) and isinstance(exc, ValueError) else "输入或模型返回格式不正确，请重试。"
                self.send(400,{"error":message})
            except RuntimeError as exc:
                self.send(503,{"error":str(exc)})
            except Exception:
                self.send(500,{"error":"本地引擎出错，请检查安装后重试。"})
        def log_message(self, *args):
            pass
    return ThreadingHTTPServer(("127.0.0.1",port),Handler)

if __name__ == "__main__":
    if os.environ.get('COACH_ESPEAK_DATA'):
        # NumPy's native loader can block when first imported by a Windows HTTP worker.
        # Initialize bundled native dependencies on the main thread before starting workers.
        import numpy
        import av
        from faster_whisper import WhisperModel
        from piper_tts import PiperVoice
    p = argparse.ArgumentParser()
    p.add_argument("--port", type=int, default=7860)
    p.add_argument("--model", default="qwen3:4b")
    p.add_argument("--voice", default="voices/en_US-lessac-medium.onnx")
    p.add_argument("--owner-stdin", action="store_true")
    p.add_argument("--config-dir", default=str(Path(os.environ.get("APPDATA", Path.home()/".config"))/"Speaking Coach"))
    args = p.parse_args()
    with make_server(Engines(args.model,args.voice, Connections(args.config_dir, args.model), Voices(args.voice,args.config_dir)),args.port, Chats(args.config_dir)) as server:
        if args.owner_stdin:
            import sys
            def watch_owner():
                while sys.stdin.buffer.read(1):
                    pass
                server.shutdown()
            threading.Thread(target=watch_owner, daemon=True).start()
        print(f"Open http://127.0.0.1:{server.server_port}", flush=True)
        try: server.serve_forever()
        except KeyboardInterrupt: pass
