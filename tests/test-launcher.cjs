'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {once}=require('node:events');
const {spawnSync}=require('node:child_process');
const {resolveEngine,safeOrigin,startBackend}=require('../launcher.cjs');
test('only the exact local origin is recognized',()=>{
 assert.ok(safeOrigin('http://127.0.0.1:57344/','http://127.0.0.1:57344'));
 for(const url of ['http://127.0.0.1:57345','http://localhost:57344','https://example.org','about:blank','file:///app','http://127.0.0.1:57344.evil.com'])
   assert.equal(safeOrigin(url,'http://127.0.0.1:57344'),false);
});
test('bundled environment resolves local models and rejects escaping paths',()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'coach-bundle-test-'));
 try{
   const spec={format:1,python:'python/python.exe',voice:'voices/default.onnx',asr:'models/whisper'};
   for(const relative of [spec.python,spec.voice,spec.voice+'.json',...['config.json','model.bin','tokenizer.json','vocabulary.txt'].map(n=>spec.asr+'/'+n)]){
     const file=path.join(tmp,relative);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,'fixture');
   }
   fs.writeFileSync(path.join(tmp,'engine.json'),JSON.stringify(spec));
   assert.equal(resolveEngine(tmp).bundled,true);
   assert.equal(resolveEngine(tmp).asr,path.join(tmp,'models/whisper'));
   fs.writeFileSync(path.join(tmp,'engine.json'),JSON.stringify({...spec,python:'../escape.exe'}));
   assert.equal(resolveEngine(tmp),null);
 }finally{assert.ok(path.resolve(tmp).startsWith(path.resolve(os.tmpdir())+path.sep));fs.rmSync(tmp,{recursive:true,force:true});}
});
test('launcher verifies the environment, serves the real client, and stops with owner stdin',async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'speaking-launcher-'));
 let child;
 try{
   const py=spawnSync('python',['-B','-c','import sys;print(sys.executable)'],{encoding:'utf8'});
   assert.equal(py.status,0);
   const venv=spawnSync(py.stdout.trim(),['-m','venv','--without-pip',path.join(tmp,'.venv')],{encoding:'utf8'});
   assert.equal(venv.status,0,venv.stderr);
   const platform=process.platform==='win32'?'win32':'linux';
   assert.equal(resolveEngine(tmp,platform),null);
   fs.mkdirSync(path.join(tmp,'voices'));
   for(const n of ['en_US-lessac-medium.onnx','en_US-lessac-medium.onnx.json'])fs.writeFileSync(path.join(tmp,'voices',n),'simulated file');
   const engine=resolveEngine(tmp,platform);assert.ok(engine);
   await assert.rejects(()=>startBackend({engine,backend:'not-used',model:'qwen3:cloud'}),/local Ollama/);
   const configDir=path.join(tmp,'settings');
   const run=await startBackend({engine,backend:path.join(__dirname,'..','backend','coach.py'),configDir});
   child=run.child;
   const page=await fetch(run.origin+'/');
   assert.equal(page.status,200);
   const html=await page.text();
   assert.match(html,/开启实时语音/);assert.match(html,/Content-Security-Policy/);
   const settings=await fetch(run.origin+'/api/connection/get',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
   assert.equal((await settings.json()).provider,'ollama');
   const wrong=await fetch(run.origin+'/api/turn',{method:'POST',headers:{Origin:'https://example.org','Content-Type':'application/json'},body:'{}'});
   assert.equal(wrong.status,403);
   const done=once(child,'exit');
   child.stdin.end();
   let timer;
   const [code]=await Promise.race([done,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Backend failed to stop')),4000);})]).finally(()=>clearTimeout(timer));
   assert.equal(code,0);
 }finally{if(child&&child.exitCode===null)child.kill();fs.rmSync(tmp,{recursive:true,force:true});}
});
