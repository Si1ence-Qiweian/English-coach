// Exercise the actual desktop entry point with disposable settings, without opening the mic.
'use strict';
const {app,Menu}=require('electron');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const appArg=process.argv.indexOf('--app-dir');const appRoot=appArg>=0?path.resolve(process.argv[appArg+1]):root;
fs.mkdirSync(path.join(root,'build'),{recursive:true});
app.setPath('userData',fs.mkdtempSync(path.join(root,'build','desktop-ui-')));
const timeout=setTimeout(()=>{console.error('Desktop UI check timed out');app.exit(1);},45000);
app.on('browser-window-created',(_event,win)=>{
 win.webContents.once('did-finish-load',async()=>{
  const run=code=>win.webContents.executeJavaScript(code);
  const wait=async check=>{for(let i=0;i<100;i++){if(await check())return;await new Promise(r=>setTimeout(r,30));}throw Error('Window action timed out');};
  try{
   for(let i=0;i<200;i++){if(await run('!!window.coachChats&&!window.coachChats.locked'))break;await new Promise(r=>setTimeout(r,50));}
   assert.ok(await run('!!window.coachChats&&!window.coachChats.locked'));
   assert.equal(app.getName(),'Voca');assert.equal(win.webContents.getTitle(),'Voca');
   assert.equal(await run(`document.querySelector('.brand-icon').naturalWidth>0`),true);
   assert.equal(Menu.getApplicationMenu(),null);
   assert.equal(await run('typeof window.require'),'undefined');
   assert.equal(await run('typeof window.coachDesktop.action'),'function');
   assert.equal(await run(`window.coachDesktop.openSource('file:///C:/Windows')`),false);
   assert.equal(await run(`window.coachDesktop.openSource('https://piperhub.org.evil.test/model/test/')`),false);
   assert.equal(await run(`getComputedStyle(document.querySelector('.toolbar')).webkitAppRegion`),'drag');
   assert.equal(await run(`getComputedStyle(document.querySelector('.app-menu-trigger')).webkitAppRegion`),'no-drag');
   assert.ok(await run(`parseFloat(getComputedStyle(document.querySelector('.toolbar-title')).fontSize)>=21`));
   assert.ok(await run(`Math.abs(document.querySelector('.toolbar-title').getBoundingClientRect().left+document.querySelector('.toolbar-title').getBoundingClientRect().width/2-innerWidth/2)<2`));
   await run(`document.querySelector('.app-menu-trigger').click()`);
   assert.equal(await run(`document.getElementById('desktop-menu').matches(':popover-open')`),true);
   fs.mkdirSync(path.join(root,'outputs/ui'),{recursive:true});
   await run(`document.getElementById('desktop-menu').hidePopover();document.querySelector('.settings-launch').click();document.querySelector('[data-settings="appearance"]').click();document.querySelector('[data-theme-choice="light"]').click()`);
   assert.equal(await run('document.body.dataset.theme'),'light');
   assert.equal(await run(`document.querySelectorAll('.window-control').length`),3);
   assert.equal(await run(`getComputedStyle(document.querySelector('.window-control')).webkitAppRegion`),'no-drag');
   await run(`document.querySelector('[data-window-action="maximize"]').click()`);await wait(()=>win.isMaximized());
   await wait(()=>run(`document.querySelector('[data-window-action="maximize"]').getAttribute('aria-label')==='还原窗口'`));
   await run(`document.querySelector('[data-window-action="maximize"]').click()`);await wait(()=>!win.isMaximized());
   await run(`window.coachDesktop.action('fullscreen')`);await wait(()=>win.isFullScreen());
   await wait(()=>run(`document.querySelector('[data-window-action="maximize"]').getAttribute('aria-label')==='退出全屏'`));
   await run(`document.querySelector('[data-window-action="maximize"]').click()`);await wait(()=>!win.isFullScreen());
   await run(`document.querySelector('[data-window-action="minimize"]').click()`);await wait(()=>win.isMinimized());win.restore();
   let closeRequested=false;win.once('close',event=>{closeRequested=true;event.preventDefault();});
   await run(`document.querySelector('[data-window-action="close"]').click()`);await wait(()=>closeRequested);assert.equal(win.isDestroyed(),false);
   win.setContentSize(500,700);await new Promise(r=>setTimeout(r,200));
   assert.ok(await run(`document.querySelector('.toolbar-end').getBoundingClientRect().right<document.querySelector('.window-controls').getBoundingClientRect().left`));
   assert.equal(await run(`document.querySelector('.settings-content').scrollWidth>document.querySelector('.settings-content').clientWidth`),false);
   await run(`document.querySelector('[data-theme-choice="dark"]').click();document.querySelector('.back').click()`);
   win.setContentSize(1280,900);await new Promise(r=>setTimeout(r,300));
   fs.writeFileSync(path.join(root,'outputs/ui/15-actual-desktop.png'),(await win.webContents.capturePage()).toPNG());
   console.log('PASS actual frameless desktop: custom minimize/maximize/restore/fullscreen/close buttons via IPC, close cancellation preserved, state labels, drag regions, 500px layout; microphone not opened');
   clearTimeout(timeout);app.quit();
  }catch(error){console.error(error);clearTimeout(timeout);app.exit(1);}
 });
});
require(path.join(appRoot,'main.cjs'));
