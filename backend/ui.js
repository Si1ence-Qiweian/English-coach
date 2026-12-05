'use strict';
// Keep state changes synchronous; inert visual snapshots provide the outgoing fade.
window.coachMotion=(()=>{
 const running=new Set();
 const reduced=()=>document.body.classList.contains('reduce-motion')||matchMedia('(prefers-reduced-motion:reduce)').matches;
 function cancel(){for(const stop of [...running])stop();}
 function swap(outgoing,incoming,change){
  cancel();
  if(reduced()||!outgoing||!outgoing.getClientRects().length||!incoming.animate){change();return;}
  const rect=outgoing.getBoundingClientRect(),snapshot=outgoing.cloneNode(true),scroll=outgoing.scrollTop;
  snapshot.removeAttribute('id');snapshot.querySelectorAll('[id]').forEach(x=>x.removeAttribute('id'));
  snapshot.setAttribute('aria-hidden','true');snapshot.inert=true;snapshot.dataset.transitionSnapshot='';
  Object.assign(snapshot.style,{position:'fixed',left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px',margin:'0',pointerEvents:'none',zIndex:'8',overflow:'hidden'});
  change();document.body.append(snapshot);snapshot.scrollTop=scroll;
  const ease='cubic-bezier(.22,1,.36,1)';
  const exit=snapshot.animate([{opacity:1,transform:'translateY(0)'},{opacity:0,transform:'translateY(-3px)'}],{duration:150,easing:'ease-out',fill:'forwards'});
  const enter=incoming.animate([{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'translateY(0)'}],{duration:230,delay:150,easing:ease,fill:'backwards'});
  const stop=()=>{exit.cancel();enter.cancel();snapshot.remove();running.delete(stop);};running.add(stop);
  Promise.allSettled([exit.finished,enter.finished]).then(stop);
 }
 new MutationObserver(()=>{if(reduced())cancel();}).observe(document.body,{attributes:true,attributeFilter:['class']});
 matchMedia('(prefers-reduced-motion:reduce)').addEventListener('change',()=>{if(reduced())cancel();});
 window.addEventListener('resize',cancel);window.addEventListener('pagehide',cancel);
 return {swap,cancel};
})();
(() => {
 const el=id=>document.getElementById(id);
 const icon=(name)=>`<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
 const privacy=document.querySelector('.privacy');
 privacy.textContent='语音在本机处理。对话由当前模型连接处理。';
 const bottom=document.createElement('div');bottom.className='sidebar-bottom';
 bottom.append(privacy);const launch=document.createElement('button');launch.className='settings-launch';launch.innerHTML=icon('sidebar')+'设置 <span class="spacer"></span><span aria-hidden="true">⌘</span>';bottom.append(launch);el('sidebar').append(bottom);
 const cards=document.createElement('div');cards.className='review-cards';cards.innerHTML='<div class="review-card"><strong>更自然的表达</strong><p>从刚才的对话出发，整理值得保留和改进的句子。</p></div><div class="review-card"><strong>再试着说一次</strong><p>用一道简短练习，把新的表达变成自己的话。</p></div>';el('notes-empty').after(cards);
 const page=document.createElement('div');page.className='settings-page';page.hidden=true;page.setAttribute('aria-label','应用设置');
 const names={connection:'模型连接',voice:'语音与音色',market:'音色市场',profile:'名称与头像',appearance:'应用外观',language:'应用语言',archive:'聊天与归档',about:'关于'};
 page.innerHTML=`<nav class="settings-nav" aria-label="设置分类"><button class="back">← 返回练习</button><h2>设置</h2>${Object.entries(names).map(([k,v])=>`<button data-settings="${k}">${v}</button>`).join('')}</nav><div class="settings-content"></div>`;document.querySelector('.work').append(page);
 const content=page.querySelector('.settings-content');let active='connection', provider='ollama';const trail=[];
 let prefs={theme:'system',reduce:false,opaque:false,font:'15'};try{prefs={...prefs,...JSON.parse(localStorage.getItem('coach-appearance')||'{}')};}catch{}
 function apply(){const light=prefs.theme==='light'||(prefs.theme==='system'&&matchMedia('(prefers-color-scheme:light)').matches);document.body.dataset.theme=light?'light':'dark';document.body.classList.toggle('reduce-motion',prefs.reduce);document.body.classList.toggle('low-transparency',prefs.opaque);document.documentElement.style.fontSize=prefs.font+'px';document.querySelectorAll('.message p,.composer textarea').forEach(x=>x.style.fontSize=prefs.font+'px');try{localStorage.setItem('coach-appearance',JSON.stringify(prefs));}catch{}}
 matchMedia('(prefers-color-scheme:light)').addEventListener('change',apply);apply();
 let toastTimer;function toast(text){let t=el('ui-toast');if(!t){t=document.createElement('div');t.id='ui-toast';t.className='toast';t.setAttribute('role','status');document.body.append(t);}t.textContent=text;t.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.hidden=true,3200);}
 const note='<p class="stage-note">此页配置尚未连接服务，不会改变当前模型或保存密钥。</p>';
 const head=(k,desc)=>`<section><div class="page-kicker">PREFERENCES / ${k.toUpperCase()}</div><h2>${names[k]}</h2><p class="page-description">${desc}</p>`;
 const field=(label,input)=>`<label class="setting-field">${label}${input}</label>`;
 const row=(title,help,control)=>`<div class="setting-row"><div><strong>${title}</strong><p class="help">${help}</p></div>${control}</div>`;
 const participants={
  learner:{title:'用户',defaultName:'You'},
  coach:{title:'教练',defaultName:'Coach'}
 };
 let profiles={},profilesLoaded=false,profilesLoading;
 async function profileApi(action,data={}){
  const response=await fetch('/api/participants/'+action,{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
  });
  const result=await response.json();
  if(!response.ok)throw Error(result.error||'无法读取或保存名称与头像。');
  return result;
 }
 function paintParticipant(role,avatar,label,profile=profiles[role]){
  const name=profile?.name||participants[role].defaultName;
  if(label){label.setAttribute('data-content','');label.textContent=name;}
  avatar.textContent=Array.from(name)[0].toUpperCase();
  if(profile?.avatar){
   const img=document.createElement('img');
   img.alt='';
   img.src='data:image/webp;base64,'+profile.avatar;
   avatar.replaceChildren(img);
  }
 }
 window.coachParticipants={paint:paintParticipant};
 function refreshParticipants(){
  for(const role of Object.keys(participants)){
   document.querySelectorAll('#log .message.'+role+' .who').forEach(who=>{
    paintParticipant(role,who.firstElementChild,who.lastElementChild);
   });
  }
 }
 function loadParticipants(){
  if(profilesLoaded)return Promise.resolve();
  profilesLoading??=profileApi('get').then(result=>{
   profiles=result;
   profilesLoaded=true;
   refreshParticipants();
  }).finally(()=>{profilesLoading=null;});
  return profilesLoading;
 }
 loadParticipants().catch(()=>{}); // The settings panel reports load errors and can retry when reopened.
 async function readAvatar(file){
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>8*1024*1024){
   throw Error('请选择不超过 8 MB 的 PNG、JPEG 或 WebP 图片。');
  }
  try{return await createImageBitmap(file);}
  catch{throw Error('无法读取这张头像，请换一张图片。');}
 }
 let cancelCrop=null;
 function mountCrop(editor,image,onConfirm){
  const canvas=editor.querySelector('canvas'),ctx=canvas.getContext('2d');
  const zoom=editor.querySelector('input');
  const scale=Math.min(canvas.width/image.width,canvas.height/image.height);
  const width=image.width*scale,height=image.height*scale;
  const left=(canvas.width-width)/2,top=(canvas.height-height)/2;
  let x=width/2,y=height/2,side,drag;
  const clamp=(value,low,high)=>Math.max(low,Math.min(high,value));
  function draw(){
   side=Math.min(width,height)/Number(zoom.value);
   const half=side/2;
   x=clamp(x,half,width-half);
   y=clamp(y,half,height-half);
   const cropX=left+x-half,cropY=top+y-half;
   ctx.clearRect(0,0,canvas.width,canvas.height);
   ctx.drawImage(image,left,top,width,height);
   ctx.fillStyle='#050a16a8';
   ctx.beginPath();
   ctx.rect(left,top,width,height);
   ctx.rect(cropX,cropY,side,side);
   ctx.fill('evenodd');
   ctx.strokeStyle='#e6f0ff';
   ctx.lineWidth=2;
   ctx.strokeRect(cropX,cropY,side,side);
  }
  zoom.oninput=draw;
  function point(event){
   const rect=canvas.getBoundingClientRect();
   return {x:(event.clientX-rect.left)*canvas.width/rect.width-left,
           y:(event.clientY-rect.top)*canvas.height/rect.height-top};
  }
  canvas.onpointerdown=event=>{
   if(!event.isPrimary||event.button!==0)return;
   const cursor=point(event);
   if(Math.abs(cursor.x-x)>side/2||Math.abs(cursor.y-y)>side/2){
    x=cursor.x;y=cursor.y;
    draw();
   }
   drag={id:event.pointerId,x:x-cursor.x,y:y-cursor.y};
   canvas.setPointerCapture(event.pointerId);
  };
  canvas.onpointermove=event=>{
   if(drag?.id!==event.pointerId)return;
   const cursor=point(event);
   x=cursor.x+drag.x;y=cursor.y+drag.y;
   draw();
  };
  canvas.onlostpointercapture=()=>{drag=null;};
  canvas.onkeydown=event=>{
   const directions={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
   const direction=directions[event.key];
   if(!direction)return;
   event.preventDefault();
   const step=event.shiftKey?12:3;
   x+=direction[0]*step;y+=direction[1]*step;
   draw();
  };
  editor.querySelector('[data-confirm-crop]').onclick=()=>{
   const cropped=document.createElement('canvas');
   cropped.width=cropped.height=128;
   const size=side/scale;
   cropped.getContext('2d').drawImage(image,x/scale-size/2,y/scale-size/2,size,size,0,0,128,128);
   onConfirm(cropped.toDataURL('image/webp',.86).split(',')[1]);
  };
  draw();
  canvas.focus();
 }
 function profileHtml(){
  const form=([role,{title,defaultName}])=>`
   <form class="glass-card participant-card" data-participant="${role}">
    <h3>${title}</h3>
    <fieldset disabled>
     <span class="avatar participant-preview" aria-hidden="true"></span>
     ${field(title+'名称',`<input type="text" name="displayName" maxlength="40" placeholder="${defaultName}">`)}
     ${field(title+'头像','<input type="file" name="picture" accept="image/png,image/jpeg,image/webp">')}
     <div class="participant-actions">
      <button type="submit" class="ui-action">保存</button>
      <button type="button" class="ui-action" data-clear-avatar>恢复默认头像</button>
     </div>
    </fieldset>
    <p class="help" role="status"></p>
   </form>`;
  return head('profile','设置聊天里显示的名称和头像。留空名称可恢复默认。头像支持 PNG、JPEG 或 WebP，最大 8 MB。')+
   Object.entries(participants).map(form).join('')+'</section>';
 }
 async function mountProfiles(){
  const forms=[...content.querySelectorAll('[data-participant]')];
  try{await loadParticipants();}
  catch(error){
   forms.forEach(form=>form.querySelector('[role=status]').textContent=error.message);
   return;
  }
  for(const form of forms){
   if(!form.isConnected)continue;
   const {participant:role}=form.dataset;
   const fields=form.querySelector('fieldset');
   const name=form.elements.displayName,picture=form.elements.picture;
   const status=form.querySelector('[role=status]'),preview=form.querySelector('.participant-preview');
   const save=form.querySelector('[type=submit]');
   let draftAvatar;
   name.value=profiles[role]?.name||'';
   paintParticipant(role,preview);
   fields.disabled=false;
   picture.onchange=async()=>{
    const file=picture.files[0];
    if(!file)return;
    cancelCrop?.(false);
    picture.value='';
    const editor=document.createElement('section');
    editor.className='avatar-crop';
    editor.setAttribute('aria-label','头像裁剪');
    const loading=document.createElement('p');
    loading.className='help';loading.setAttribute('role','status');
    loading.textContent='正在读取图片…';
    editor.append(loading);
    picture.closest('label').after(editor);
    save.disabled=true;
    let image;
    const closeEditor=(restoreFocus=true)=>{
     cancelCrop=null;
     image?.close();
     editor.remove();
     save.disabled=false;
     if(restoreFocus)picture.focus();
    };
    cancelCrop=closeEditor;
    try{image=await readAvatar(file);}
    catch(error){
     if(cancelCrop===closeEditor){closeEditor();status.textContent=error.message;}
     return;
    }
    if(cancelCrop!==closeEditor){image.close();return;}
    editor.innerHTML=`
     <h4>裁剪头像</h4>
     <p class="help">拖动方框选择要保留的区域。</p>
     <canvas width="360" height="260" tabindex="0" aria-label="头像裁剪区域，可拖动或用方向键移动"></canvas>
     <label class="avatar-crop-zoom">缩放<input type="range" min="1" max="4" step=".05" value="1"></label>
     <div class="participant-actions">
      <button class="ui-action" type="button" data-confirm-crop>使用此裁剪</button>
      <button class="ui-action" type="button" data-cancel-crop>取消</button>
     </div>`;
    editor.querySelector('[data-cancel-crop]').onclick=()=>closeEditor();
    mountCrop(editor,image,avatar=>{
     draftAvatar=avatar;
     closeEditor();
     paintParticipant(role,preview,null,{name:name.value.trim(),avatar});
     status.textContent='已裁剪，点击保存应用头像。';
    });
   };
   form.querySelector('[data-clear-avatar]').onclick=()=>{
    if(form.querySelector('.avatar-crop'))cancelCrop?.();
    draftAvatar='';
    paintParticipant(role,preview,null,{name:name.value.trim()});
    status.textContent='保存后恢复默认头像。';
   };
   form.onsubmit=async event=>{
    event.preventDefault();
    if(fields.disabled||save.disabled)return;
    fields.disabled=true;
    status.textContent='正在保存…';
    try{
     const avatar=draftAvatar??profiles[role]?.avatar??'';
     const result=await profileApi('save',{role,name:name.value.trim(),avatar});
     profiles[role]=result[role];
     refreshParticipants();
     name.value=profiles[role].name;
     picture.value='';
     draftAvatar=undefined;
     paintParticipant(role,preview);
     status.textContent='已保存。';
    }catch(error){status.textContent=error.message;}
    finally{fields.disabled=false;}
   };
  }
 }
 function render(k){cancelCrop?.(false);if(active==='market'&&k!=='market')window.coachMarket?.unmount();active=k;page.querySelectorAll('[data-settings]').forEach(b=>b.setAttribute('aria-current',b.dataset.settings===k?'page':'false'));
 let html='';
 if(k==='connection')html=window.coachConnections.html();
 if(k==='voice')html=window.coachVoices.html();
 if(k==='market')html=window.coachMarket.html();
 if(k==='profile')html=profileHtml();
 if(k==='appearance')html=head(k,'调整工作区的光线、文字与动态效果。')+`<div class="glass-card"><h3>主题</h3><div class="theme-options">${[['system','跟随系统'],['dark','深色'],['light','浅色']].map(([id,label])=>`<button class="theme-option ${prefs.theme===id?'active':''}" data-theme-choice="${id}" aria-pressed="${prefs.theme===id}"><div class="theme-sample ${id}"></div><span>${label}</span></button>`).join('')}</div></div><div class="glass-card">${row('文字大小','调整聊天正文与输入框字号。',`<select id="font-size" aria-label="文字大小"><option value="14">小 · 14</option><option value="15">标准 · 15</option><option value="17">大 · 17</option></select>`)}${row('减少动画','简化过渡和粒子运动，也会遵循系统偏好。',`<input class="switch" id="reduce-motion" aria-label="减少动画" type="checkbox" ${prefs.reduce?'checked':''}>`)}${row('降低透明度','使用更实的面板背景，提高阅读清晰度。',`<input class="switch" id="low-transparency" aria-label="降低透明度" type="checkbox" ${prefs.opaque?'checked':''}>`)}</div><p class="help">外观设置即时生效，并保存在本机。</p></section>`;
 if(k==='language'){
  const english=document.documentElement.lang==='en';
  html=head(k,'选择 Voca 的界面语言。此设置仅影响界面。')+
   `<div class="glass-card">${row('应用界面语言','切换后会重新载入界面，并保留当前聊天与草稿。',
    `<select id="ui-language" aria-label="应用界面语言"><option data-content value="zh-CN" ${english?'':'selected'}>简体中文</option><option value="en" ${english?'selected':''}>English</option></select>`)}
    <p class="help" id="ui-language-status" role="status"></p></div></section>`;
 }
 if(k==='archive')html=window.coachChats?.archiveHtml()||'<section>正在读取聊天…</section>';
 if(k==='about')html=head(k,'为更自在的英语表达，留一处安静的空间。')+`<div class="glass-card"><div class="page-kicker">SPEAKING STUDIO</div><div class="about-mark voca-wordmark"><img class="brand-icon" src="voca.png" alt="">Voca</div><p class="help">Windows 桌面英语口语陪练</p><div style="margin-top:22px">${row('版本','当前安装版本','<span class="badge" id="installed-version"></span>')}${row('桌面框架','保留现有桌面与本地服务架构。','<span class="help">Electron</span>')}${row('本地语音','识别与合成能力由本地环境提供。','<span class="help">Whisper / Piper</span>')}</div></div><div class="glass-card"><h3>开源与来源</h3><p class="help">应用、运行组件与音色分别遵循各自许可。市场展示第三方目录标注与来源，使用前请查看原始模型说明。</p><p class="help">安装包随附组件许可、音色说明和来源清单。</p></div></section>`;
 content.innerHTML=html;content.scrollTop=0;
 if(k==='about')el('installed-version').textContent=document.documentElement.dataset.appVersion||'—';
 if(k==='connection')window.coachConnections.mount(content,()=>render('connection'),()=>navigate('connection',true));
 if(k==='voice')window.coachVoices.mount(content,()=>{
  const scroll=content.scrollTop;
  render('voice');
  content.scrollTop=scroll;
 });
 if(k==='market')window.coachMarket.mount(content,()=>render('market'));
 if(k==='profile')mountProfiles();
 if(k==='language')el('ui-language').onchange=async event=>{
  const select=event.target,status=el('ui-language-status');
  const previous=document.documentElement.lang,language=select.value;
  if(language===previous)return;
  if(busy||recording||liveOn||liveStarting||window.coachChats?.locked){
   status.textContent='请等当前回复、录音或聊天加载完成后再切换语言。';
   select.value=previous;select.dispatchEvent(new Event('change'));
   return;
  }
  select.disabled=true;
  status.textContent='正在切换界面语言…';
  try{
   await window.coachChats?.flush();
   await post('preferences/language',{language});
   try{sessionStorage.setItem('voca-reopen-language','1');}catch{}
   location.reload();
  }catch(error){
   status.textContent=error.message;
   select.disabled=false;select.value=previous;select.dispatchEvent(new Event('change'));
  }
 };
 if(k==='archive')window.coachChats?.mount(content,()=>render('archive'));
 content.querySelectorAll('[data-provider]').forEach(b=>b.onclick=()=>{provider=b.dataset.provider;render(k);});
 content.querySelectorAll('[data-theme-choice]').forEach(b=>b.onclick=()=>{prefs.theme=b.dataset.themeChoice;apply();render(k);});
 content.querySelectorAll('[data-pending]').forEach(b=>b.onclick=()=>toast('模型连接功能将在下一阶段接入。'));
 content.querySelector('[data-open-market]')?.addEventListener('click',()=>{trail.push(active);navigate('market');});
 if(k==='appearance'){el('font-size').value=prefs.font;el('font-size').onchange=e=>{prefs.font=e.target.value;apply();};el('reduce-motion').onchange=e=>{prefs.reduce=e.target.checked;apply();};el('low-transparency').onchange=e=>{prefs.opaque=e.target.checked;apply();};}
 }
 function open(k='connection'){trail.length=0;page.hidden=false;render(k);page.querySelector('[aria-current=page]').focus();if(matchMedia('(max-width:600px)').matches)sidebar(false);}
 function navigate(k,force=false){if(k===active&&!force)return;window.coachMotion.swap(content,content,()=>render(k));}
 function close(){cancelCrop?.(false);window.coachMarket?.unmount();window.coachMotion.cancel();page.hidden=true;launch.focus();}
 function back(){if(trail.length){navigate(trail.pop());page.querySelector('[aria-current=page]').focus();}else close();}
 launch.onclick=()=>open();page.querySelector('.back').onclick=back;page.querySelectorAll('[data-settings]').forEach(b=>b.onclick=()=>{trail.length=0;navigate(b.dataset.settings);});
 try{
  if(sessionStorage.getItem('voca-reopen-language')){
   sessionStorage.removeItem('voca-reopen-language');
   open('language');
  }
 }catch{}
 // One Escape dismisses only the highest visible layer, independent of focus location.
 document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||e.isComposing||e.keyCode===229)return;
  if(e.repeat){e.preventDefault();e.stopPropagation();return;}
  const popover=[...document.querySelectorAll('[popover]:popover-open')].filter(x=>!x.inert).at(-1);
  if(popover){e.preventDefault();e.stopPropagation();if(popover.getAttribute('role')==='listbox')popover.dispatchEvent(new Event('coach-dismiss'));else{popover.hidePopover();document.querySelector(`[aria-controls="${popover.id}"]`)?.focus();}return;}
  if(!el('voice-stage').hidden){e.preventDefault();e.stopPropagation();stopLive();return;}
  if(cancelCrop){e.preventDefault();e.stopPropagation();cancelCrop();return;}
  if(!page.hidden){e.preventDefault();e.stopPropagation();back();return;}
  if(matchMedia('(max-width:600px)').matches&&el('sidebar').getAttribute('aria-hidden')!=='true'){e.preventDefault();sidebar(false);el('sidebar-toggle').focus();return;}
  if(!el('notes-panel').hidden){e.preventDefault();el('conversation-view').click();el('conversation-view').focus();}
 },true);
 const hint=document.createElement('p');hint.className='composer-hint';hint.textContent='Enter 发送 · Shift+Enter 换行';hint.id='composer-keyboard-hint';el('draft').setAttribute('aria-describedby',hint.id);document.querySelector('.composer').append(hint);
 // Draw only while the live dialog is visible. No microphone is opened by the renderer.
 const canvas=document.createElement('canvas');canvas.width=640;canvas.height=640;canvas.setAttribute('aria-hidden','true');el('orb').append(canvas);const ctx=canvas.getContext('2d');let frame=0;
 let playbackContext,analyser,samples;
 el('audio').addEventListener('playing',()=>{try{if(!playbackContext){playbackContext=new AudioContext();const source=playbackContext.createMediaElementSource(el('audio'));analyser=playbackContext.createAnalyser();analyser.fftSize=256;samples=new Uint8Array(analyser.frequencyBinCount);source.connect(analyser);analyser.connect(playbackContext.destination);}playbackContext.resume().catch(()=>{});}catch{/* Playback remains available if visual analysis is unsupported. */}});
 function draw(t=0){ctx.clearRect(0,0,640,640);const reducedMotion=prefs.reduce||matchMedia('(prefers-reduced-motion:reduce)').matches;const time=reducedMotion?0:t*.00045;const level=parseFloat(el('orb').style.getPropertyValue('--level'))||.08;const phase=el('orb').dataset.phase;const amp=reducedMotion?0:(phase==='idle'||phase==='listening'?level: .07);ctx.globalCompositeOperation='lighter';
 if(analyser&&phase==='speaking')analyser.getByteFrequencyData(samples);
 for(let ring=0;ring<16;ring++){for(let i=0;i<180;i++){const a=i/180*Math.PI*2;const output=phase==='speaking'&&samples&&!reducedMotion?samples[i%samples.length]/255:0;const wave=Math.sin(a*4+time*2)+.5*Math.sin(a*7-time*3);const radius=198+ring*4.3+wave*(5+amp*35+output*32)*Math.sin(ring*.23+.5);const x=320+Math.cos(a)*radius,y=320+Math.sin(a)*radius;const opacity=(1-ring/18)*(.48+.4*Math.pow(Math.sin(a*3+time+ring*.15),2));ctx.fillStyle=`hsla(${205+65*(Math.sin(a+time*.3)+1)/2},95%,78%,${opacity})`;ctx.beginPath();ctx.arc(x,y,ring<3?1.8:1.2,0,Math.PI*2);ctx.fill();}}
 ctx.globalCompositeOperation='source-over';if(!el('voice-stage').hidden&&!reducedMotion)frame=requestAnimationFrame(draw);else frame=0;}
 function syncVoiceCanvas(){
  if(el('voice-stage').hidden){cancelAnimationFrame(frame);frame=0;return;}
  if(prefs.reduce||matchMedia('(prefers-reduced-motion:reduce)').matches){cancelAnimationFrame(frame);frame=0;draw(performance.now());}
  else if(!frame)draw(performance.now());
 }
 new MutationObserver(syncVoiceCanvas).observe(el('voice-stage'),{attributes:true,attributeFilter:['hidden']});
 new MutationObserver(syncVoiceCanvas).observe(document.body,{attributes:true,attributeFilter:['class']});
 matchMedia('(prefers-reduced-motion:reduce)').addEventListener('change',syncVoiceCanvas);
 draw();
})();

// A single glass listbox serves every native select, including dynamically rendered settings.
(() => {
 if(/Electron\//.test(navigator.userAgent)){document.documentElement.classList.add('desktop');if(/Mac/.test(navigator.platform))document.documentElement.classList.add('mac');}
 const pairs=new Map();let opened=null,serial=0,typeBuffer='',typeTimer;
 const translate=window.coachLocale.translate;
 const optionText=option=>option?.closest('[data-content]')?option.textContent:translate(option?.textContent||'');
 const motion=()=>document.body.classList.contains('reduce-motion')||matchMedia('(prefers-reduced-motion:reduce)').matches;
 function close(restore=false){
  if(!opened)return;const {menu,button}=opened;opened=null;menu.inert=true;menu.style.pointerEvents='none';button.setAttribute('aria-expanded','false');button.removeAttribute('aria-activedescendant');button.removeAttribute('aria-controls');
  const remove=()=>{if(menu.matches(':popover-open'))menu.hidePopover();menu.remove();};
  if(motion())remove();else menu.animate([{opacity:1,transform:'translateY(0)'},{opacity:0,transform:'translateY(-4px)'}],{duration:120,easing:'ease-out'}).finished.then(remove,remove);
  if(restore&&button.isConnected)button.focus();
 }
 function sync(select,button){
  const text=optionText(select.selectedOptions[0]||select.options[0])||translate('请选择');
  if(button.textContent!==text)button.textContent=text;
  const disabled=select.disabled||!select.options.length;if(button.disabled!==disabled)button.disabled=disabled;
  const label=select.getAttribute('aria-label')||document.querySelector(`label[for="${select.id}"]`)?.textContent||select.closest('label')?.firstChild?.textContent||'选择';
  const name=translate(label.trim())+': '+text;if(button.getAttribute('aria-label')!==name)button.setAttribute('aria-label',name);
 }
 function show(select,button){
  if(button.disabled)return;
  if(opened?.button===button){close();return;}close();button.focus();
  const menu=document.createElement('div');menu.className='glass-menu';menu.id='glass-list-'+(++serial);menu.setAttribute('role','listbox');menu.setAttribute('aria-label',button.getAttribute('aria-label'));menu.setAttribute('popover','manual');menu.setAttribute('data-content','');
  const options=Array.from(select.options),items=[];
  options.forEach((option,i)=>{const item=document.createElement('div');item.id=menu.id+'-'+i;item.className='glass-option';item.setAttribute('role','option');item.setAttribute('aria-selected',String(i===select.selectedIndex));item.setAttribute('aria-disabled',String(option.disabled||option.parentElement.disabled===true));item.textContent=optionText(option);menu.append(item);items.push(item);});
  (button.closest('dialog,.live-stage')||document.body).append(menu);menu.showPopover();
  const rect=button.getBoundingClientRect(),width=Math.min(Math.max(rect.width,190),innerWidth-24),below=innerHeight-rect.bottom-14,above=rect.top-14;
  const up=below<160&&above>below,height=Math.min(300,Math.max(48,up?above:below));
  menu.style.width=width+'px';menu.style.maxHeight=height+'px';menu.style.left=Math.max(12,Math.min(innerWidth-width-12,rect.left))+'px';
  menu.style.top=(up?Math.max(8,rect.top-8-Math.min(menu.scrollHeight,height)):rect.bottom+8)+'px';
  opened={select,button,menu,options,items,index:-1};button.setAttribute('aria-expanded','true');button.setAttribute('aria-controls',menu.id);
  menu.addEventListener('coach-dismiss',()=>close(true));
  activate(Math.max(0,select.selectedIndex));
  if(!motion())menu.animate([{opacity:0,transform:'translateY(-6px) scale(.985)'},{opacity:1,transform:'translateY(0) scale(1)'}],{duration:190,easing:'cubic-bezier(.2,.8,.2,1)'});
  menu.addEventListener('pointerdown',e=>e.preventDefault());
  items.forEach((item,i)=>{item.addEventListener('pointermove',()=>activate(i));item.addEventListener('click',()=>choose(i));});
 }
 function activate(i){if(!opened||!opened.items[i]||opened.items[i].getAttribute('aria-disabled')==='true')return;opened.index=i;opened.items.forEach((item,n)=>item.dataset.active=String(n===i));opened.button.setAttribute('aria-activedescendant',opened.items[i].id);opened.items[i].scrollIntoView({block:'nearest'});}
 function choose(i){if(!opened||i<0||opened.items[i].getAttribute('aria-disabled')==='true')return;const {select,button}=opened;select.selectedIndex=i;sync(select,button);close(true);select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}));}
 function key(e,select,button){
  if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
   e.preventDefault();if(!opened||opened.button!==button)show(select,button);if(!opened)return;
   const enabled=opened.items.map((x,i)=>x.getAttribute('aria-disabled')==='true'?-1:i).filter(i=>i>=0),at=enabled.indexOf(opened.index);
   activate(e.key==='Home'?enabled[0]:e.key==='End'?enabled.at(-1):enabled[(at+(e.key==='ArrowDown'?1:-1)+enabled.length)%enabled.length]);
  }else if(opened?.button===button){
   if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);}
   else if(e.key==='Enter'||e.key===' '){e.preventDefault();choose(opened.index);}
   else if(e.key==='Tab')close();
   else if(e.key.length===1&&!e.ctrlKey&&!e.metaKey){e.preventDefault();clearTimeout(typeTimer);typeBuffer+=e.key.toLocaleLowerCase();typeTimer=setTimeout(()=>typeBuffer='',600);const i=opened.options.findIndex(x=>x.textContent.trim().toLocaleLowerCase().startsWith(typeBuffer)&&!x.disabled);if(i>=0)activate(i);}
  }
 }
 function scan(){
  for(const [select,button] of pairs){if(!select.isConnected){if(opened?.select===select)close();button.remove();pairs.delete(select);}else{sync(select,button);if(opened?.select===select&&(button.disabled||select.options.length!==opened.options.length))close();}}
  document.querySelectorAll('select:not([multiple]):not(.glass-native)').forEach(select=>{
   const button=document.createElement('button');button.type='button';button.className='glass-select';button.setAttribute('role','combobox');button.setAttribute('aria-haspopup','listbox');button.setAttribute('aria-expanded','false');button.setAttribute('data-content','');
   select.classList.add('glass-native');select.tabIndex=-1;select.setAttribute('aria-hidden','true');select.after(button);pairs.set(select,button);sync(select,button);
   button.addEventListener('click',()=>show(select,button));button.addEventListener('keydown',e=>key(e,select,button));
   select.addEventListener('change',()=>sync(select,button));select.addEventListener('input',()=>sync(select,button));
  });
  if(opened&&(!opened.button.getClientRects().length||!opened.button.isConnected))close();
 }
 new MutationObserver(scan).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['disabled','selected','hidden','label','value']});
 document.addEventListener('pointerdown',e=>{if(opened&&!opened.menu.contains(e.target)&&!opened.button.contains(e.target))close();},true);
 document.addEventListener('scroll',e=>{if(opened&&!opened.menu.contains(e.target))close();},true);
 window.addEventListener('resize',()=>close());window.addEventListener('blur',()=>close());scan();
})();

// Desktop commands live in the same glass toolbar as the practice navigation.
(() => {
 if(!window.coachDesktop)return;
 const button=document.createElement('button');button.type='button';button.className='app-menu-trigger';button.textContent='···';button.setAttribute('aria-label','应用菜单');button.setAttribute('aria-expanded','false');button.setAttribute('aria-controls','desktop-menu');
 const menu=document.createElement('div');menu.id='desktop-menu';menu.className='glass-menu app-menu';menu.setAttribute('popover','auto');menu.setAttribute('role','group');menu.setAttribute('aria-label','应用菜单');
 [['fullscreen','切换全屏','F11'],['reload','重新加载','Ctrl + R'],['choose-engine','更换语音环境',''],['close','退出应用','Alt + F4']].forEach(([action,label,shortcut])=>{
  const item=document.createElement('button');item.type='button';item.className='app-menu-item';item.textContent=label;
  const hint=document.createElement('span');hint.textContent=shortcut;item.append(hint);
  item.addEventListener('click',()=>{menu.hidePopover();window.coachDesktop.action(action);});menu.append(item);
 });
 document.querySelector('.toolbar-end').append(button);document.body.append(menu);
 button.addEventListener('click',()=>{if(menu.matches(':popover-open'))menu.hidePopover();else{const rect=button.getBoundingClientRect();menu.style.top=(rect.bottom+10)+'px';menu.style.left=Math.max(10,Math.min(innerWidth-250,rect.right-240))+'px';menu.showPopover();}});
 menu.addEventListener('toggle',()=>button.setAttribute('aria-expanded',String(menu.matches(':popover-open'))));
 button.addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();if(!menu.matches(':popover-open'))button.click();menu.querySelector('button').focus();}});
 menu.addEventListener('keydown',e=>{if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();const items=[...menu.querySelectorAll('button')],i=items.indexOf(document.activeElement);items[e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus();}});
 window.addEventListener('resize',()=>{if(menu.matches(':popover-open'))menu.hidePopover();});
 const controls=document.createElement('div');controls.className='window-controls';controls.setAttribute('role','group');controls.setAttribute('aria-label','窗口操作');
 const paths={minimize:'<path d="M4 12h12"/>',maximize:'<rect x="4" y="4" width="12" height="12" rx="2"/>',restore:'<path d="M7 4h9v9"/><rect x="3" y="7" width="10" height="10" rx="2"/>',close:'<path d="m5 5 10 10M15 5 5 15"/>'};
 const icon=key=>`<svg viewBox="0 0 20 20" aria-hidden="true">${paths[key]}</svg>`;
 const buttons={};
 for(const [action,label] of [['minimize','最小化'],['maximize','最大化'],['close','关闭窗口']]){
  const b=document.createElement('button');b.type='button';b.className='window-control';b.dataset.windowAction=action;b.setAttribute('aria-label',label);b.title=label;b.innerHTML=icon(action);b.onclick=()=>window.coachDesktop.action(action);controls.append(b);buttons[action]=b;
 }
 document.querySelector('.toolbar').append(controls);
 const stateChanged=state=>{if(!state)return;const restore=state.maximized||state.fullscreen;const label=state.fullscreen?'退出全屏':restore?'还原窗口':'最大化';buttons.maximize.innerHTML=icon(restore?'restore':'maximize');buttons.maximize.setAttribute('aria-label',label);buttons.maximize.title=label;document.documentElement.classList.toggle('window-maximized',restore);};
 window.coachDesktop.onWindowState(stateChanged);window.coachDesktop.windowState().then(stateChanged).catch(()=>{});
})();
