const {app,BrowserWindow}=require('electron');
const {spawn}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
app.disableHardwareAcceleration();
app.whenReady().then(async()=>{
 const root=path.resolve(__dirname,'..'),engine=path.join(root,'build/voice-engine');
 const boot='import os,runpy,sys;sys.path.insert(0,os.path.dirname(sys.argv[1]));sys.argv=sys.argv[1:];runpy.run_path(sys.argv[0],run_name="__main__")';
 const child=spawn(path.join(engine,'python/python.exe'),['-B','-u','-c',boot,path.join(__dirname,'voice-fixture.py'),'--engine',engine],{cwd:engine,windowsHide:true,stdio:['pipe','pipe','pipe'],env:{...process.env,HF_HUB_OFFLINE:'1',COACH_ESPEAK_DATA:'python/Lib/site-packages/piper_tts/espeak-ng-data'}});let win;
 child.stderr.on('data',x=>process.stderr.write(x));
 try{
  const info=await new Promise((resolve,reject)=>{let text='';const timer=setTimeout(()=>reject(Error('voice fixture timed out')),20000);child.stdout.on('data',x=>{text+=x;if(text.includes('\n')){clearTimeout(timer);resolve(JSON.parse(text.split('\n')[0]));}});child.on('error',reject);child.on('exit',x=>{if(x)reject(Error('voice fixture exit '+x));});});
  win=new BrowserWindow({width:1440,height:1050,show:false,webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}});
  await win.loadURL(info.origin);win.showInactive();
  const run=code=>win.webContents.executeJavaScript(code);
  const wait=async(code)=>{for(let i=0;i<300;i++){if(await run(code))return;await new Promise(r=>setTimeout(r,50));}throw Error('Timed out: '+code);};
  const click=selector=>run(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const change=(id,value)=>run(`{const x=document.getElementById(${JSON.stringify(id)});x.value=${JSON.stringify(value)};x.dispatchEvent(new Event('change'));}`);
  await wait(`window.coachChats&&!window.coachChats.locked`);
  await run(`document.getElementById('audio').muted=true;document.querySelector('.settings-launch').click();document.querySelector('[data-settings="voice"]').click()`);
  await wait(`document.querySelector('#voice-select option[value="downloaded:en_US-norman-medium.onnx"]')`);
  await click('[data-voice-preview]');await wait(`!!document.getElementById('audio').getAttribute('src')`);
  await change('voice-select','downloaded:en_US-norman-medium.onnx');assert.equal(await run(`document.getElementById('audio').getAttribute('src')`),null);
  await wait(`!document.getElementById('voice-select').disabled&&document.querySelector('[data-voice-settings]').innerText.includes('已切换')`);
  await win.webContents.insertCSS('*,*::before,*::after{animation:none!important;transition:none!important}');await new Promise(r=>setTimeout(r,300));fs.writeFileSync(path.join(root,'outputs/ui/05-settings-voice.png'),(await win.webContents.capturePage()).toPNG());
  await change('voice-select','downloaded:broken.onnx');await wait(`!!document.querySelector('[data-voice-settings] [role="alert"]')`);assert.equal(await run(`document.getElementById('voice-select').value`),'downloaded:en_US-norman-medium.onnx');
  await run(`window.voiceOriginalFetch=window.fetch;window.fetch=async(...args)=>{const r=await window.voiceOriginalFetch(...args);if(String(args[0]).endsWith('/voices/preview')){window.previewHeld=true;await new Promise(resolve=>window.releasePreview=resolve);}return r;};void 0`);
  await click('[data-voice-preview]');await wait(`window.previewHeld===true`);await run(`showAudio(null);window.releasePreview();void 0`);
  await wait(`!document.querySelector('[data-voice-preview]').disabled`);assert.equal(await run(`document.getElementById('audio').getAttribute('src')`),null);
  await run(`window.fetch=window.voiceOriginalFetch;document.querySelector('.back').click();document.getElementById('draft').value='Delay this reply';document.getElementById('draft').dispatchEvent(new Event('input'));document.getElementById('send').click();document.querySelector('.settings-launch').click();document.querySelector('[data-settings="voice"]').click()`);
  await change('voice-select','default');await wait(`!busy&&history.length===2&&!document.getElementById('voice-select').disabled`);
  assert.equal(await run(`document.getElementById('audio').getAttribute('src')`),null,'late old turn audio must not play');
  await run(`document.getElementById('voice-dialog').showModal();liveOn=true;phaseTo('idle','Visual test; no microphone');`);
  await wait(`!!document.getElementById('live-voice-select').nextElementSibling?.classList.contains('glass-select')`);
  await click('#live-voice-select + .glass-select');
  assert.equal(await run(`document.querySelector('#voice-dialog .glass-menu').matches(':popover-open')`),true);
  assert.equal(await run(`document.querySelector('#voice-dialog .glass-menu').checkVisibility()`),true);
  const point=await run(`(()=>{const r=Array.from(document.querySelectorAll('#voice-dialog .glass-option')).find(x=>x.textContent.toLowerCase().includes('norman')).getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)};})()`);
  win.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...point});win.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...point});
  await wait(`!document.getElementById('live-voice-select').disabled&&document.getElementById('live-voice-select').value==='downloaded:en_US-norman-medium.onnx'`);assert.equal(await run('liveOn'),true);
  await run(`liveOn=false;document.getElementById('voice-dialog').close();window.coachChats.flush()`);
  await win.reload();await wait(`window.coachChats&&!window.coachChats.locked`);await run(`document.querySelector('.settings-launch').click();document.querySelector('[data-settings="voice"]').click()`);
  await wait(`document.getElementById('voice-select').value==='downloaded:en_US-norman-medium.onnx'`);
  console.log('PASS real Piper + Electron: preview, live switching, stop current audio, failed-load rollback, cancelled preview, stale turn audio suppressed, live mode retained, selection restored');
 }catch(e){console.error(e.stack);process.exitCode=1;}
 finally{win?.destroy();child.stdin.end();await new Promise(resolve=>{child.once('exit',resolve);setTimeout(()=>{child.kill();resolve();},3000);});app.exit(process.exitCode||0);}
}).catch(e=>{console.error(e);app.exit(1);});
