// Render the real client in the installed Electron runtime, without voice/model dependencies.
const {app,BrowserWindow}=require('electron');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),out=path.join(root,'outputs/ui');
app.disableHardwareAcceleration();
app.whenReady().then(async()=>{
 let preview={id:'preview',history:[],scenario:'',draft:'',notes:'',view:'conversation',revision:0,archived:false};
 const server=http.createServer((req,res)=>{
  if(req.url.startsWith('/api/chats/')){
   let body='';req.on('data',x=>body+=x);req.on('end',()=>{const input=JSON.parse(body||'{}');
    if(req.url.endsWith('/save'))preview={...preview,...input,revision:preview.revision+1};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({chat:preview,chats:[{id:'preview',title:'未命名练习',archived:false,messages:0,updated:new Date().toISOString()}]}));});return;
  }
  if(req.url==='/api/voices/list'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({voices:[],selected:'default',revision:0}));return;}
  if(req.url==='/api/connection/get'){
   res.setHeader('Content-Type','application/json');res.end(JSON.stringify({provider:'ollama',profiles:{ollama:{base_url:'http://127.0.0.1:11434',model:'qwen3:8b'},cloud:{base_url:'',model:'',response_mode:'json_object'}}}));return;
  }
  const name={'/':'index.html','/ui.css':'ui.css','/ui.js':'ui.js','/connection-ui.js':'connection-ui.js','/chat-ui.js':'chat-ui.js','/voice-ui.js':'voice-ui.js'}[req.url];
  if(!name){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',name.endsWith('.css')?'text/css':name.endsWith('.js')?'text/javascript':'text/html; charset=utf-8');res.end(fs.readFileSync(path.join(root,'backend',name)));
 });await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const win=new BrowserWindow({width:1440,height:1000,show:false,webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}});
 const errors=[];win.webContents.on('console-message',event=>{if(event.level==='error')errors.push(event.message);});
 await win.loadURL('http://127.0.0.1:'+server.address().port);
 win.showInactive();
 const run=code=>win.webContents.executeJavaScript(code);
 for(let i=0;i<100&&await run(`!window.coachChats||window.coachChats.locked`);i++)await new Promise(r=>setTimeout(r,40));
 await win.webContents.insertCSS('*,*::before,*::after{animation:none!important;transition:none!important}');
 const shot=async(name)=>{await new Promise(r=>setTimeout(r,350));fs.writeFileSync(path.join(out,name+'.png'),(await win.webContents.capturePage()).toPNG());};
 try{
  await run(`document.body.dataset.theme='dark';`);await shot('01-conversation');
  await run(`document.getElementById('notes-view').click()`);await shot('02-review');
  await run(`document.querySelector('.settings-launch').click()`);
  for(const [key,name] of [['connection','03-settings-ollama'],['voice','05-settings-voice'],['market','06-voice-market'],['appearance','07-settings-appearance'],['language','09-settings-language'],['archive','10-settings-archive'],['about','11-settings-about']]){
   await run(`document.querySelector('[data-settings="${key}"]').click()`);assert.ok(await run(`document.querySelector('.settings-content').innerText.length>100`));await shot(name);
   if(key==='connection'){await run(`document.querySelector('[data-connection-provider="cloud"]').click()`);await shot('04-settings-cloud');}
   if(key==='appearance'){await run(`document.querySelector('[data-theme-choice="light"]').click()`);assert.equal(await run(`document.body.dataset.theme`),'light');await shot('08-settings-light');await run(`document.querySelector('[data-theme-choice="dark"]').click()`);}
  }
  await run(`document.querySelector('.back').click();document.getElementById('conversation-view').click();document.getElementById('voice-dialog').showModal();document.getElementById('orb').dataset.phase='idle';document.getElementById('voice-title').textContent='轮到你了';document.getElementById('voice-description').textContent='直接开口即可。停顿会自动发送，开口可打断。'`);await shot('12-live-particles');
  await run(`document.getElementById('voice-dialog').close();document.getElementById('draft').value='Draft retained';document.querySelector('.settings-launch').click();document.querySelector('.back').click()`);assert.equal(await run(`document.getElementById('draft').value`),'Draft retained');
  win.setContentSize(540,820);await run(`document.querySelector('.settings-launch').click();document.querySelector('[data-settings="appearance"]').click()`);await shot('13-compact-settings');
  assert.equal(await run(`document.querySelector('.settings-content').scrollWidth>document.querySelector('.settings-content').clientWidth`),false,'settings must not overflow horizontally');
  if(errors.length)throw new Error(errors.join('\n'));
  fs.writeFileSync(path.join(out,'checks.json'),JSON.stringify({screenshots:13,checks:['all setting sections render','theme switches','draft retained','compact settings do not overflow','no renderer console errors'],microphone:'not opened; live screenshot is a visual state preview'},null,2));
  console.log('UI checks passed; 13 screenshots saved to '+out);
 }finally{win.destroy();server.close();app.quit();}
}).catch(e=>{console.error(e);app.exit(1);});
