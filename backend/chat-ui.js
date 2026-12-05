'use strict';
window.coachChats=(()=>{
 const el=id=>document.getElementById(id);
 const escape=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let ready=false,locked=true,restoring=false,current=null,chats=[],dirty=false,saving=false,timer,chain=Promise.resolve(),saved='',error='',mountRoot,refreshArchive;
 const list=document.createElement('div');list.className='chat-sidebar';list.innerHTML='<span class="label">最近练习</span><div id="chat-list"></div><p class="help" id="chat-save-status" role="status">正在读取本机聊天…</p>';
 document.querySelector('.sidebar').insertBefore(list,document.querySelector('.sidebar-bottom'));
 async function api(action,data={}){const r=await fetch('/api/chats/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const value=await r.json();if(!r.ok)throw Error(value.error||'聊天操作失败。');return value;}
 function payload(){return {history:history.map(x=>({...x})),scenario:el('scene').value,draft:el('draft').value,notes:el('notes').textContent,view:el('notes-panel').hidden?'conversation':'notes'};}
 function notice(message){el('chat-save-status').textContent=message;}
 function report(e){error=e.message;notice('未保存：'+error);renderList();refresh();}
 function renderList(){const root=el('chat-list');root.replaceChildren();for(const chat of chats.filter(x=>!x.archived)){const button=document.createElement('button');button.className='chat-entry';button.setAttribute('data-content','');button.textContent=window.coachLocale.chatTitle(chat);button.title=button.textContent;button.setAttribute('aria-current',String(chat.id===current?.id));button.disabled=locked||busy||!!recording||liveOn||liveStarting;button.onclick=()=>navigate('activate',{id:chat.id}).catch(report);root.append(button);}}
 function refresh(){if(mountRoot?.querySelector('[data-chat-archive]'))refreshArchive();}
 function changed(){renderList();if(!ready||restoring||locked)return;if(JSON.stringify(payload())===saved)return;dirty=true;notice('正在保存…');clearTimeout(timer);timer=setTimeout(()=>flush().catch(report),180);}
 function flush(){clearTimeout(timer);const save=async()=>{if(!ready||!current||!dirty)return;const data=payload(),id=current.id;dirty=false;saving=true;try{const response=await api('save',{...data,id,revision:current.revision});current=response.chat;saved=JSON.stringify(data);error='';chats=(await api('list')).chats;notice('已保存到本机');renderList();}catch(e){dirty=true;throw e;}finally{saving=false;}};chain=chain.then(save,save);return chain;}
 function apply(state){restoring=true;try{current=state.chat;chats=state.chats;reset();history=[];for(const message of current.history)log(message.role,message.text);el('scene').value=current.scenario;updateSceneTitle();el('draft').value=current.draft;el('notes').textContent=current.notes;el('notes-empty').hidden=!!current.notes;view(current.view==='notes');dirty=false;saved=JSON.stringify(payload());error='';notice('已保存到本机');}finally{restoring=false;}renderList();refresh();}
 async function navigate(action,data={}){if(locked||busy||recording||liveOn||liveStarting){notice('请先结束当前回复或语音，再切换聊天。');return;}locked=true;controls();try{await flush();apply(await api(action,data));}finally{locked=false;controls();}}
 async function load(){locked=true;controls();try{apply(await api('get'));ready=true;}catch(e){report(e);}finally{locked=!ready;controls();}}
 el('new-session').onclick=()=>navigate('new').catch(report);
 for(const id of ['conversation-view','notes-view'])el(id).addEventListener('click',()=>changed());
 function archiveHtml(){const archived=chats.filter(x=>x.archived),active=chats.filter(x=>!x.archived);
 const row=(chat,isArchive)=>`<article class="stored-chat"><div><strong data-content>${escape(window.coachLocale.chatTitle(chat))}</strong><p class="help">${chat.messages} 条消息 · ${escape(new Date(chat.updated).toLocaleString(document.documentElement.lang))}</p></div><div class="stored-chat-actions">${isArchive?`<button class="ui-action" data-chat-action="restore" data-id="${chat.id}">恢复并打开</button>`:`<button class="ui-action" data-chat-action="activate" data-id="${chat.id}">打开</button><button class="ui-action" data-chat-action="archive" data-id="${chat.id}">归档</button>`}<button class="ui-action" data-chat-action="export" data-id="${chat.id}">导出</button><button class="ui-action danger" data-chat-action="delete" data-id="${chat.id}">删除</button></div></article>`;
 return `<section data-chat-archive><div class="page-kicker">PREFERENCES / CHATS</div><h2>聊天与归档</h2><p class="page-description">文字、草稿、情景与复盘保存在本机。归档可以恢复，删除无法撤销。</p><div class="glass-card"><h3>当前练习 · ${active.length}</h3>${active.map(c=>row(c,false)).join('')||'<p class="help">还没有练习。</p>'}</div><div class="glass-card"><h3>已归档 · ${archived.length}</h3>${archived.map(c=>row(c,true)).join('')||'<div class="empty-state"><div class="empty-icon">▤</div><p class="help">归档后的聊天会显示在这里。</p></div>'}</div><div class="glass-card"><h3>本机数据</h3><p class="help">导出为 Markdown，包含聊天文字、情景、复盘及未发送草稿，不包含录音或 API Key。</p><button class="ui-action danger" data-chat-action="clear" style="margin-top:16px">清空全部聊天</button></div>${error?`<p class="stage-note" role="alert">${escape(error)} <button class="ui-action" data-chat-retry>重试保存 / 读取</button></p>`:''}<p class="help">麦克风录音只用于本次转写，不写入聊天记录。</p></section>`;
 }
 function mount(root,rerender){mountRoot=root;refreshArchive=rerender;
  root.querySelector('[data-chat-retry]')?.addEventListener('click',()=>{(ready?flush():load()).then(()=>{error='';refresh();}).catch(report);});
  root.querySelectorAll('[data-chat-action]').forEach(button=>button.onclick=async()=>{
   const action=button.dataset.chatAction,id=button.dataset.id;
   if(!ready){await load();return;}
   if(locked||busy||recording||liveOn||liveStarting){notice('请先结束回复或实时语音。');return;}
   if(action==='delete'&&!confirm(window.coachLocale.translate('删除这条聊天？文字、草稿和复盘将被移除，此操作无法撤销。')))return;
   if(action==='clear'&&!confirm(window.coachLocale.translate('清空全部聊天（包括已归档）？此操作无法撤销。')))return;
   try{if(action==='export'){await flush();const result=await api('export',{id});const url=URL.createObjectURL(new Blob([result.text],{type:'text/markdown;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=result.filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}else await navigate(action,{id,confirmed:true});}
   catch(e){report(e);}
  });
 }
 window.addEventListener('beforeunload',event=>{if(ready&&(dirty||saving)){flush().catch(report);event.preventDefault();event.returnValue='';}});
 window.addEventListener('pagehide',()=>{if(ready&&dirty&&!saving&&current){fetch('/api/chats/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload(),id:current.id,revision:current.revision}),keepalive:true}).catch(()=>{});}});
 const apiObject={get locked(){return locked;},changed,flush,archiveHtml,mount};
 queueMicrotask(load);
 return apiObject;
})();
