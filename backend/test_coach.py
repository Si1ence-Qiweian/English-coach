import base64, json, threading, unittest, urllib.error, urllib.request
from coach import make_server

class Stub:
    def chat(self, _, data, fmt):
        if "feedback" in fmt["properties"]:
            return {"feedback":[{"observed":"I want join","rewrite":"I'd like to join","why_zh":"want 后通常接 to。"},{"observed":"not in transcript","rewrite":"ignore","why_zh":"ignore"}],"retry":"Say it again."}
        return {"reply":"What interests you about polymers?"}
    def chat_messages(self, messages, fmt, **options):
        return {"reply":"What interests you about polymers?"}
    def speak(self, _): return "UklGRg=="
    def transcribe(self, data): return "I want join" if data == b"test audio" else ""

class HTTPTests(unittest.TestCase):
    def setUp(self):
        self.server=make_server(Stub(),0)
        self.thread=threading.Thread(target=self.server.serve_forever,daemon=True)
        self.thread.start()
        self.url=f"http://127.0.0.1:{self.server.server_port}"
    def tearDown(self):
        self.server.shutdown();self.thread.join();self.server.server_close()
    def post(self, route, data, origin=None):
        headers={"Content-Type":"application/json"}
        if origin: headers["Origin"]=origin
        req=urllib.request.Request(self.url+route,json.dumps(data).encode(),headers)
        with urllib.request.urlopen(req) as r: return json.load(r)
    def test_browser_entry(self):
        with urllib.request.urlopen(self.url) as r:
            self.assertIn(b"MediaRecorder",r.read())
    def test_transcribe_then_turn(self):
        text=self.post("/api/transcribe",{"audio":base64.b64encode(b"test audio").decode()})["text"]
        self.assertEqual(text,"I want join")
        result=self.post("/api/turn",{"text":text,"scenario":"lab","voice":True},self.url)
        self.assertEqual(result["reply"],"What interests you about polymers?")
        self.assertIn("audio",result)
    def test_review_keeps_only_confirmed_quote(self):
        r=self.post("/api/review",{"history":[{"role":"learner","text":"I want join the lab."}]})
        self.assertEqual(len(r["feedback"]),1)
        self.assertEqual(r["feedback"][0]["rewrite"],"I'd like to join")
    def test_wrong_origin(self):
        with self.assertRaises(urllib.error.HTTPError) as e:
            self.post("/api/turn",{"text":"hi"},"https://example.com")
        self.assertEqual(e.exception.code,403)
    def test_empty_review(self):
        with self.assertRaises(urllib.error.HTTPError) as e:
            self.post("/api/review",{"history":[]})
        self.assertEqual(e.exception.code,400)
    def test_tts_failure_keeps_text(self):
        def fail(_): raise ValueError("no voice")
        self.server  # the handler closes over the stub instance
        old=Stub.speak
        try:
            Stub.speak=lambda self, text: fail(text)
            r=self.post("/api/turn",{"text":"hello"})
            self.assertIn("reply",r);self.assertIn("warning",r);self.assertNotIn("audio",r)
        finally: Stub.speak=old

if __name__=="__main__": unittest.main()
