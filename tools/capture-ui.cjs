// Render the real client in the installed Electron runtime, without voice/model dependencies.
const {app,BrowserWindow}=require('electron');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),out=path.join(root,'outputs/ui');
app.disableHardwareAcceleration();
app.whenReady().then(async()=>{
 let preview={id:'preview',history:[],scenario:'',draft:'',notes:'',view:'conversation',revision:0,archived:false};
 const server=http.createServer((req,res)=>{
  if(req.url==='/voca.png'){res.setHeader('Content-Type','image/png');res.end(fs.readFileSync(path.join(root,'assets/voca.png')));return;}
  if(req.url==='/api/participants/get'){res.setHeader('Content-Type','application/json');res.end('{}');return;}
  if(req.url.startsWith('/api/chats/')){
   let body='';req.on('data',x=>body+=x);req.on('end',()=>{const input=JSON.parse(body||'{}');
    if(req.url.endsWith('/save'))preview={...preview,...input,revision:preview.revision+1};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({chat:preview,chats:[{id:'preview',title:'未命名练习',archived:false,messages:0,updated:new Date().toISOString()}]}));});return;
  }
  if(req.url==='/api/voices/list'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({voices:[],selected:'default',revision:0}));return;}
  if(req.url==='/api/voices/market-catalog'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({items:[{id:'alan-english-gb-low',name:'Alan · English (GB)',author:'rhasspy',language:'en',quality:'low',license:'MIT（目录标注）',speakers:1,installed:false,reason:'',source:'https://piperhub.org/model/alan-english-gb-low/',repo:'rhasspy/piper-voices',voice_id:'downloaded:market/alan-english-gb-low/model.onnx'},{id:'norman-english-us-medium',name:'Norman · English (US)',author:'rhasspy',language:'en',quality:'medium',license:'请查看原始模型说明',speakers:1,installed:false,reason:'',source:'https://piperhub.org/model/norman-english-us-medium/',repo:'rhasspy/piper-voices',voice_id:'downloaded:market/norman-english-us-medium/model.onnx'}]}));return;}
  if(req.url==='/api/voices/market-status'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({jobs:[]}));return;}
  if(req.url==='/api/connection/get'){
   res.setHeader('Content-Type','application/json');res.end(JSON.stringify({provider:'ollama',profiles:{ollama:{base_url:'http://127.0.0.1:11434',model:'qwen3:8b'},cloud:{base_url:'',model:'',response_mode:'json_object'}}}));return;
  }
  if(req.url==='/api/connection/health'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({ok:true,provider:'ollama',model:'qwen3:8b',message:'已连接，模型可正常回复。'}));return;}
  const name={'/':'index.html','/ui.css':'ui.css','/ui.js':'ui.js','/locale.js':'locale.js','/connection-ui.js':'connection-ui.js','/chat-ui.js':'chat-ui.js','/voice-ui.js':'voice-ui.js','/market-ui.js':'market-ui.js'}[req.url];
  if(!name){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',name.endsWith('.css')?'text/css':name.endsWith('.js')?'text/javascript':'text/html; charset=utf-8');res.end(fs.readFileSync(path.join(root,'backend',name)));
 });await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const {ipcMain}=require('electron');ipcMain.handle('coach:window-state',()=>({maximized:false,fullscreen:false}));
 const win=new BrowserWindow({width:1440,height:1000,show:false,frame:false,webPreferences:{preload:path.join(root,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}});
 const errors=[];win.webContents.on('console-message',event=>{if(event.level==='error')errors.push(event.message);});
 await win.loadURL('http://127.0.0.1:'+server.address().port);
 win.showInactive();
 const run=code=>win.webContents.executeJavaScript(code);
 for(let i=0;i<100&&await run(`!window.coachChats||window.coachChats.locked`);i++)await new Promise(r=>setTimeout(r,40));
 await win.webContents.insertCSS('*,*::before,*::after{animation:none!important;transition:none!important}');
 const shot=async(name)=>{await new Promise(r=>setTimeout(r,450));fs.writeFileSync(path.join(out,name+'.png'),(await win.webContents.capturePage()).toPNG());};
 try{
  await run(`document.body.dataset.theme='dark';`);await shot('01-conversation');
  await run(`document.querySelector('.app-menu-trigger').click()`);await shot('16-desktop-menu');
  await run(`document.getElementById('desktop-menu').hidePopover()`);
  await run(`document.getElementById('notes-view').click()`);await shot('02-review');
  await run(`document.querySelector('.settings-launch').click()`);
  for(const [key,name] of [['connection','03-settings-ollama'],['voice','05-settings-voice'],['market','06-voice-market'],['appearance','07-settings-appearance'],['language','09-settings-language'],['archive','10-settings-archive'],['about','11-settings-about']]){
   await run(`document.querySelector('[data-settings="${key}"]').click()`);assert.ok(await run(`document.querySelector('.settings-content').innerText.length>100`));await shot(name);
   if(key==='connection'){await run(`document.querySelector('[data-connection-provider="cloud"]').click()`);await shot('04-settings-cloud');}
   if(key==='appearance'){
    win.show();win.focus();
    await new Promise(r=>setTimeout(r,150));
    await run(`document.getElementById('font-size').nextElementSibling.click()`);await shot('14-glass-dropdown');
    assert.equal(await run(`document.querySelector('.glass-menu[role="listbox"]').matches(':popover-open')`),true);
    await run(`document.querySelector('.glass-option:last-child').click()`);
    assert.equal(await run(`document.getElementById('font-size').value`),'17');
    assert.equal(await run(`document.querySelector('.composer textarea').style.fontSize`),'17px');
    await new Promise(r=>setTimeout(r,160));
    await run(`document.getElementById('font-size').nextElementSibling.click()`);
    await win.webContents.sendInputEvent({type:'keyDown',keyCode:'Home'});
    await win.webContents.sendInputEvent({type:'keyUp',keyCode:'Home'});
    await new Promise(r=>setTimeout(r,40));
    await win.webContents.sendInputEvent({type:'keyDown',keyCode:'Return'});
    await win.webContents.sendInputEvent({type:'keyUp',keyCode:'Return'});
    await new Promise(r=>setTimeout(r,40));
    assert.equal(await run(`document.getElementById('font-size').value`),'14');
    await run(`document.getElementById('font-size').value='15';document.getElementById('font-size').dispatchEvent(new Event('change'));document.querySelector('[data-theme-choice="light"]').click()`);assert.equal(await run(`document.body.dataset.theme`),'light');await shot('08-settings-light');await run(`document.querySelector('[data-theme-choice="dark"]').click()`);
   }
  }
  await run(`document.querySelector('.back').click();document.getElementById('conversation-view').click();setVoiceStage(true);document.getElementById('orb').dataset.phase='idle';document.getElementById('voice-title').textContent='轮到你了';document.getElementById('voice-description').textContent='直接开口即可。停顿会自动发送，开口可打断。'`);await shot('12-live-particles');
  await run(`setVoiceStage(false);document.getElementById('draft').value='Draft retained';document.querySelector('.settings-launch').click();document.querySelector('.back').click()`);assert.equal(await run(`document.getElementById('draft').value`),'Draft retained');
  win.setContentSize(540,820);await run(`document.querySelector('.settings-launch').click();document.querySelector('[data-settings="appearance"]').click()`);await shot('13-compact-settings');
  assert.equal(await run(`document.querySelector('.settings-content').scrollWidth>document.querySelector('.settings-content').clientWidth`),false,'settings must not overflow horizontally');
  const key=async(keyCode,modifiers=[])=>{win.webContents.sendInputEvent({type:'keyDown',keyCode,modifiers});if(keyCode==='Return')win.webContents.sendInputEvent({type:'char',keyCode:'\r',modifiers});win.webContents.sendInputEvent({type:'keyUp',keyCode,modifiers});await new Promise(r=>setTimeout(r,60));};
  // Escape removes one visible layer even when focus is outside the settings page.
  await run(`document.getElementById('font-size').nextElementSibling.click()`);await key('Escape');
  assert.equal(await run(`document.querySelector('.settings-page').hidden`),false);
  assert.equal(await run(`document.getElementById('font-size').nextElementSibling.getAttribute('aria-expanded')`),'false');
  await key('Escape');assert.equal(await run(`document.querySelector('.settings-page').hidden`),true);
  for(const section of ['connection','voice','market','appearance','language','archive','about']){
   await run(`document.querySelector('.settings-launch').click();document.querySelector('[data-settings="${section}"]').click();document.querySelector('.app-menu-trigger').focus()`);
   await key('Escape');assert.equal(await run(`document.querySelector('.settings-page').hidden`),true,section+' Escape returns to practice');
  }
  await run(`document.querySelector('.settings-launch').click();document.querySelector('.app-menu-trigger').click()`);await key('Escape');
  assert.equal(await run(`document.getElementById('desktop-menu').matches(':popover-open')`),false);
  assert.equal(await run(`document.querySelector('.settings-page').hidden`),false);await key('Escape');
  await run(`document.getElementById('notes-view').click()`);await key('Escape');assert.equal(await run(`document.getElementById('notes-panel').hidden`),true);
  await run(`setVoiceStage(true);const select=document.createElement('select');select.id='escape-test-select';select.innerHTML='<option>A</option><option>B</option>';document.querySelector('.voice-footer').append(select);`);
  await new Promise(r=>setTimeout(r,30));await run(`document.getElementById('escape-test-select').nextElementSibling.click()`);await key('Escape');
  assert.equal(await run(`!document.getElementById('voice-stage').hidden`),true);await key('Escape');assert.equal(await run(`!document.getElementById('voice-stage').hidden`),false);
  // Real browser keyboard events verify native newline insertion and actual send behavior.
  await run(`window.keyboardTurns=0;window.keyboardFetch=window.fetch;window.fetch=(url,...args)=>String(url).endsWith('/api/turn')?(window.keyboardTurns++,Promise.resolve(new Response(JSON.stringify({reply:'Keyboard reply',audio:null}),{status:200,headers:{'Content-Type':'application/json'}}))):window.keyboardFetch(url,...args);document.getElementById('voice').checked=false;document.getElementById('draft').value='Line one';document.getElementById('draft').dispatchEvent(new Event('input'));document.getElementById('draft').focus()`);
  await key('Return',['shift']);await win.webContents.insertText('Line two');
  assert.equal(await run(`document.getElementById('draft').value`),'Line one\nLine two');assert.equal(await run('window.keyboardTurns'),0);
  await run(`document.getElementById('draft').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true,cancelable:true}))`);assert.equal(await run('window.keyboardTurns'),0);
  await key('Return');for(let i=0;i<100&&await run('busy');i++)await new Promise(r=>setTimeout(r,20));
  assert.equal(await run('window.keyboardTurns'),1);assert.equal(await run('history[0].text'),'Line one\nLine two');
  await run(`document.getElementById('draft').value='Do not repeat';document.getElementById('draft').dispatchEvent(new Event('input'));document.getElementById('draft').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',repeat:true,bubbles:true,cancelable:true}));busy=true;controls();`);
  await key('Return');assert.equal(await run('window.keyboardTurns'),1);assert.equal(await run(`document.getElementById('draft').value`),'Do not repeat');
  await run(`busy=false;controls();window.fetch=window.keyboardFetch;document.getElementById('draft').value='';document.getElementById('draft').dispatchEvent(new Event('input'));void window.coachChats.flush()`);
  // Navigation state changes immediately; obsolete visual layers never win a rapid switch.
  await run(`document.querySelector('.settings-launch').click();document.querySelector('[data-settings="appearance"]').click()`);
  assert.ok(await run(`!!document.querySelector('[data-transition-snapshot]')||matchMedia('(prefers-reduced-motion:reduce)').matches`));
  if(!await run(`matchMedia('(prefers-reduced-motion:reduce)').matches`)){
   const phases=await run(`(()=>{const old=document.querySelector('[data-transition-snapshot]'),next=document.querySelector('.settings-page .settings-content'),a=old.getAnimations()[0],b=next.getAnimations()[0];a.pause();b.pause();const samples=[75,150,225].map(t=>{a.currentTime=t;b.currentTime=t;return {old:Number(getComputedStyle(old).opacity),next:Number(getComputedStyle(next).opacity)};});a.play();b.play();return samples;})()`);
   assert.ok(phases[0].old>0);assert.equal(phases[0].next,0,'new content must stay invisible during fade-out');
   assert.equal(phases[1].old,0);assert.equal(phases[1].next,0,'old content must disappear before fade-in starts');
   assert.equal(phases[2].old,0);assert.ok(phases[2].next>0,'only the new content may appear during fade-in');
  }
  await run(`document.querySelector('[data-settings="voice"]').click();document.querySelector('[data-settings="about"]').click()`);
  assert.ok(await run(`document.querySelector('.settings-content .about-mark')`));
  assert.ok(await run(`document.querySelectorAll('[data-transition-snapshot]').length<=1`));
  await run(`document.querySelector('.back').click()`);assert.equal(await run(`document.querySelectorAll('[data-transition-snapshot]').length`),0);
  await run(`document.getElementById('notes-view').click();document.getElementById('conversation-view').click();document.getElementById('notes-view').click()`);
  assert.equal(await run(`document.getElementById('notes-panel').hidden`),false);
   await run(`Promise.allSettled([...document.querySelectorAll('[data-transition-snapshot],#notes-panel')].flatMap(x=>x.getAnimations().map(a=>a.finished))).then(()=>undefined)`);assert.equal(await run(`document.querySelectorAll('[data-transition-snapshot]').length`),0);
  await run(`document.body.classList.add('reduce-motion');document.getElementById('conversation-view').click();document.querySelector('.settings-launch').click();document.querySelector('[data-settings="voice"]').click()`);
  assert.equal(await run(`document.querySelectorAll('[data-transition-snapshot]').length`),0);
  await run(`document.querySelector('.back').click();document.body.classList.remove('reduce-motion')`);
  if(errors.length)throw new Error(errors.join('\n'));
  fs.writeFileSync(path.join(out,'checks.json'),JSON.stringify({screenshots:15,checks:['all setting sections render','theme switches','draft retained','glass dropdown pointer and keyboard selection updates native settings','compact settings do not overflow','Enter sends; Shift+Enter inserts newline','IME confirmation, held Enter and busy state do not send','Escape returns one level through all settings, menus, review and voice dialog','no renderer console errors'],microphone:'not opened; live screenshot is a visual state preview'},null,2));
  console.log('UI checks passed: keyboard shortcuts, layered Escape, tab fades, rapid switching, interrupted animation cleanup, reduced motion; 15 screenshots saved to '+out);
 }finally{win.destroy();server.close();app.quit();}
}).catch(e=>{console.error(e);app.exit(1);});
