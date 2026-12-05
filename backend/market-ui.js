'use strict';
window.coachMarket=(()=>{
 let items=[],jobs={},loaded=false,loading=false,error='',message='',query='',language='en',tab='all',limit=24;
 let root,notify,timer,polling=false,sampleTicket=0,samplePlaying=false,previewing='',applying='';
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const api=async(action,data={})=>{const r=await fetch('/api/voices/market-'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const value=await r.json();if(!r.ok)throw Error(value.error||'音色市场操作失败。');return value;};
 const active=job=>job&&['downloading','validating'].includes(job.state);
 const mb=n=>(n/1024/1024).toFixed(1)+' MB';
 function refresh(){if(root?.querySelector('[data-voice-market]'))notify?.();}
 async function load(force=false){if(loading)return;loading=true;error='';refresh();try{const value=await api('catalog',{refresh:force});items=value.items;loaded=true;message=value.warning||'';}catch(e){error=e.message;}finally{loading=false;refresh();void poll();}}
 async function poll(){
  if(polling)return;polling=true;
  try{const value=await api('status');let completed=false;for(const job of value.jobs){if(job.state==='done'&&jobs[job.id]?.state!=='done')completed=true;jobs[job.id]=job;const item=items.find(x=>x.id===job.id);if(item&&job.state==='done')item.installed=true;}if(completed)await window.coachVoices.reload();paint();}
  catch(e){message='下载进度暂不可用，可刷新重试。';paint();}
  finally{polling=false;clearTimeout(timer);if(Object.values(jobs).some(active))timer=setTimeout(poll,650);}
 }
 function html(){
  const languages=[...new Set(items.map(x=>x.language).filter(Boolean))].sort();if(!languages.includes('en'))languages.unshift('en');
  return `<section data-voice-market><div class="page-kicker">PREFERENCES / VOICE MARKET</div><h2>音色市场</h2><p class="page-description">PiperHub 社区目录 · 本机朗读，下载后无需联网。默认展示英语音色，其他语言需自行验证英语表现。</p>
   <div class="market-tools"><label class="setting-field">搜索音色<input id="market-search" type="search" aria-label="搜索音色" value="${esc(query)}" placeholder="名称、作者或语言"></label><label class="setting-field">语言<select id="market-language" aria-label="市场语言"><option value="" ${language===''?'selected':''}>全部语言</option>${languages.map(x=>`<option value="${esc(x)}" ${language===x?'selected':''}>${esc(x==='en'?'en · 英语':x)}</option>`).join('')}</select></label><button class="ui-action" data-market-refresh ${loading?'disabled':''}>${loading?'正在读取…':'刷新目录'}</button></div>
   <div class="segment market-tabs" aria-label="市场分类"><button data-market-tab="all" aria-pressed="${tab==='all'}">全部音色</button><button data-market-tab="installed" aria-pressed="${tab==='installed'}">已下载</button></div>
   <p class="help market-status" role="status">${esc(error||message||(loading?'正在连接 PiperHub…':loaded?'目录已加载；音色文件从原作者 Hugging Face 仓库下载。':'打开市场时读取公开目录。'))}</p>
   <div class="voice-grid market-list"></div><button class="ui-action market-more" hidden>显示更多</button>
   <p class="stage-note">在线试听使用社区提供的短样本，不发送聊天文字或录音。下载不自动切换当前声音。许可由每个音色的作者单独规定；目录标注仅供参考，请查看来源说明。多说话人模型目前使用默认说话人。</p></section>`;
 }
 function paint(){
  const list=root?.querySelector('.market-list');if(!list)return;
  const status=root.querySelector('.market-status');status.textContent=error||message||(loading?'正在连接 PiperHub…':`${items.length} 个目录音色 · 下载不影响当前对话`);
  const filtered=items.filter(x=>(!language||x.language===language)&&(tab!=='installed'||x.installed)&&(!query||[x.name,x.author,x.language,x.repo].join(' ').toLocaleLowerCase().includes(query.toLocaleLowerCase())));
  const anyDownload=Object.values(jobs).some(active);
  list.innerHTML=filtered.slice(0,limit).map(item=>{
   const job=jobs[item.id],downloading=active(job),selected=window.coachVoices.selected===item.voice_id;
   const progress=downloading?(job.state==='validating'?'正在验证朗读…':`${job.message||'正在下载'} ${mb(job.received||0)}${job.total?' / '+mb(job.total):''}`):job?.state==='error'||job?.state==='cancelled'?job.message:'';
   return `<article class="glass-card voice-card" data-market-id="${esc(item.id)}"><div class="market-card-head"><div class="voice-avatar"></div><span class="badge">${esc(item.installed?(selected?'正在使用':'已下载'):item.reason?'暂不兼容':item.quality||'Piper')}</span></div><h3 data-content>${esc(item.name)}</h3><p class="help">${esc(item.language)} · ${esc(item.author)} · ${esc(item.speakers||1)} 位说话人</p><p class="help market-license">目录许可：${esc(item.license)}</p>${item.reason?`<p class="help">${esc(item.reason)}</p>`:''}<div class="voice-actions"><button class="ui-action" data-market-action="sample" ${previewing?'disabled':''}>${previewing===item.id?'正在获取…':'▷ 试听'}</button>${item.installed?`<button class="ui-action primary" data-market-action="apply" ${selected||applying?'disabled':''}>${applying===item.id?'正在切换…':selected?'已应用':'使用音色'}</button><button class="ui-action" data-market-action="delete" ${selected?'disabled':''}>删除</button>`:downloading?'<button class="ui-action" data-market-action="cancel">取消下载</button>':`<button class="ui-action primary" data-market-action="download" ${item.reason||anyDownload?'disabled':''}>↓ 下载</button>`}<button class="ui-action" data-market-action="source">来源与许可 ↗</button></div>${downloading?`<progress ${job.total&&job.state==='downloading'?`value="${job.received}" max="${job.total}"`:''} aria-label="音色下载进度"></progress>`:''}${progress?`<p class="help">${esc(progress)}</p>`:''}</article>`;
  }).join('')||`<div class="glass-card empty-state"><p>${loading?'正在读取目录…':error?'无法读取目录，请点击刷新重试。':'没有匹配的音色。试试其他关键词或语言。'}</p></div>`;
  root.querySelector('.market-more').hidden=filtered.length<=limit;
 }
 async function action(name,id){
  const item=items.find(x=>x.id===id);if(!item)return;error='';
  try{
   if(name==='source'){
    if(window.coachDesktop?.openSource){if(!await window.coachDesktop.openSource(item.source))throw Error('无法打开来源页面。');}
    else window.open(item.source,'_blank','noopener,noreferrer');return;
   }
   if(name==='sample'){
    if(previewing)return;showAudio(null);const ticket=sampleTicket;previewing=id;paint();
    try{const value=await api('sample',{id});if(ticket===sampleTicket&&root?.querySelector('[data-voice-market]')){showAudio(value.audio);samplePlaying=true;message='正在试听：'+item.name;}}finally{previewing='';paint();}return;
   }
   if(name==='apply'){applying=id;paint();try{await window.coachVoices.select(item.voice_id);if(window.coachVoices.selected!==item.voice_id)throw Error('切换失败，当前音色保持不变。');message='已应用：'+item.name;}finally{applying='';}paint();return;}
   if(name==='delete'){
    if(!confirm(window.coachLocale.translate('删除已下载音色「'+item.name+'」？之后可以重新下载。')))return;
    await api('delete',{id,confirmed:true});item.installed=false;delete jobs[id];await window.coachVoices.reload();message='音色已删除。';paint();return;
   }
   if(name==='download'){jobs[id]=await api('download',{id});if(jobs[id].state==='done'){item.installed=true;await window.coachVoices.reload();}paint();void poll();}
   if(name==='cancel'){await api('cancel',{id});message='正在取消下载…';void poll();paint();}
  }catch(e){error=e.message;paint();}
 }
 function mount(container,rerender){
  root=container;notify=rerender;paint();
  root.querySelector('#market-search').oninput=e=>{query=e.target.value;limit=24;paint();};
  root.querySelector('#market-language').onchange=e=>{language=e.target.value;limit=24;paint();};
  root.querySelector('[data-market-refresh]').onclick=()=>load(true);
  root.querySelectorAll('[data-market-tab]').forEach(button=>button.onclick=()=>{if(tab===button.dataset.marketTab)return;tab=button.dataset.marketTab;limit=24;window.coachMotion.swap(root,root,refresh);});
  root.querySelector('.market-more').onclick=()=>{limit+=24;paint();};
  root.querySelector('.market-list').onclick=e=>{const b=e.target.closest('[data-market-action]');if(b&&!b.disabled)void action(b.dataset.marketAction,b.closest('[data-market-id]').dataset.marketId);};
  if(!loaded&&!loading&&!error)void load();
 }
 function audioChanged(){sampleTicket++;samplePlaying=false;}
 function unmount(){sampleTicket++;if(samplePlaying)showAudio(null);samplePlaying=false;}
 window.addEventListener('pagehide',()=>{clearTimeout(timer);unmount();});
 return {html,mount,audioChanged,unmount};
})();
