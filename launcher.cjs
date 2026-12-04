'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {spawn}=require('node:child_process');

const VOICE='en_US-lessac-medium.onnx';
function resolveEngine(root, platform='win32') {
 if(typeof root!=='string'||!root.trim())return null;
 const full=path.resolve(root);
 const python=platform==='win32'?path.join(full,'.venv','Scripts','python.exe'):path.join(full,'.venv','bin','python');
 const voice=path.join(full,'voices',VOICE);
 const isFile=p=>{try{return fs.statSync(p).isFile();}catch{return false;}};
 return isFile(python)&&isFile(voice)&&isFile(voice+'.json')?{root:full,python,voice}:null;
}
function safeOrigin(raw,origin) {
 try {return new URL(raw).origin===origin;} catch {return false;}
}
function startBackend({engine,backend,model='qwen3:8b',timeout=20000}) {
 if(!/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$/.test(model)||model.includes('://')||/(:cloud|[-:]cloud$)/i.test(model)){
   return Promise.reject(new Error('Please select a local Ollama model, not a cloud model.'));
 }
 const env={...process.env,HF_HUB_OFFLINE:'1',HF_HUB_DISABLE_TELEMETRY:'1',PYTHONNOUSERSITE:'1'};
 delete env.PYTHONPATH; delete env.PYTHONHOME; delete env.PYTHONSTARTUP;
 return new Promise((resolve,reject)=>{
   const child=spawn(engine.python,['-B','-u',backend,'--port','0','--model',model,'--voice',engine.voice,'--owner-stdin'],{
      cwd:engine.root,windowsHide:true,stdio:['pipe','pipe','pipe'],env,shell:false
   });
   let done=false,buffer='',errorTail='';
   const timer=setTimeout(()=>fail(new Error('Local speech service did not start. '+errorTail)),timeout);
   const fail=e=>{if(done)return;done=true;clearTimeout(timer);child.kill();reject(e);};
   child.stdin.on('error',()=>{});
   child.stderr.setEncoding('utf8').on('data',s=>{errorTail=(errorTail+s).slice(-1100);});
   child.stdout.setEncoding('utf8').on('data',s=>{
     if(done)return;
     buffer=(buffer+s).slice(-4096);
     const m=buffer.match(/^Open http:\/\/127\.0\.0\.1:(\d+)\r?\n/m);
     if(!m)return;
     const port=Number(m[1]);if(port<1||port>65535){fail(new Error('Invalid service port.'));return;}
     done=true;clearTimeout(timer);
     resolve({child,origin:'http://127.0.0.1:'+port});
   });
   child.on('error',fail);
   child.on('exit',code=>fail(new Error('Speech service exited ('+code+'). '+errorTail)));
 });
}
module.exports={resolveEngine,safeOrigin,startBackend};
