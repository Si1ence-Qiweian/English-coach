'use strict';
window.coachConnections=(()=>{
 let loaded=false,loading=false,error='',working=false,selected='ollama',current='ollama';
 let profiles={ollama:{base_url:'http://127.0.0.1:11434',model:'qwen3:8b'},cloud:{base_url:'',model:'',response_mode:'json_object'}};
 const cloudServices=[
  {name:'OpenAI',url:'https://api.openai.com/v1'},
  {name:'DeepSeek',url:'https://api.deepseek.com'},
  {name:'硅基流动（中国区）',url:'https://api.siliconflow.cn/v1'},
  {name:'OpenRouter',url:'https://openrouter.ai/api/v1'}
 ];
 const normalizedUrl=value=>value.trim().replace(/\/+$/,'');
 const serviceFor=url=>cloudServices.find(service=>service.url===normalizedUrl(url));
 let savedCloud={...profiles.cloud};
 let result='',models=[],consent=false,notify=null;
 let health='checking',healthMessage='正在检查模型连接…',healthTicket=0,savedKey='';
 const profileKey=(provider,p)=>JSON.stringify([provider,p.base_url,p.model,p.response_mode||'json_object']);
 const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 async function api(action,data={}){const r=await fetch('/api/connection/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const value=await r.json();if(!r.ok)throw Error(value.error||'连接操作失败。');return value;}
 function indicator(){const label=document.querySelector('.local-label');if(!label)return;label.replaceChildren();const dot=document.createElement('span');dot.className='dot';dot.setAttribute('aria-hidden','true');const name=current==='cloud'?'云端 API':'本地 Ollama';label.dataset.connection=health;label.title=healthMessage;label.setAttribute('aria-label',name+'：'+healthMessage);label.append(dot,document.createTextNode(name));}
 function accept(state){healthTicket++;current=state.provider;profiles=state.profiles;savedCloud={...profiles.cloud};savedKey=profileKey(current,profiles[current]);error=state.warning||'';loaded=true;health='checking';healthMessage='正在检查模型连接…';indicator();}
 async function check(){const ticket=++healthTicket,key=savedKey;health='checking';healthMessage='正在检查模型连接…';indicator();try{const value=await api('health');if(ticket!==healthTicket||key!==savedKey)return;health=value.ok?'connected':'failed';healthMessage=value.message||'连接检查失败。';}catch(e){if(ticket!==healthTicket||key!==savedKey)return;health='failed';healthMessage=e.message;}indicator();}
 async function load(){if(loading)return;loading=true;try{accept(await api('get'));selected=current;void check();}catch(e){error=e.message;health='failed';healthMessage=e.message;indicator();}finally{loading=false;notify?.();}}
 function html(){const p=profiles[selected],cloud=selected==='cloud',disabled=working||!loaded?'disabled':'';
 const service=cloud&&serviceFor(p.base_url);
 const modelInput=`<label class="setting-field">模型名称<input ${disabled} id="connection-model" aria-label="模型名称" value="${escape(p.model)}" placeholder="输入准确模型 ID" maxlength="128"></label>`;
 const modelPicker=models.length?`<label class="setting-field" data-model-list>${cloud?'选择云端模型':'已安装的本地模型'}<select ${disabled} id="connection-models" aria-label="${cloud?'选择云端模型':'已安装的本地模型'}"><option value="" disabled ${models.includes(p.model)?'':'selected'}>选择模型</option>${models.map(m=>`<option data-content value="${escape(m)}" ${p.model===m?'selected':''}>${escape(m)}</option>`).join('')}</select></label>`:'';
 const responseFormat=`<label class="setting-field">JSON 输出格式<select ${disabled} id="connection-format" aria-label="JSON 输出格式"><option value="json_object" ${p.response_mode==='json_schema'?'':'selected'}>JSON 模式（兼容优先）</option><option value="json_schema" ${p.response_mode==='json_schema'?'selected':''}>严格 Schema（需模型支持）</option></select></label>`;
 return `<section data-connection-root><div class="page-kicker">PREFERENCES / CONNECTION</div><h2>模型连接</h2><p class="page-description">当前：${current==='cloud'?'云端 API':'本地 Ollama'}。保存后从下一条消息生效，保留当前对话。</p>
 <div class="choice-grid"><button ${disabled} class="choice ${cloud?'':'active'}" data-connection-provider="ollama" aria-pressed="${!cloud}"><strong>◉ 本地 Ollama</strong><span>连接本机或局域网模型服务</span></button><button ${disabled} class="choice ${cloud?'active':''}" data-connection-provider="cloud" aria-pressed="${cloud}"><strong>↗ 云端 API</strong><span>OpenAI 兼容 Chat Completions</span></button></div>
 <div class="glass-card"><h3>${cloud?'OpenAI 兼容连接':'Ollama 连接'} <span class="badge">${selected===current?'当前使用':'编辑配置'}</span></h3>
 ${cloud?`<label class="setting-field">服务供应商<select ${disabled} id="cloud-service" aria-label="服务供应商"><option value="" ${service?'':'selected'}>自定义 OpenAI 兼容服务</option>${cloudServices.map(item=>`<option value="${item.url}" ${item===service?'selected':''}>${item.name}</option>`).join('')}</select></label>`:''}
 <label class="setting-field" ${service?'hidden':''}>服务地址<input ${disabled} id="connection-url" aria-label="服务地址" value="${escape(p.base_url)}" placeholder="${cloud?'https://api.example.com/v1':'http://127.0.0.1:11434'}" autocomplete="off" maxlength="2048"></label>
 ${cloud?`<label class="setting-field">API Key<input ${disabled} type="password" id="connection-key" aria-label="API Key" value="${escape(p.api_key||'')}" placeholder="${p.has_key?'已安全保存；留空保留原密钥':'输入 API Key（无需密钥的服务可留空）'}" autocomplete="off" maxlength="8192"></label><label class="help"><input ${disabled} id="connection-clear" type="checkbox" ${p.clear_key?'checked':''}> 删除已保存密钥</label>`:''}
 ${!service?modelInput:''}
 ${cloud?`<p class="help"><button ${disabled} class="ui-action" data-connection-action="models">${models.length?'刷新模型列表':'获取模型列表'}</button></p>`:''}
 ${modelPicker}
 ${service?`<details class="connection-advanced"><summary>高级设置</summary>${modelInput}${responseFormat}</details>`:cloud?responseFormat:''}
 <div style="display:flex;gap:8px;flex-wrap:wrap">${cloud?'':`<button ${disabled} class="ui-action" data-connection-action="models">获取本地模型</button>`}<button ${disabled} class="ui-action" data-connection-action="test">测试连接</button><button ${disabled} class="ui-action primary" data-connection-action="save">保存并使用</button></div>
 <p role="status" class="help" style="margin-top:16px">${escape(working?'正在处理，请稍候…':result)}</p></div>
 ${cloud?`<div class="glass-card"><label class="help"><input ${disabled} id="connection-consent" type="checkbox" ${consent?'checked':''}> 我了解：使用云端时，当前对话的最近上下文、自定义情景和复盘所需文字会发送给此服务。录音仍在本机处理。</label><p class="help">测试连接只发送独立问候；保存和测试不会发送当前聊天。更换服务地址需重新输入密钥。</p></div>`:'<p class="help">仅列出本地模型，不使用 Ollama cloud 模型。测试会执行一次短回复以验证模型可用性。</p>'}
 <p class="help">API Key 通过 Windows 当前用户加密后保存，不返回给界面。JSON 格式不兼容时，可更换输出格式或模型。</p>
 ${error?`<p class="stage-note" role="alert">${escape(error)}</p>`:''}${!loaded?'<button class="ui-action" data-connection-retry>重新读取配置</button>':''}</section>`;
 }
 function mount(root,refresh,transition=refresh){
  notify=()=>{if(root.querySelector('[data-connection-root]'))refresh();};
  if(!loaded&&!error)load();
  root.querySelector('[data-connection-retry]')?.addEventListener('click',load);
  const p=profiles[selected];
  const input=(id,fn)=>root.querySelector('#'+id)?.addEventListener('input',e=>fn(e.target));
  function clearModels(){models=[];const list=root.querySelector('[data-model-list]');if(list)list.hidden=true;}
  root.querySelector('#cloud-service')?.addEventListener('change',event=>{
   const url=event.target.value;
   const restore=url ? normalizedUrl(savedCloud.base_url)===url : !serviceFor(savedCloud.base_url);
   profiles.cloud=restore?{...savedCloud}:{base_url:url,model:'',response_mode:'json_object'};
   models=[];consent=false;result='';error='';
   refresh();
   root.querySelector('#cloud-service + .glass-select')?.focus();
  });
  input('connection-url',x=>{
   if(normalizedUrl(p.base_url)!==normalizedUrl(x.value)){
    clearModels();
    if(selected==='cloud'){
     p.has_key=normalizedUrl(x.value)===normalizedUrl(savedCloud.base_url)&&savedCloud.has_key;
     p.api_key='';p.clear_key=false;consent=false;
     root.querySelector('#connection-key').value='';
     root.querySelector('#connection-key').placeholder=p.has_key?'已安全保存；留空保留原密钥':'地址已更改，请重新输入密钥';
     root.querySelector('#connection-clear').checked=false;
     root.querySelector('#connection-consent').checked=false;
    }
   }
   p.base_url=x.value;
  });
  input('connection-model',x=>p.model=x.value);input('connection-key',x=>{clearModels();p.api_key=x.value;p.clear_key=false;const box=root.querySelector('#connection-clear');if(box)box.checked=false;});
  root.querySelector('#connection-models')?.addEventListener('change',e=>{p.model=e.target.value;root.querySelector('#connection-model').value=p.model;});
  input('connection-format',x=>p.response_mode=x.value);input('connection-clear',x=>{clearModels();p.clear_key=x.checked;if(x.checked){p.api_key='';root.querySelector('#connection-key').value='';}});input('connection-consent',x=>consent=x.checked);
  root.querySelector('#connection-key')?.addEventListener('keydown',event=>{
   if(event.key==='Enter'&&!event.isComposing){event.preventDefault();root.querySelector('[data-connection-action=models]')?.click();}
  });
  root.querySelectorAll('[data-connection-provider]').forEach(b=>b.onclick=()=>{if(selected===b.dataset.connectionProvider)return;selected=b.dataset.connectionProvider;error='';result='';models=[];transition();});
  root.querySelectorAll('[data-connection-action]').forEach(b=>b.onclick=async()=>{
   const action=b.dataset.connectionAction;
   if(working)return;
   const cloud=selected==='cloud';
   if(cloud&&action==='models'&&serviceFor(p.base_url)&&!p.api_key?.trim()&&(!p.has_key||p.clear_key)){
    error='请输入该供应商的 API Key，再获取模型列表。';refresh();root.querySelector('#connection-key')?.focus();return;
   }
   if(action==='save'&&selected==='cloud'&&!consent){error='请先确认云端文字发送说明。';refresh();return;}
   working=true;error='';result='';const data={...p,provider:selected};refresh();
   const updateHealth=action==='test'&&profileKey(selected,p)===savedKey&&!p.api_key&&!p.clear_key;
   const testTicket=updateHealth?++healthTicket:0;
   if(updateHealth){health='checking';healthMessage='正在检查模型连接…';indicator();}
   try{const value=await api(action,data);if(action==='save'){accept(value);result='已保存；下一条消息使用新连接。';void check();}else if(action==='models'){models=value.models;result=models.length?'已获取 '+models.length+' 个模型，请从下拉列表选择。':cloud?'服务未返回模型，可以手动填写模型 ID。':'服务可用，但没有已安装的本地模型。';}else result=value.message;}
   catch(e){error=e.message;if(updateHealth&&testTicket===healthTicket){health='failed';healthMessage=e.message;indicator();}}
   finally{if(updateHealth&&testTicket===healthTicket&&!error){health='connected';healthMessage=result||'已连接';indicator();}working=false;if(root.querySelector('[data-connection-root]')){refresh();if(action==='models'&&models.length)root.querySelector('#connection-models + .glass-select')?.focus();}}
  });
 }
 indicator();load();
 return {html,mount,recheck:check};
})();
