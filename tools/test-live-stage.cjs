'use strict';
const {app,BrowserWindow}=require('electron');
const {spawn}=require('node:child_process');
const path=require('node:path'),assert=require('node:assert/strict');
app.disableHardwareAcceleration();
app.whenReady().then(async()=>{
 const root=path.resolve(__dirname,'..');
 const child=spawn('python',['-B',path.join(__dirname,'connection-fixture.py')],{cwd:root,windowsHide:true,stdio:['pipe','pipe','pipe']});let win,failed=false;
 try{
  const info=await new Promise((resolve,reject)=>{let text='';const timer=setTimeout(()=>reject(Error('fixture timed out')),15000);child.stdout.on('data',x=>{text+=x;if(text.includes('\n')){clearTimeout(timer);resolve(JSON.parse(text.split('\n')[0]));}});child.on('error',reject);});
  win=new BrowserWindow({width:1280,height:900,show:false,frame:false,webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}});
  await win.loadURL(info.origin);const run=x=>win.webContents.executeJavaScript(x);
  for(let i=0;i<150;i++){if(await run('window.coachChats&&!window.coachChats.locked'))break;await new Promise(r=>setTimeout(r,30));}
  await run(`setVoiceStage(true);phaseTo('idle','UI state check, microphone not opened')`);await new Promise(r=>setTimeout(r,400));
  await run(`document.getElementById('voice-stage').getAnimations().forEach(a=>a.finish());void 0`);
  assert.equal(await run(`document.querySelectorAll('dialog').length`),0);
  assert.equal(await run(`document.getElementById('voice-stage').parentElement.id`),'conversation-viewport');
  assert.ok(await run(`document.body.classList.contains('voice-active')&&document.getElementById('conversation-panel').inert&&document.getElementById('sidebar').inert`));
  assert.ok(await run(`(()=>{const orb=document.getElementById('orb').getBoundingClientRect(),area=document.getElementById('conversation-viewport').getBoundingClientRect();return Math.abs(orb.left+orb.width/2-area.left-area.width/2)<2&&orb.top>=area.top&&orb.bottom<=area.bottom;})()`));
  assert.ok(await run(`getComputedStyle(document.getElementById('shell'),'::after').animationName.includes('live-edge-flow')`));
  // Hidden Windows renderers may keep CSS transition clocks at zero; inspect the endpoint.
  await run(`document.getElementById('conversation-panel').getAnimations().forEach(a=>a.finish());void 0`);
  const dim=await run(`({opacity:getComputedStyle(document.getElementById('conversation-panel')).opacity,animations:document.getElementById('conversation-panel').getAnimations().map(a=>({state:a.playState,time:a.currentTime,frames:a.effect.getKeyframes()})),classes:document.body.className})`);
  assert.ok(Number(dim.opacity)<.2,JSON.stringify(dim));
  assert.ok(await run(`document.getElementById('voice-stage').getBoundingClientRect().bottom<=document.querySelector('.composer-zone').getBoundingClientRect().top+1`));
  await run(`document.body.classList.add('reduce-motion')`);assert.equal(await run(`getComputedStyle(document.getElementById('shell'),'::after').animationName`),'none');
  assert.ok(await run(`document.getElementById('live').hidden && !document.querySelector('#voice-stage select,#close-voice,#end-voice')`));
  win.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'});win.webContents.sendInputEvent({type:'keyUp',keyCode:'Escape'});await new Promise(r=>setTimeout(r,60));
  assert.ok(await run(`document.getElementById('voice-stage').hidden&&!document.body.classList.contains('voice-active')&&!document.getElementById('conversation-panel').inert&&!document.getElementById('sidebar').inert`));
  win.setContentSize(500,600);await run(`setVoiceStage(true)`);
  assert.ok(await run(`document.getElementById('voice-exit-hint').getBoundingClientRect().right<=innerWidth`));
  win.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'});win.webContents.sendInputEvent({type:'keyUp',keyCode:'Escape'});await new Promise(r=>setTimeout(r,60));
  assert.equal(await run(`document.getElementById('voice-stage').hidden`),true);
  console.log('PASS inline voice stage: no dialog, centered ring, dimming, animated frame, composer accessible, reduced motion, restore, compact layout, Escape; microphone not opened');
 }catch(error){console.error(error.stack);failed=true;}
 finally{win?.destroy();child.stdin.end();await new Promise(resolve=>{child.once('exit',resolve);setTimeout(()=>{child.kill();resolve();},2000);});app.exit(failed?1:0);}
}).catch(error=>{console.error(error);app.exit(1);});
