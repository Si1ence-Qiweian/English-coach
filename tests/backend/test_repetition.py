import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import coach

OLD = ("I'm sorry if my response upset you. Let's try to keep the conversation respectful "
       "and focused on learning. What specific areas of polymer science interest you the most?")
NEAR = OLD.replace("Let's try to keep","Let's keep")
FRESH = "Absolutely. Imagine you can invent one polymer for a silly purpose. What would it do?"
HISTORY = [
    {"role":"learner","text":"I'd like to join the lab."},
    {"role":"coach","text":OLD},
    {"role":"learner","text":"What?"},
    {"role":"coach","text":OLD},
]
LATEST = "WHY WE CANNOT MAKE IT MORE FUN AND CONVENTIONAL?"

class Regression(unittest.TestCase):
    def setUp(self):
        self.payloads, self.answers, self.spoken = [], [], []
        outer = self
        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):
                assert self.path == "/api/chat"
                outer.payloads.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
                answer = json.dumps({"message":{"content":json.dumps(outer.answers.pop(0))}}).encode()
                self.send_response(200)
                self.send_header("Content-Length",str(len(answer)))
                self.end_headers()
                self.wfile.write(answer)
            def log_message(self, *_):
                pass
        self.ollama = ThreadingHTTPServer(("127.0.0.1",0),Handler)
        self.addCleanup(self.ollama.server_close)
        thread=threading.Thread(target=self.ollama.serve_forever,daemon=True)
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(self.ollama.shutdown)
        env=patch.object(coach,"OLLAMA",f"http://127.0.0.1:{self.ollama.server_port}/api/chat")
        env.start()
        self.addCleanup(env.stop)
        eng=coach.Engines("qwen3:8b")
        def speak(text):
            self.spoken.append(text)
            return "dGVzdA=="
        eng.speak=speak
        self.app=coach.make_server(eng,0)
        self.addCleanup(self.app.server_close)
        th=threading.Thread(target=self.app.serve_forever,daemon=True)
        th.start()
        self.addCleanup(th.join)
        self.addCleanup(self.app.shutdown)
        self.origin=f"http://127.0.0.1:{self.app.server_port}"

    def request(self, path="/api/turn", body=None):
        if body is None:
            body={"scenario":"lab","history":HISTORY,"text":LATEST,"voice":True}
        req=Request(self.origin+path,json.dumps(body).encode(),
                    {"Content-Type":"application/json","Origin":self.origin})
        with urlopen(req,timeout=5) as r:
            return json.load(r)

    def test_screen_conversation_sends_real_roles_and_latest_message(self):
        self.answers=[{"reply":FRESH}]
        self.assertEqual(self.request()["reply"],FRESH)
        p=self.payloads[0]
        self.assertEqual(p["model"],"qwen3:8b")
        self.assertEqual([m["role"] for m in p["messages"]],
                         ["system","user","assistant","user","assistant","user"])
        self.assertEqual(p["messages"][-1]["content"],LATEST)
        self.assertIn("most recent message",p["messages"][0]["content"])
        self.assertEqual(self.spoken,[FRESH])

    def test_near_repeat_triggers_one_retry_and_only_new_reply_is_spoken(self):
        self.answers=[{"reply":NEAR},{"reply":FRESH}]
        self.assertEqual(self.request()["reply"],FRESH)
        self.assertEqual(len(self.payloads),2)
        self.assertEqual(self.payloads[0]["messages"][1:], self.payloads[1]["messages"][1:])
        self.assertIn("distinctly different",self.payloads[1]["messages"][0]["content"])
        self.assertEqual(self.spoken,[FRESH])

    def test_persistent_repeat_never_returns_old_answer_or_speaks(self):
        self.answers=[{"reply":OLD},{"reply":NEAR}]
        with self.assertRaises(HTTPError) as err:
            self.request()
        self.assertEqual(err.exception.code,503)
        r=json.load(err.exception)
        self.assertNotIn("reply",r)
        self.assertNotIn("audio",r)
        self.assertIn("仍在输入框",r["error"])
        self.assertEqual(len(self.payloads),2)
        self.assertEqual(self.spoken,[])

    def test_new_session_includes_user_opening_instruction(self):
        self.answers=[{"reply":"What interests you about polymers?"}]
        self.request(body={"scenario":"lab","history":[],"text":"","voice":False})
        self.assertEqual([m["role"] for m in self.payloads[0]["messages"]],["system","user"])
        self.assertEqual(self.spoken,[])

    def test_review_still_preserves_structured_format(self):
        self.answers=[{"feedback":[{"observed":"What?","rewrite":"Could you explain?","why_zh":"更具体"}],"retry":"Ask it politely."}]
        result=self.request("/api/review",{"history":HISTORY})
        self.assertEqual(result["feedback"][0]["observed"],"What?")
        self.assertIn("feedback",self.payloads[0]["format"]["properties"])
        self.assertIn("learner_samples",json.loads(self.payloads[0]["messages"][1]["content"]))

if __name__ == "__main__":
    unittest.main()
