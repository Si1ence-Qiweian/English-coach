'use strict';
const {app,BrowserWindow,Menu,dialog,session,ipcMain,shell}=require('electron');
const fs=require('node:fs');
const path=require('node:path');
const {resolveEngine,safeOrigin,startBackend}=require('./launcher.cjs');
// Preserve the beta.1 profile while allowing integration tests to supply isolated data.
const defaultData=path.join(app.getPath('appData'),app.getName());
if(app.getPath('userData')===defaultData)app.setPath('userData',path.join(app.getPath('appData'),'Speaking Coach'));
app.setName('Voca');
if(process.platform==='win32')app.setAppUserModelId('Si1ence.Voca');
function desktopText(chinese,english){
 try{
  if(fs.readFileSync(path.join(app.getPath('userData'),'ui-language.txt'),'utf8').trim()==='en')return english;
 }catch{}
 return chinese;
}
let win,active,quitting=false;
const lock=app.requestSingleInstanceLock();
if(!lock)app.quit();
else{
  app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.focus();}});
  app.whenReady().then(run).catch(err=>{
    if(quitting)return;
    dialog.showErrorBox(desktopText('Voca 未能启动','Voca could not start'),err.message);
    app.quit();
  });
}
function loadPath(file){
 try{return JSON.parse(fs.readFileSync(file,'utf8')).engineDir;}catch{return null;}
}
async function engineDirectory(reset=false){
 const info=path.join(app.getPath('userData'),'coach-engine.json');
 const downloads=app.getPath('downloads');
 const bundled=[path.join(__dirname,'voice-engine'),path.join(__dirname,'..','voice-engine'),path.join(__dirname,'build','voice-engine')];
 const candidates=reset?[]:[...bundled,loadPath(info),...['v0.3','v0.2','v0.1'].map(v=>path.join(downloads,'speaking-coach-win-'+v,'speaking-coach'))];
 let engine=candidates.map(p=>resolveEngine(p)).find(Boolean);
 while(!engine){
   const d=await dialog.showOpenDialog({
     title:desktopText('选择语音环境（内置环境未找到）','Choose a speech environment'),
     defaultPath:downloads,properties:['openDirectory'],
     buttonLabel:desktopText('使用此文件夹','Use this folder'),
     message:desktopText('请选择含 engine.json 的语音环境，或含 .venv 和 voices 的旧版目录。正式内置安装包无需此步骤。','Choose a speech environment with engine.json, or a legacy folder with .venv and voices.')
   });
   if(d.canceled)return null;
   engine=resolveEngine(d.filePaths[0]);
   if(!engine)await dialog.showMessageBox({type:'warning',title:desktopText('不是已配置的语音目录','Speech environment not found'),
     message:desktopText('找不到项目的 Python 或 Piper 音色。请选择以前装好语音依赖的目录，通常是旧版 speaking-coach 文件夹。','Python or Piper voice files are missing. Choose a folder that already has the speech dependencies installed.')});
 }
 try{fs.mkdirSync(path.dirname(info),{recursive:true});fs.writeFileSync(info,JSON.stringify({engineDir:engine.root},null,2));}
 catch{}
 return engine;
}
async function run(){
 const engine=await engineDirectory(process.argv.includes('--choose-engine'));
 if(!engine){app.quit();return;}
 const local=await startBackend({engine,backend:path.join(__dirname,'backend','coach.py'),model:process.env.SPEAKING_COACH_MODEL||'qwen3:8b',configDir:app.getPath('userData')});
 if(quitting){local.child.stdin.end();return;}
 active=local;
 const ses=session.fromPartition('speaking-coach-local');
 win=new BrowserWindow({
   width:1080,height:760,minWidth:500,minHeight:460,show:false,title:'Voca',icon:path.join(__dirname,'assets','voca.ico'),
   autoHideMenuBar:true,backgroundColor:'#10151f',
   frame:false,
   webPreferences:{session:ses,preload:path.join(__dirname,'preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,webviewTag:false},
 });
 const own=(wc,origin)=>wc?.id===win?.webContents.id&&safeOrigin(origin,local.origin);
 ses.setPermissionCheckHandler((wc,perm,origin,details)=>perm==='media'&&own(wc,origin)&&details?.mediaType!=='video');
 ses.setPermissionRequestHandler((wc,perm,callback,details)=>{
  const types=details.mediaTypes;
  callback(perm==='media'&&own(wc,details.requestingUrl||wc?.getURL())&&details.isMainFrame!==false&&Array.isArray(types)&&types.length===1&&types[0]==='audio');
 });
 ses.setDisplayMediaRequestHandler((_request,callback)=>callback({}));
 win.webContents.on('will-navigate',(event,url)=>{if(!safeOrigin(url,local.origin))event.preventDefault();});
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 win.webContents.on('will-prevent-unload',event=>{
   const choice=dialog.showMessageBoxSync(win,{type:'question',buttons:[desktopText('继续等待保存','Wait for save'),desktopText('仍然退出','Quit anyway')],
     defaultId:0,cancelId:0,message:desktopText('聊天仍有未保存的更改。','Your chat has unsaved changes.'),detail:desktopText('请等待保存完成后再关闭。若选择仍然退出，最近的更改可能丢失。','Wait for saving to finish. If you quit now, recent changes may be lost.')});
   if(choice===1)event.preventDefault();
 });
 win.webContents.on('will-attach-webview',event=>event.preventDefault());
 win.once('ready-to-show',()=>win?.show());
 win.on('closed',()=>{win=null;});
 local.child.once('exit',()=>{
   if(!quitting){dialog.showErrorBox(desktopText('语音服务已退出','The speech service stopped'),desktopText('请重新打开桌面陪练；如果仍无法启动，检查原项目的 Python 环境。','Reopen Voca. If it still cannot start, check the Python speech environment.'));app.quit();}
 });
 const fromMain=event=>event.sender===win?.webContents&&event.senderFrame===win.webContents.mainFrame&&safeOrigin(event.senderFrame.url,local.origin);
 ipcMain.handle('coach:open-source',async(event,url)=>{
  if(!fromMain(event)||typeof url!=='string'||url.length>2048)return false;
  try{const link=new URL(url);if(link.origin!=='https://piperhub.org'||!/^\/model\/[a-z0-9_-]+\/$/.test(link.pathname)||link.search||link.hash)return false;await shell.openExternal(link.href);return true;}catch{return false;}
 });
 const windowState=()=>({maximized:win.isMaximized(),fullscreen:win.isFullScreen()});
 ipcMain.handle('coach:window-state',event=>fromMain(event)?windowState():null);
 for(const event of ['maximize','unmaximize','enter-full-screen','leave-full-screen'])
  win.on(event,()=>win?.webContents.send('coach:window-state',windowState()));
 let choosingEngine=false;
 ipcMain.on('coach:desktop',async(event,action)=>{
  if(!fromMain(event))return;
  if(action==='close')win.close();
  if(action==='minimize')win.minimize();
  if(action==='maximize'){if(win.isFullScreen())win.setFullScreen(false);else if(win.isMaximized())win.unmaximize();else win.maximize();}
  if(action==='fullscreen')win.setFullScreen(!win.isFullScreen());
  if(action==='reload')win.reload();
  if(action==='choose-engine'&&!choosingEngine){
   choosingEngine=true;
   try{
     const d=await dialog.showMessageBox(win,{type:'question',buttons:[desktopText('取消','Cancel'),desktopText('重启并选择','Restart and choose')],defaultId:1,cancelId:0,
       message:desktopText('将关闭当前练习并重新选择语音环境。继续吗？','Restart Voca to choose a different speech environment?')});
     if(d.response===1){app.relaunch({args:[...process.argv.slice(1).filter(a=>a!=='--choose-engine'),'--choose-engine']});app.quit();}
   }finally{choosingEngine=false;}
  }
 });
 win.webContents.on('before-input-event',(event,input)=>{
  if(input.type==='keyDown'&&(input.control||input.meta)&&input.key.toLowerCase()==='r'){event.preventDefault();win.reload();}
  if(input.type==='keyDown'&&input.key==='F11'){event.preventDefault();win.setFullScreen(!win.isFullScreen());}
 });
 Menu.setApplicationMenu(null);
 await win.loadURL(local.origin+'/');
}
app.on('will-quit',()=>{
 quitting=true;
 const child=active?.child;
 if(child){child.stdin.end();const timer=setTimeout(()=>{if(child.exitCode===null)child.kill();},1500);timer.unref();}
});
app.on('window-all-closed',()=>app.quit());
