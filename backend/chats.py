"""Local chat and participant display settings stored in SQLite."""
import base64
import binascii
from datetime import datetime, timezone
from contextlib import contextmanager
import json
from pathlib import Path
import sqlite3
import threading
import uuid


class Chats:
    def __init__(self, directory):
        self.path = Path(directory)/'chats.sqlite3'
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.lock = threading.RLock()
        with self.connect() as db:
            db.execute('CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY, payload TEXT NOT NULL, archived INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL DEFAULT 0, updated TEXT NOT NULL)')
            db.execute('CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
            db.execute('CREATE TABLE IF NOT EXISTS participants (role TEXT PRIMARY KEY, name TEXT NOT NULL, avatar TEXT NOT NULL)')

    def participants(self, action, data):
        with self.lock, self.connect() as db:
            if action == 'save':
                role, name, avatar = (data.get(key) for key in ('role', 'name', 'avatar'))
                if role not in ('learner', 'coach') or not isinstance(name, str) or len(name) > 40:
                    raise ValueError('请输入不超过 40 个字符的名称。')
                if not isinstance(avatar, str) or len(avatar) > 96_000:
                    raise ValueError('头像文件无效或过大。')
                if avatar:
                    try:
                        image = base64.b64decode(avatar, validate=True)
                    except (ValueError, binascii.Error):
                        raise ValueError('头像文件无效。') from None
                    if image[:4] != b'RIFF' or image[8:12] != b'WEBP':
                        raise ValueError('头像文件无效。')
                db.execute('INSERT OR REPLACE INTO participants VALUES (?, ?, ?)', (role, name.strip(), avatar))
            return {role: {'name': name, 'avatar': avatar}
                    for role, name, avatar in db.execute('SELECT role, name, avatar FROM participants')}

    @contextmanager
    def connect(self):
        db=sqlite3.connect(self.path, timeout=10)
        try:
            with db:
                yield db
        except sqlite3.Error:
            raise RuntimeError('本机聊天存储无法读写，请检查磁盘空间和目录权限。') from None
        finally:
            db.close()

    @staticmethod
    def text(value, limit):
        if not isinstance(value, str) or len(value)>limit:
            raise ValueError('聊天文字格式错误或超过长度限制。')
        return value

    def clean(self, data):
        messages = data.get('history', [])
        if not isinstance(messages, list) or len(messages)>2000:
            raise ValueError('聊天消息过多，请开启新练习。')
        history=[]
        for item in messages:
            if not isinstance(item, dict) or item.get('role') not in {'learner','coach'}:
                raise ValueError('聊天角色格式错误。')
            history.append({'role':item['role'],'text':self.text(item.get('text'),12000)})
        return dict(history=history, scenario=self.text(data.get('scenario',''),600),
                    draft=self.text(data.get('draft',''),12000), notes=self.text(data.get('notes',''),50000),
                    view='notes' if data.get('view')=='notes' else 'conversation')

    @staticmethod
    def now():
        return datetime.now(timezone.utc).isoformat()

    def create(self, db):
        ident=uuid.uuid4().hex
        payload=self.clean({})
        db.execute('INSERT INTO chats VALUES (?, ?, 0, 0, ?)',(ident,json.dumps(payload),self.now()))
        db.execute('INSERT OR REPLACE INTO state VALUES (?, ?)',('current',ident))
        return self.get(db,ident)

    def get(self, db, ident):
        if not isinstance(ident,str):
            raise ValueError('聊天编号无效。')
        row=db.execute('SELECT payload, archived, revision, updated FROM chats WHERE id=?',(ident,)).fetchone()
        if not row:
            raise ValueError('聊天不存在，可能已被删除。')
        return dict(json.loads(row[0]), id=ident, archived=bool(row[1]), revision=row[2], updated=row[3])

    def current(self, db):
        row=db.execute("SELECT value FROM state WHERE key='current'").fetchone()
        if row:
            try:
                chat=self.get(db,row[0])
                if not chat['archived']:
                    return chat
            except ValueError:
                pass
        row=db.execute('SELECT id FROM chats WHERE archived=0 ORDER BY updated DESC LIMIT 1').fetchone()
        if row:
            db.execute('INSERT OR REPLACE INTO state VALUES (?, ?)',('current',row[0]))
            return self.get(db,row[0])
        return self.create(db)

    def listing(self, db):
        result=[]
        for ident,payload,archived,updated in db.execute('SELECT id,payload,archived,updated FROM chats ORDER BY updated DESC'):
            chat=json.loads(payload)
            title=chat['scenario'].strip() or next((m['text'].strip() for m in chat['history'] if m['role']=='learner' and m['text'].strip()),'')
            result.append(dict(id=ident,title=title[:48] or '未命名练习',untitled=not title,archived=bool(archived),updated=updated,messages=len(chat['history'])))
        return result

    def handle(self, action, data):
        with self.lock, self.connect() as db:
            if action=='get':
                chat=self.current(db)
                return {'chat':chat,'chats':self.listing(db)}
            if action=='list':
                return {'chats':self.listing(db)}
            if action=='new':
                return {'chat':self.create(db),'chats':self.listing(db)}
            if action=='clear':
                if data.get('confirmed') is not True:
                    raise ValueError('请确认清空全部聊天。')
                db.execute('DELETE FROM chats');db.execute('DELETE FROM state')
                return {'chat':self.create(db),'chats':self.listing(db)}
            chat=self.get(db,data.get('id'))
            if action=='save':
                if chat['archived'] or data.get('revision')!=chat['revision']:
                    raise ValueError('聊天已在其他页面更新或归档，请重新载入后继续。')
                payload=self.clean(data)
                db.execute('UPDATE chats SET payload=?, revision=revision+1, updated=? WHERE id=?',
                           (json.dumps(payload,ensure_ascii=False),self.now(),chat['id']))
                return {'chat':self.get(db,chat['id'])}
            if action=='activate':
                if chat['archived']:
                    raise ValueError('请先恢复归档，再打开聊天。')
                db.execute('INSERT OR REPLACE INTO state VALUES (?, ?)',('current',chat['id']))
            elif action in {'archive','restore'}:
                db.execute('UPDATE chats SET archived=?, revision=revision+1 WHERE id=?',(int(action=='archive'),chat['id']))
                if action=='restore':
                    db.execute('INSERT OR REPLACE INTO state VALUES (?, ?)',('current',chat['id']))
            elif action=='delete':
                if data.get('confirmed') is not True:
                    raise ValueError('请确认删除此聊天。')
                db.execute('DELETE FROM chats WHERE id=?',(chat['id'],))
            elif action=='export':
                lines=['# 英语口语练习','', '情景：'+(chat['scenario'] or '自定义练习'),'']
                for message in chat['history']:
                    lines.extend(['## '+('You' if message['role']=='learner' else 'Coach'),'',message['text'],''])
                if chat['notes']:
                    lines.extend(['## 练习复盘','',chat['notes'],''])
                if chat['draft']:
                    lines.extend(['## 未发送草稿','',chat['draft'],''])
                return {'filename':'english-coach-'+chat['id'][:8]+'.md','text':'\n'.join(lines)}
            else:
                raise ValueError('未知聊天操作。')
            return {'chat':self.current(db),'chats':self.listing(db)}
