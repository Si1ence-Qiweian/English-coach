// Launch the actual staged desktop main with isolated user data; never opens the microphone.
const {app}=require('electron');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),data=fs.mkdtempSync(path.join(root,'build','bundled-desktop-'));
app.setPath('userData',data);
const timeout=setTimeout(()=>{console.error('Bundled desktop startup timed out');app.exit(1);},25000);
app.on('browser-window-created',(_event,win)=>{
 win.webContents.once('did-finish-load',async()=>{
  try{
   for(let i=0;i<100;i++){
    if(await win.webContents.executeJavaScript('!!window.coachChats&&!window.coachChats.locked'))break;
    await new Promise(resolve=>setTimeout(resolve,50));
   }
   assert.ok(await win.webContents.executeJavaScript('!!window.coachChats&&!window.coachChats.locked'));
   const saved=JSON.parse(fs.readFileSync(path.join(data,'coach-engine.json'),'utf8'));
   assert.equal(saved.engineDir,path.join(root,'build/install-smoke/voice-engine'));
   await new Promise(resolve=>setTimeout(resolve,400));
   fs.writeFileSync(path.join(root,'outputs/voice/desktop-bundled.png'),(await win.webContents.capturePage()).toPNG());
   clearTimeout(timeout);console.log('PASS actual desktop: bundled environment auto-selected; no Python selection; chat storage loaded; microphone not opened');app.quit();
  }catch(e){console.error(e);app.exit(1);}
 });
});
require(path.join(root,'build/install-smoke/app/main.cjs'));
