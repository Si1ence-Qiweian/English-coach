import json
from pathlib import Path
import tempfile
import unittest
from chats import Chats


class ChatTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.store=Chats(self.tmp.name)
        self.chat=self.store.handle('get',{})['chat']

    def save(self,**extra):
        data=dict(self.chat, history=[{'role':'learner','text':'Hello <script>literal</script>'}],
                  scenario='自定义情景',draft='未发送文字',notes='表达建议',view='notes',audio='never-store-this')
        data.update(extra)
        self.chat=self.store.handle('save',data)['chat']
        return self.chat

    def test_restart_restores_text_draft_context_notes_and_view(self):
        self.save()
        restored=Chats(self.tmp.name).handle('get',{})['chat']
        for key in ['id','history','scenario','draft','notes','view']:
            self.assertEqual(restored[key],self.chat[key])
        self.assertNotIn('audio',restored)
        self.assertNotIn(b'never-store-this',self.store.path.read_bytes())

    def test_new_chat_preserves_previous(self):
        self.save()
        new=self.store.handle('new',{})
        self.assertNotEqual(new['chat']['id'],self.chat['id'])
        self.assertEqual(len(new['chats']),2)
        restored=self.store.handle('activate',{'id':self.chat['id']})['chat']
        self.assertEqual(restored['draft'],'未发送文字')

    def test_archive_restore_and_no_resurrection_from_stale_save(self):
        self.save()
        result=self.store.handle('archive',{'id':self.chat['id']})
        self.assertNotEqual(result['chat']['id'],self.chat['id'])
        self.assertTrue(next(c for c in result['chats'] if c['id']==self.chat['id'])['archived'])
        with self.assertRaises(ValueError):self.store.handle('save',self.chat)
        with self.assertRaises(ValueError):self.store.handle('activate',{'id':self.chat['id']})
        restored=self.store.handle('restore',{'id':self.chat['id']})['chat']
        self.assertEqual(restored['history'],self.chat['history'])
        self.assertFalse(restored['archived'])

    def test_stale_revision_cannot_overwrite_newer_draft(self):
        old=dict(self.chat)
        self.save()
        with self.assertRaises(ValueError):self.store.handle('save',old)
        self.assertEqual(self.store.handle('get',{})['chat']['draft'],'未发送文字')

    def test_delete_requires_confirmation_and_cannot_be_undone_by_save(self):
        self.save()
        with self.assertRaises(ValueError):self.store.handle('delete',{'id':self.chat['id']})
        self.store.handle('delete',{'id':self.chat['id'],'confirmed':True})
        with self.assertRaises(ValueError):self.store.handle('save',self.chat)
        self.assertNotIn(self.chat['id'],[c['id'] for c in self.store.handle('list',{})['chats']])

    def test_clear_removes_archived_and_active(self):
        self.save()
        self.store.handle('archive',{'id':self.chat['id']})
        with self.assertRaises(ValueError):self.store.handle('clear',{})
        result=self.store.handle('clear',{'confirmed':True})
        self.assertEqual(len(result['chats']),1)
        self.assertEqual(result['chat']['history'],[])
        self.assertNotEqual(result['chat']['id'],self.chat['id'])

    def test_markdown_export_only_contains_chat_text(self):
        self.save()
        result=self.store.handle('export',{'id':self.chat['id']})
        for text in ['自定义情景','Hello <script>literal</script>','表达建议','未发送文字']:
            self.assertIn(text,result['text'])
        self.assertNotIn('audio',result['text'])
        self.assertTrue(result['filename'].endswith('.md'))

    def test_invalid_inputs_do_not_mutate_chat(self):
        for extra in [dict(history=[{'role':'system','text':'bad'}]),dict(draft=5),dict(scenario='x'*601),dict(history=[{'role':'coach','text':False}])]:
            with self.assertRaises(ValueError):self.save(**extra)
        self.assertEqual(self.store.handle('get',{})['chat']['revision'],0)


if __name__=='__main__':unittest.main()
