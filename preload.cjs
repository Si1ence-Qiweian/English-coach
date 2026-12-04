'use strict';
const {contextBridge,ipcRenderer}=require('electron');
// Expose only fixed desktop actions; the renderer cannot access Node or arbitrary IPC.
contextBridge.exposeInMainWorld('coachDesktop',{
 action(name){if(['reload','choose-engine','close','minimize','maximize','fullscreen'].includes(name))ipcRenderer.send('coach:desktop',name);},
 windowState(){return ipcRenderer.invoke('coach:window-state');},
 openSource(url){return typeof url==='string'&&url.length<2048?ipcRenderer.invoke('coach:open-source',url):Promise.resolve(false);},
 onWindowState(callback){
  const listener=(_event,state)=>callback(state);
  ipcRenderer.on('coach:window-state',listener);
  return ()=>ipcRenderer.removeListener('coach:window-state',listener);
 },
});
