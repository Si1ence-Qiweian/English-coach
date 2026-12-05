'use strict';
window.coachVoices=(()=>{
 let state={selected:'default',voices:[],revision:0},loaded=false,working=false,error='',message='',notify,previewTicket=0;
 const defaultSpeech={speed_percent:100,pause_ms:0};
 let draftSpeech=null;
 const escape=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 async function api(action,data={}){const response=await fetch('/api/voices/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const result=await response.json();if(!response.ok)throw Error(result.error||'音色操作失败。');return result;}
 function options(){return state.voices.map(v=>`<option data-content value="${escape(v.id)}" ${v.id===state.selected?'selected':''}>${escape(v.name)}${v.default?' · '+window.coachLocale.translate('默认'):''}</option>`).join('');}
 function refresh(){notify?.();}
 async function load(){try{state=await api('list');loaded=true;error='';message=state.warning||'';}catch(e){error=e.message;}refresh();}
 async function select(id){if(working)return;working=true;error='';message='';previewTicket++;window.coachSpeech.invalidate();refresh();try{state=await api('select',{id});message='已切换，后续朗读使用新音色。';}catch(e){error=e.message;}finally{working=false;window.coachSpeech.invalidate();refresh();}}
 async function preview(speech){if(working)return;working=true;error='';message='正在生成试听…';showAudio(null);const ticket=previewTicket;refresh();try{const result=await api('preview',{id:state.selected,speech});if(ticket===previewTicket){showAudio(result.audio);message='正在试听。';}else message='试听已取消。';}catch(e){error=e.message;}finally{working=false;refresh();}}
 async function saveSpeech(){
  if(working||!draftSpeech)return;
  working=true;error='';message='';refresh();
  try{
   state=await api('speech',draftSpeech);
   draftSpeech=null;
   window.coachSpeech.invalidate('朗读节奏已调整。');
   message='已保存朗读节奏。';
  }catch(e){error=e.message;}
  finally{working=false;refresh();}
 }
 function speechControls(){
  const speech=draftSpeech||state.speech||defaultSpeech;
  const disabled=working||!state.speech?'disabled':'';
  const previewDisabled=working||!state.voices.length?'disabled':'';
  return `<div class="glass-card speech-rhythm">
   <h3>朗读节奏</h3>
   <label class="speech-slider"><span>语速 <output id="speech-speed-value">${speech.speed_percent}%</output></span>
    <input id="speech-speed" aria-label="语速百分比" type="range" min="75" max="125" value="${speech.speed_percent}" ${disabled}></label>
   <label class="speech-slider"><span>额外句间停顿 <output id="speech-pause-value">${speech.pause_ms} 毫秒</output></span>
    <input id="speech-pause" aria-label="额外句间停顿毫秒数" type="range" min="0" max="500" step="10" value="${speech.pause_ms}" ${disabled}></label>
   <div class="participant-actions">
    <button class="ui-action" data-speech-preview ${previewDisabled}>试听调整</button>
    <button class="ui-action" data-speech-default ${previewDisabled}>试听默认</button>
    <button class="ui-action" data-speech-reset ${disabled}>恢复默认</button>
    <button class="ui-action primary" data-speech-save ${disabled||(!draftSpeech?'disabled':'')}>保存节奏</button>
   </div>
   <p class="help">${escape(working?'正在处理…':message)}</p>
   ${error?`<p class="help">${escape(error)}</p>`:''}
  </div>`;
 }
 function html(){return `<section data-voice-settings><div class="page-kicker">PREFERENCES / VOICE</div><h2>语音与音色</h2><p class="page-description">即时切换已安装 Piper 音色，保留当前聊天与实时麦克风。</p><div class="glass-card"><h3>教练声音</h3><label class="setting-field">当前音色<select aria-label="当前音色" id="voice-select" ${working||!state.voices.length?'disabled':''}>${options()||'<option>尚无可用音色</option>'}</select></label><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="ui-action" data-voice-preview ${working||!state.voices.length?'disabled':''}>▷ 试听当前音色</button><button class="ui-action" data-voice-stop>停止播放</button><button class="ui-action" data-voice-refresh ${working?'disabled':''}>刷新已安装音色</button></div><p class="help" role="status" style="margin-top:16px">${escape(working?'正在处理音色…':message)}</p>${error?`<p class="stage-note" role="alert">${escape(error)}</p>`:''}</div>${speechControls()}<div class="glass-card"><h3>已安装 · ${state.voices.length}</h3>${state.voices.map(v=>`<div class="setting-row"><div><strong data-content>${escape(v.name)}</strong><p class="help">${escape(v.source)}</p></div><span class="badge">${v.id===state.selected?'正在使用':'可切换'}</span></div>`).join('')||'<p class="help">安装内置语音环境后可使用默认音色。</p>'}</div><div class="glass-card"><h3>音频设备</h3><div class="setting-row"><div><strong>麦克风与扬声器</strong><p class="help">当前使用系统默认的麦克风和扬声器。</p></div><span class="badge">系统默认</span></div></div><p class="help">选择后自动应用，无需重启。加载失败保留原音色；切换会停止当前播放并丢弃过期音频，聊天文字保留。</p><p class="stage-note">此处管理已安装音色。可在音色市场下载，或将匹配的 .onnx 与 .onnx.json 放入应用用户数据目录的 voices 文件夹，再刷新。</p></section>`;}
 function mount(root,rerender){
  notify=()=>{if(root.querySelector('[data-voice-settings]'))rerender();};
  root.querySelector('#voice-select').onchange=e=>select(e.target.value);
  root.querySelector('[data-voice-preview]').onclick=()=>preview();
  root.querySelector('[data-voice-stop]').onclick=()=>{showAudio(null);message='播放已停止。';refresh();};
  root.querySelector('[data-voice-refresh]').onclick=load;
  const save=root.querySelector('[data-speech-save]');
  for(const [id,key,unit] of [['speech-speed','speed_percent','%'],['speech-pause','pause_ms',' 毫秒']]){
   const slider=root.querySelector('#'+id);
   slider.oninput=()=>{
    draftSpeech={...(draftSpeech||state.speech||defaultSpeech),[key]:Number(slider.value)};
    root.querySelector('#'+id+'-value').value=slider.value+unit;
    save.disabled=false;
   };
  }
  root.querySelector('[data-speech-preview]').onclick=()=>preview(draftSpeech||state.speech);
  root.querySelector('[data-speech-default]').onclick=()=>preview(defaultSpeech);
  root.querySelector('[data-speech-reset]').onclick=()=>{draftSpeech={...defaultSpeech};refresh();};
  save.onclick=saveSpeech;
  if(!loaded&&!error)load();
 }
 load();
 return {html,mount,reload:load,select,get selected(){return state.selected;},audioChanged(){previewTicket++;}};
})();
