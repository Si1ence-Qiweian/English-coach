// Real offline end-to-end speech check against a relocated bundled runtime.
const {resolveEngine,startBackend}=require('../launcher.cjs');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {once}=require('node:events');
(async()=>{
 const root=path.resolve(__dirname,'..'),engine=resolveEngine(path.resolve(process.argv[2]||'build/voice-engine'));
 assert.ok(engine?.bundled,'complete bundled engine required');
 const configDir=fs.mkdtempSync(path.join(root,'build','speech-check-'));
 const fake=http.createServer(async(req,res)=>{for await(const _ of req){}res.setHeader('Content-Type','application/json');res.end(JSON.stringify({message:{content:JSON.stringify({reply:'Hello. I would like to practice English today.'})}}));});
 await new Promise(resolve=>fake.listen(0,'127.0.0.1',resolve));let child;
 try{
  const local=await startBackend({engine,backend:path.join(root,'backend/coach.py'),configDir});child=local.child;
  const post=async(route,data)=>{console.log('POST '+route);const response=await fetch(local.origin+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(60000)});const value=await response.json();assert.equal(response.status,200,JSON.stringify(value));return value;};
  await post('connection/save',{provider:'ollama',base_url:'http://127.0.0.1:'+fake.address().port,model:'offline-fixture'});
  const reply=await post('turn',{text:'Hello',scenario:'English practice',voice:true});
  assert.ok(reply.audio,'real Piper audio required');assert.equal(reply.warning,undefined);
  const audio=Buffer.from(reply.audio,'base64');assert.equal(audio.toString('ascii',0,4),'RIFF');
  const transcript=await post('transcribe',{audio:reply.audio});assert.match(transcript.text.toLowerCase(),/english/);
  const out=path.join(root,'outputs/voice');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'bundled-sample.wav'),audio);
  const result={engine:engine.root,python:engine.python,asr:engine.asr,voice:engine.voice,audioBytes:audio.length,transcript:transcript.text,externalPython:false,userModelCache:false,network:'only local fake LLM; speech offline'};
  fs.writeFileSync(path.join(out,'integration.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
 }finally{if(child){const done=once(child,'exit');child.stdin.end();const kill=setTimeout(()=>child.kill(),3000);await done;clearTimeout(kill);}fake.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
