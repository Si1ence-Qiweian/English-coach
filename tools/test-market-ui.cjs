'use strict';
const {app,BrowserWindow}=require('electron');
const {spawn}=require('node:child_process');
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
app.disableHardwareAcceleration();
app.whenReady().then(async()=>{
 const root=path.resolve(__dirname,'..'),engine=path.join(root,'build/voice-engine');
 const child=spawn(path.join(engine,'python/python.exe'),['-B','-u',path.join(__dirname,'market-fixture.py'),'--engine',engine],{cwd:engine,windowsHide:true,stdio:['pipe','pipe','pipe'],env:{...process.env,COACH_ESPEAK_DATA:'python/Lib/site-packages/piper_tts/espeak-ng-data',HF_HUB_OFFLINE:'1'}});
 child.stderr.on('data',x=>process.stderr.write(x));let win,failed=false;
 try{
  const info=await new Promise((resolve,reject)=>{let text='';const timer=setTimeout(()=>reject(Error('fixture startup timed out')),25000);child.stdout.on('data',x=>{text+=x;if(text.includes('\n')){clearTimeout(timer);resolve(JSON.parse(text.split('\n')[0]));}});child.on('error',reject);child.on('exit',code=>{if(code)reject(Error('fixture failed '+code));});});
  win=new BrowserWindow({width:1320,height:960,show:false,frame:false,webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}});
  await win.loadURL(info.origin);win.showInactive();
  const run=code=>win.webContents.executeJavaScript(code);
  const wait=async code=>{for(let i=0;i<400;i++){if(await run(code))return;await new Promise(r=>setTimeout(r,40));}throw Error('Timed out: '+code);};
  const click=selector=>run(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const card='[data-market-id="norman-market-test"]';
  await wait('window.coachChats&&!window.coachChats.locked');
  await run(`document.getElementById('audio').muted=true;document.getElementById('draft').value='Keep my draft';document.getElementById('draft').dispatchEvent(new Event('input'));document.querySelector('.settings-launch').click();document.querySelector('[data-settings="market"]').click()`);
  await wait(`!!document.querySelector('${card} [data-market-action="download"]')`);
  assert.equal(await run(`document.querySelector('[data-market-id="incompatible-test"] [data-market-action="download"]').disabled`),true);
  assert.equal(await run(`!!document.querySelector('[data-market-id="french-test"]')`),false);
  await run(`document.getElementById('market-search').value='Norman';document.getElementById('market-search').dispatchEvent(new Event('input'))`);
  assert.equal(await run(`document.querySelectorAll('.market-list article').length`),1);
  await click(card+' [data-market-action="sample"]');await wait(`!!document.getElementById('audio').getAttribute('src')`);
  assert.equal(await run('window.coachVoices.selected'),'default');
  await click(card+' [data-market-action="download"]');await wait(`!!document.querySelector('${card} [data-market-action="cancel"]')`);
  await click(card+' [data-market-action="cancel"]');await wait(`!!document.querySelector('${card} [data-market-action="download"]:not(:disabled)')`);
  assert.equal(await run(`!!document.querySelector('${card} [data-market-action="apply"]')`),false);
  await click(card+' [data-market-action="download"]');await wait(`!!document.querySelector('${card} [data-market-action="apply"]')`);
  assert.equal(await run('window.coachVoices.selected'),'default','download must not switch the current voice');
  await click(card+' [data-market-action="apply"]');await wait(`window.coachVoices.selected==='downloaded:market/norman-market-test/model.onnx'`);
  assert.equal(await run(`document.getElementById('draft').value`),'Keep my draft');
  await click('[data-market-tab="installed"]');assert.equal(await run(`document.querySelectorAll('.settings-page .market-list article').length`),1);
  await new Promise(r=>setTimeout(r,450));fs.writeFileSync(path.join(root,'outputs/ui/17-market-installed.png'),(await win.webContents.capturePage()).toPNG());
  await run(`window.marketFetch=window.fetch;window.fetch=async(...args)=>{const value=await window.marketFetch(...args);if(String(args[0]).endsWith('/market-sample')){window.sampleHeld=true;await new Promise(resolve=>window.releaseSample=resolve);}return value;};void 0`);
  await click(card+' [data-market-action="sample"]');await wait('window.sampleHeld===true');
  await run(`document.querySelector('[data-settings="about"]').click();window.releaseSample();void 0`);await new Promise(r=>setTimeout(r,300));
  assert.equal(await run(`document.getElementById('audio').getAttribute('src')`),null,'late preview must not play after leaving the market');
  await run(`window.fetch=window.marketFetch;window.coachVoices.select('default');void 0`);await wait(`window.coachVoices.selected==='default'`);
  await click('[data-settings="market"]');await run(`void(window.confirm=()=>false)`);await click(card+' [data-market-action="delete"]');assert.ok(await run(`!!document.querySelector('${card}')`));
  await run(`void(window.confirm=()=>true)`);await click(card+' [data-market-action="delete"]');await wait(`!document.querySelector('${card}')`);
  console.log('PASS market + real Piper: search, language filter, compatibility, sample, cancel/retry, atomic install, explicit switch, draft retention, installed filter, stale sample suppression, confirmed delete');
 }catch(error){console.error(error.stack);failed=true;}
 finally{win?.destroy();child.stdin.end();await new Promise(resolve=>{child.once('exit',resolve);setTimeout(()=>{child.kill();resolve();},3000);});app.exit(failed?1:0);}
}).catch(error=>{console.error(error);app.exit(1);});
