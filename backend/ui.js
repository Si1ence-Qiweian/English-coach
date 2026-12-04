'use strict';
(() => {
 const el=id=>document.getElementById(id);
 const icon=(name)=>`<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
 const privacy=document.querySelector('.privacy');
 privacy.textContent='语音在本机处理。对话由当前模型连接处理。';
 const bottom=document.createElement('div');bottom.className='sidebar-bottom';
 bottom.append(privacy);const launch=document.createElement('button');launch.className='settings-launch';launch.innerHTML=icon('sidebar')+'设置 <span class="spacer"></span><span aria-hidden="true">⌘</span>';bottom.append(launch);el('sidebar').append(bottom);
 const cards=document.createElement('div');cards.className='review-cards';cards.innerHTML='<div class="review-card"><strong>更自然的表达</strong><p>从刚才的对话出发，整理值得保留和改进的句子。</p></div><div class="review-card"><strong>再试着说一次</strong><p>用一道简短练习，把新的表达变成自己的话。</p></div>';el('notes-empty').after(cards);
 const page=document.createElement('div');page.className='settings-page';page.hidden=true;page.setAttribute('aria-label','应用设置');
 const names={connection:'模型连接',voice:'语音与音色',market:'音色市场',appearance:'应用外观',language:'应用语言',archive:'聊天与归档',about:'关于'};
 page.innerHTML=`<nav class="settings-nav" aria-label="设置分类"><button class="back">← 返回练习</button><h2>设置</h2>${Object.entries(names).map(([k,v])=>`<button data-settings="${k}">${v}</button>`).join('')}</nav><div class="settings-content"></div>`;document.querySelector('.work').append(page);
 const content=page.querySelector('.settings-content');let active='connection', provider='ollama';
 let prefs={theme:'system',reduce:false,opaque:false,font:'15'};try{prefs={...prefs,...JSON.parse(localStorage.getItem('coach-appearance')||'{}')};}catch{}
 function apply(){const light=prefs.theme==='light'||(prefs.theme==='system'&&matchMedia('(prefers-color-scheme:light)').matches);document.body.dataset.theme=light?'light':'dark';document.body.classList.toggle('reduce-motion',prefs.reduce);document.body.classList.toggle('low-transparency',prefs.opaque);document.documentElement.style.fontSize=prefs.font+'px';document.querySelectorAll('.message p,.composer textarea').forEach(x=>x.style.fontSize=prefs.font+'px');try{localStorage.setItem('coach-appearance',JSON.stringify(prefs));}catch{}}
 matchMedia('(prefers-color-scheme:light)').addEventListener('change',apply);apply();
 let toastTimer;function toast(text){let t=el('ui-toast');if(!t){t=document.createElement('div');t.id='ui-toast';t.className='toast';t.setAttribute('role','status');document.body.append(t);}t.textContent=text;t.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.hidden=true,3200);}
 const note='<p class="stage-note">当前为界面搭建阶段。此页配置尚未连接服务，不会改变当前模型或保存密钥。</p>';
 const head=(k,desc)=>`<section><div class="page-kicker">PREFERENCES / ${k.toUpperCase()}</div><h2>${names[k]}</h2><p class="page-description">${desc}</p>`;
 const field=(label,input)=>`<label class="setting-field">${label}${input}</label>`;
 const row=(title,help,control)=>`<div class="setting-row"><div><strong>${title}</strong><p class="help">${help}</p></div>${control}</div>`;
 function render(k){active=k;page.querySelectorAll('[data-settings]').forEach(b=>b.setAttribute('aria-current',b.dataset.settings===k?'page':'false'));
 let html='';
 if(k==='connection')html=window.coachConnections.html();
 if(k==='voice')html=window.coachVoices.html();
 if(k==='market')html=head(k,'找到适合你的声音。下载后，在本机完成朗读。')+`<div class="segment" style="width:fit-content;margin-bottom:22px"><button aria-pressed="true">全部音色</button><button disabled>已下载</button></div><div class="voice-grid">${[['美式 · 清晰自然','en-US / Medium','英语日常对话'],['英式 · 从容表达','en-GB / Medium','练习英式发音'],['美式 · 温暖轻柔','en-US / High','长句与跟读练习'],['更多声音','Piper voice library','后续逐步加入']].map(([title,sub,desc])=>`<article class="glass-card voice-card"><div class="voice-avatar"></div><h3>${title}</h3><p class="help">${sub} · ${desc}</p><div class="voice-actions"><button class="ui-action" disabled>▷ 试听</button><button class="ui-action" disabled>↓ 下载</button></div></article>`).join('')}</div><p class="stage-note">以上为音色卡片样式示意，不代表已上架模型。实际音色名称、许可、大小与下载源将在审核后展示。</p></section>`;
 if(k==='appearance')html=head(k,'调整工作区的光线、文字与动态效果。')+`<div class="glass-card"><h3>主题</h3><div class="theme-options">${[['system','跟随系统'],['dark','深色'],['light','浅色']].map(([id,label])=>`<button class="theme-option ${prefs.theme===id?'active':''}" data-theme-choice="${id}" aria-pressed="${prefs.theme===id}"><div class="theme-sample ${id}"></div><span>${label}</span></button>`).join('')}</div></div><div class="glass-card">${row('文字大小','调整聊天正文与输入框字号。',`<select id="font-size" aria-label="文字大小"><option value="14">小 · 14</option><option value="15">标准 · 15</option><option value="17">大 · 17</option></select>`)}${row('减少动画','简化过渡和粒子运动，也会遵循系统偏好。',`<input class="switch" id="reduce-motion" aria-label="减少动画" type="checkbox" ${prefs.reduce?'checked':''}>`)}${row('降低透明度','使用更实的面板背景，提高阅读清晰度。',`<input class="switch" id="low-transparency" aria-label="降低透明度" type="checkbox" ${prefs.opaque?'checked':''}>`)}</div><p class="help">外观设置即时生效，并保存在本机。</p></section>`;
 if(k==='language')html=head(k,'界面语言与练习语言分别设置。')+`<div class="glass-card">${row('应用界面语言','完整翻译将在语言功能阶段接入。','<select aria-label="应用界面语言" disabled><option>简体中文</option><option>English</option></select>')}${row('陪练语言','当前英语陪练场景。','<span class="badge">English</span>')}${row('复盘说明语言','用熟悉的语言理解表达建议。','<select aria-label="复盘说明语言" disabled><option>简体中文</option></select>')}</div><p class="stage-note">本阶段完成语言设置布局。切换语言功能尚未启用。</p></section>`;
 if(k==='archive')html=window.coachChats?.archiveHtml()||'<section>正在读取聊天…</section>';
 if(k==='about')html=head(k,'为更自在的英语表达，留一处安静的空间。')+`<div class="glass-card"><div class="page-kicker">SPEAKING STUDIO</div><div class="about-mark">English<span> coach.</span></div><p class="help">Windows 桌面英语口语陪练</p><div style="margin-top:22px">${row('版本','预发布测试版本，功能与设备兼容性仍在验证。','<span class="badge">1.0.0-beta.1</span>')}${row('桌面框架','保留现有桌面与本地服务架构。','<span class="help">Electron</span>')}${row('本地语音','识别与合成能力由本地环境提供。','<span class="help">Whisper / Piper</span>')}</div></div><div class="glass-card"><h3>开源与来源</h3><p class="help">应用、运行组件与音色分别遵循各自许可。音色市场上线前会逐项审核并保留模型说明。</p><p class="help">安装包随附组件许可、音色说明和来源清单。</p></div></section>`;
 content.innerHTML=html;content.scrollTop=0;
 if(k==='connection')window.coachConnections.mount(content,()=>render('connection'));
 if(k==='voice')window.coachVoices.mount(content,()=>render('voice'));
 if(k==='archive')window.coachChats?.mount(content,()=>render('archive'));
 content.querySelectorAll('[data-provider]').forEach(b=>b.onclick=()=>{provider=b.dataset.provider;render(k);});
 content.querySelectorAll('[data-theme-choice]').forEach(b=>b.onclick=()=>{prefs.theme=b.dataset.themeChoice;apply();render(k);});
 content.querySelectorAll('[data-pending]').forEach(b=>b.onclick=()=>toast('模型连接功能将在下一阶段接入。'));
 content.querySelector('[data-open-market]')?.addEventListener('click',()=>render('market'));
 if(k==='appearance'){el('font-size').value=prefs.font;el('font-size').onchange=e=>{prefs.font=e.target.value;apply();};el('reduce-motion').onchange=e=>{prefs.reduce=e.target.checked;apply();};el('low-transparency').onchange=e=>{prefs.opaque=e.target.checked;apply();};}
 }
 function open(k='connection'){page.hidden=false;render(k);page.querySelector('[aria-current=page]').focus();if(matchMedia('(max-width:600px)').matches)sidebar(false);}
 function close(){page.hidden=true;launch.focus();}launch.onclick=()=>open();page.querySelector('.back').onclick=close;page.querySelectorAll('[data-settings]').forEach(b=>b.onclick=()=>render(b.dataset.settings));page.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();close();}});
 // Draw only while the live dialog is visible. No microphone is opened by the renderer.
 const canvas=document.createElement('canvas');canvas.width=640;canvas.height=640;canvas.setAttribute('aria-hidden','true');el('orb').append(canvas);const ctx=canvas.getContext('2d');let frame=0;
 let playbackContext,analyser,samples;
 el('audio').addEventListener('playing',()=>{try{if(!playbackContext){playbackContext=new AudioContext();const source=playbackContext.createMediaElementSource(el('audio'));analyser=playbackContext.createAnalyser();analyser.fftSize=256;samples=new Uint8Array(analyser.frequencyBinCount);source.connect(analyser);analyser.connect(playbackContext.destination);}playbackContext.resume().catch(()=>{});}catch{/* Playback remains available if visual analysis is unsupported. */}});
 function draw(t=0){ctx.clearRect(0,0,640,640);const reducedMotion=prefs.reduce||matchMedia('(prefers-reduced-motion:reduce)').matches;const time=reducedMotion?0:t*.00045;const level=parseFloat(el('orb').style.getPropertyValue('--level'))||.08;const phase=el('orb').dataset.phase;const amp=reducedMotion?0:(phase==='idle'||phase==='listening'?level: .07);ctx.globalCompositeOperation='lighter';
 if(analyser&&phase==='speaking')analyser.getByteFrequencyData(samples);
 for(let ring=0;ring<16;ring++){for(let i=0;i<180;i++){const a=i/180*Math.PI*2;const output=phase==='speaking'&&samples&&!reducedMotion?samples[i%samples.length]/255:0;const wave=Math.sin(a*4+time*2)+.5*Math.sin(a*7-time*3);const radius=198+ring*4.3+wave*(5+amp*35+output*32)*Math.sin(ring*.23+.5);const x=320+Math.cos(a)*radius,y=320+Math.sin(a)*radius;const opacity=(1-ring/18)*(.48+.4*Math.pow(Math.sin(a*3+time+ring*.15),2));ctx.fillStyle=`hsla(${205+65*(Math.sin(a+time*.3)+1)/2},95%,78%,${opacity})`;ctx.beginPath();ctx.arc(x,y,ring<3?1.8:1.2,0,Math.PI*2);ctx.fill();}}
 ctx.globalCompositeOperation='source-over';if(el('voice-dialog').open&&!reducedMotion)frame=requestAnimationFrame(draw);else frame=0;}
 new MutationObserver(()=>{if(el('voice-dialog').open&&!frame)draw(performance.now());else if(!el('voice-dialog').open){cancelAnimationFrame(frame);frame=0;}}).observe(el('voice-dialog'),{attributes:true,attributeFilter:['open']});
 draw();
 // Drag the floating surface without changing microphone or playback lifecycle.
 const handle=document.querySelector('.voice-top'),dialog=el('voice-dialog');handle.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;const rect=dialog.getBoundingClientRect(),dx=e.clientX-rect.left,dy=e.clientY-rect.top;handle.setPointerCapture(e.pointerId);handle.onpointermove=ev=>{dialog.style.margin='0';dialog.style.position='fixed';dialog.style.left=Math.max(0,Math.min(innerWidth-rect.width,ev.clientX-dx))+'px';dialog.style.top=Math.max(0,Math.min(innerHeight-rect.height,ev.clientY-dy))+'px';};handle.onpointerup=()=>{handle.onpointermove=null;};handle.onlostpointercapture=()=>{handle.onpointermove=null;};});
})();
