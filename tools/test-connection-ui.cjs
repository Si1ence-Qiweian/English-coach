const {app,BrowserWindow}=require('electron');
const {spawn}=require('node:child_process');
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
app.disableHardwareAcceleration();
app.whenReady().then(async()=>{
 const root=path.resolve(__dirname,'..');
 const child=spawn('python',['-B',path.join(__dirname,'connection-fixture.py')],{cwd:root,windowsHide:true,stdio:['pipe','pipe','pipe']});
 let win;
 try{
  const info=await new Promise((resolve,reject)=>{let text='';const timer=setTimeout(()=>reject(Error('fixture startup timed out')),15000);child.stdout.on('data',data=>{text+=data;if(text.includes('\n')){clearTimeout(timer);resolve(JSON.parse(text.split('\n')[0]));}});child.on('error',reject);child.on('exit',code=>{if(code)reject(Error('fixture exited '+code));});});
  win=new BrowserWindow({width:1440,height:1000,show:false,webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}});
  const errors=[];win.webContents.on('console-message',event=>{if(event.level==='error')errors.push(event.message);});
  await win.loadURL(info.origin);
  const run=code=>win.webContents.executeJavaScript(code);
  const wait=async(code)=>{for(let i=0;i<100;i++){if(await run(code))return;await new Promise(r=>setTimeout(r,50));}throw Error('Timed out: '+code);};
  const click=selector=>run(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const fill=(id,value)=>run(`{const x=document.getElementById(${JSON.stringify(id)});x.value=${JSON.stringify(value)};x.dispatchEvent(new Event('input',{bubbles:true}));}`);
  await wait(`window.coachChats&&!window.coachChats.locked`);
  await run(`log('learner','I would like to practise English.');log('coach','What would you like to talk about?');document.getElementById('draft').value='Keep this draft';document.querySelector('.settings-launch').click()`);
  await wait(`!document.getElementById('connection-url').disabled`);
  await click('[data-connection-action="models"]');
  await wait(`!!document.querySelector('#connection-models option[value="fixture:4b"]')`);
  await click('#connection-models + .glass-select');
  await run(`Array.from(document.querySelectorAll('.glass-option')).find(x=>x.textContent==='fixture:4b').click()`);
  assert.equal(await run(`document.getElementById('connection-model').value`),'fixture:4b');
  await click('[data-connection-action="test"]');await wait(`document.querySelector('[data-connection-root]').innerText.includes('连接成功')`);
  await win.webContents.insertCSS('*,*::before,*::after{animation:none!important;transition:none!important}');
  await new Promise(r=>setTimeout(r,350));
  fs.writeFileSync(path.join(root,'outputs/ui/03-settings-ollama.png'),(await win.webContents.capturePage()).toPNG());
  await click('[data-connection-provider="cloud"]');
  await fill('connection-url',info.base+'/v1');await fill('connection-model','fixture:4b');await fill('connection-key','ui-dummy-key-not-real');
  await click('[data-connection-action="save"]');assert.ok(await run(`document.querySelector('[role=alert]').innerText.includes('确认')`));
  await click('#connection-consent');
  // click() generates input/change for a checkbox in Chromium.
  await click('[data-connection-action="test"]');await wait(`document.querySelector('[data-connection-root]').innerText.includes('连接成功')`);
  await click('[data-connection-action="save"]');await wait(`document.querySelector('[data-connection-root]').innerText.includes('已保存；')`);
  assert.equal(await run(`document.getElementById('connection-key').value`),'');
  assert.equal(await run(`document.querySelector('.local-label').innerText`),'云端 API');
  assert.equal(await run(`JSON.stringify(localStorage).includes('ui-dummy-key-not-real')`),false);
  await new Promise(r=>setTimeout(r,350));
  fs.writeFileSync(path.join(root,'outputs/ui/04-settings-cloud.png'),(await win.webContents.capturePage()).toPNG());
  await click('.back');assert.equal(await run(`document.getElementById('draft').value`),'Keep this draft');assert.equal(await run(`history.length`),2);
  await run(`document.getElementById('voice').checked=false;document.getElementById('draft').dispatchEvent(new Event('input'));document.getElementById('send').click()`);
  await wait(`!busy&&history.length===4`);
  await click('#notes-view');await click('#review');await wait(`!busy&&document.getElementById('notes').innerText.includes('Tell me')`);
  await run(`window.coachChats.flush()`);await win.reload();await wait(`document.querySelector('.local-label').innerText==='云端 API'`);
  await click('.settings-launch');await wait(`!!document.getElementById('connection-key')`);
  assert.equal(await run(`document.getElementById('connection-key').value`),'');
  assert.ok(await run(`document.getElementById('connection-key').placeholder.includes('已安全保存')`));
  await fill('connection-url',info.base+'/invalid');await click('[data-connection-action="test"]');await wait(`document.querySelector('[role=alert]')?.innerText.includes('API Key 无效')`);
  assert.equal(errors.filter(x=>!x.includes('401')&&!x.includes('503')).length,0,errors.join('\n'));
  console.log('PASS Electron: model list, connection test, consent, encrypted save, key masking, draft/history preservation, cloud conversation/review, reload restore, error feedback');
 }catch(e){console.error(e.stack);process.exitCode=1;}
 finally{win?.destroy();child.stdin.end();await new Promise(resolve=>{child.once('exit',resolve);setTimeout(()=>{child.kill();resolve();},3000);});app.exit(process.exitCode||0);}
}).catch(e=>{console.error(e);app.exit(1);});
