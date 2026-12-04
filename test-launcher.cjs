'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {once}=require('node:events');
const {spawnSync}=require('node:child_process');
const {resolveEngine,safeOrigin,startBackend}=require('./launcher.cjs');
test('only the exact local origin is recognized',()=>{
 assert.ok(safeOrigin('http://127.0.0.1:57344/','http://127.0.0.1:57344'));
 for(const url of ['http://127.0.0.1:57345','http://localhost:57344','https://example.org','about:blank','file:///app','http://127.0.0.1:57344.evil.com'])
   assert.equal(safeOrigin(url,'http://127.0.0.1:57344'),false);
});
test('launcher verifies the environment, serves the real client, and stops with owner stdin',async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'speaking-launcher-'));
 let child;
 try{
   const py=spawnSync('python',['-B','-c','import sys;print(sys.executable)'],{encoding:'utf8'});
   assert.equal(py.status,0);
   fs.mkdirSync(path.join(tmp,'.venv','bin'),{recursive:true});
   fs.symlinkSync(py.stdout.trim(),path.join(tmp,'.venv','bin','python'));
   assert.equal(resolveEngine(tmp,'linux'),null);
   fs.mkdirSync(path.join(tmp,'voices'));
   for(const n of ['en_US-lessac-medium.onnx','en_US-lessac-medium.onnx.json'])fs.writeFileSync(path.join(tmp,'voices',n),'simulated file');
   const engine=resolveEngine(tmp,'linux');assert.ok(engine);
   await assert.rejects(()=>startBackend({engine,backend:'not-used',model:'qwen3:cloud'}),/local Ollama/);
   const run=await startBackend({engine,backend:path.join(__dirname,'backend','coach.py')});
   child=run.child;
   const page=await fetch(run.origin+'/');
   assert.equal(page.status,200);
   const html=await page.text();
   assert.match(html,/开启实时语音/);assert.match(html,/Content-Security-Policy/);
   const wrong=await fetch(run.origin+'/api/turn',{method:'POST',headers:{Origin:'https://example.org','Content-Type':'application/json'},body:'{}'});
   assert.equal(wrong.status,403);
   const done=once(child,'exit');
   child.stdin.end();
   let timer;
   const [code]=await Promise.race([done,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Backend failed to stop')),4000);})]).finally(()=>clearTimeout(timer));
   assert.equal(code,0);
 }finally{if(child&&child.exitCode===null)child.kill();fs.rmSync(tmp,{recursive:true,force:true});}
});
