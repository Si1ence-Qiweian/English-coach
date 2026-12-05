const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const pages=[...fs.readFileSync(require('node:path').resolve(__dirname,'../../backend/index.html'),'utf8').matchAll(/<script id="([^"]+)">([\s\S]*?)<\/script>/g)];
assert.deepEqual(pages.map(p=>p[1]),['live-core','app-ui']);
const wrap=Object.fromEntries(pages.map(p=>[p[1],p[2]]));
const tick=()=>new Promise(resolve=>setImmediate(resolve));

(async()=>{
  const box=vm.createContext({Blob,AbortController});
  vm.runInContext(wrap['live-core']+'\nthis.parts={SpeechSegments,makeWav,TurnGate};',box);
  const {SpeechSegments,makeWav,TurnGate}=box.parts;
  let starts=0, ends=[];
  const seg=new SpeechSegments(48000,{onStart:()=>starts++,onEnd:c=>ends.push(c)});
  const frame=new Float32Array(1536);
  for(let i=0;i<30;i++)seg.push(frame,.003);
  for(let i=0;i<3;i++)seg.push(frame,.08);
  assert.equal(starts,0,'short spike must not interrupt');
  seg.push(frame,.003);
  for(let i=0;i<8;i++)seg.push(frame,.08);
  assert.equal(starts,1);
  for(let i=0;i<22;i++)seg.push(frame,.003);
  assert.equal(ends.length,0);
  seg.push(frame,.003);
  assert.equal(ends.length,1);assert.ok(ends[0].length>=32);
  const wav=Buffer.from(await makeWav(ends[0],48000).arrayBuffer());
  assert.equal(wav.toString('ascii',0,4),'RIFF');
  assert.equal(wav.readUInt32LE(24),48000);
  assert.equal(wav.readUInt32LE(40),wav.length-44);
  const gate=new TurnGate(); const first=gate.replace(), old=gate.controller.signal;
  const second=gate.replace(); assert.ok(old.aborted);assert.equal(gate.current(first),false);assert.ok(gate.current(second));
  gate.cancel(); assert.equal(gate.current(second),false);
  console.log('PASS speech threshold, silence ending, WAV header, stale-turn cancellation');

  const elements=new Map(), calls=[], track={stopped:false,stop(){this.stopped=true;}};
  let node, late, networkTurns=0, transcriptions=0, micLater;
  const answer=data=>({ok:true,json:async()=>data});
  function element(){
    return {value:'',checked:true,textContent:'',dataset:{},children:[],attrs:{},open:false,
      style:{setProperty(k,v){this[k]=v;}},classList:{toggle(){}},querySelectorAll(){return [];},
      append(...children){this.children.push(...children);},focus(){this.focused=true;},
      setAttribute(k,v){this.attrs[k]=v;},getAttribute(k){return this.attrs[k]??this[k];},
      showModal(){this.open=true;},close(){this.open=false;},
      pause(){const was=this.playing;this.playing=false;if(was)this.onpause?.();},load(){},
      removeAttribute(k){delete this[k];},play(){this.playing=true;this.onplaying?.();return Promise.resolve();}};
  }
  function el(id){
    if(!elements.has(id)){const x=element();if(id==='scene')x.value='lab';elements.set(id,x);}
    return elements.get(id);
  }
  class Recorder{start(){this.state='recording';}stop(){this.state='inactive';this.ondataavailable?.({data:new Blob(['test audio'])});this.onstop?.();}}
  const loc={Blob,AbortController,URL,setTimeout,clearTimeout,document:{getElementById:el,createElement:element,body:element()},
    navigator:{mediaDevices:{getUserMedia:()=>micLater?micLater:Promise.resolve({getTracks:()=>[track]})}},
    window:{addEventListener(){},matchMedia(){return {matches:false,addEventListener(){}};}},
    AudioContext:class{constructor(){this.audioWorklet={addModule:async()=>{}};this.sampleRate=48000;this.destination={};}
      async resume(){} async close(){this.closed=true;} createMediaStreamSource(){return {connect:n=>n};} createGain(){return {gain:{},connect:n=>n};}},
    AudioWorkletNode:class{constructor(){node=this;this.port={};}connect(n){return n;}disconnect(){this.disconnected=true;}},
    MediaRecorder:Recorder,
    FileReader:class{readAsDataURL(blob){blob.arrayBuffer().then(x=>{this.result='data:audio/wav;base64,'+Buffer.from(x).toString('base64');this.onload();},()=>this.onerror());}},
    fetch:(url,opt)=>{
      const data=JSON.parse(opt.body);calls.push({url,data,signal:opt.signal});
      if(url.endsWith('transcribe')){transcriptions++;return Promise.resolve(answer({text:'I said sentence '+transcriptions}));}
      networkTurns++;
      if(networkTurns===2)return new Promise(resolve=>{late=resolve;});
      return Promise.resolve(answer({reply:'Coach answer '+networkTurns,audio:'AAA='}));
    }};
  Object.assign(loc.window,{AudioContext:loc.AudioContext,AudioWorkletNode:loc.AudioWorkletNode,MediaRecorder:Recorder});
  const local=vm.createContext(loc);
  vm.runInContext(wrap['live-core'],local);vm.runInContext(wrap['app-ui'],local);
  await el('live').onclick();
  assert.equal(el('live-label').textContent,'关闭实时语音');
  assert.equal(el('voice-stage').hidden,false);
  assert.equal(el('orb').dataset.phase,'idle');assert.equal(el('conversation-panel').inert,true);assert.equal(el('live').hidden,true);
  const transcript=()=>el('log').children.map(msg=>msg.children[1].textContent).join(' ');
  const feed=(count,rms)=>{for(let n=0;n<count;n++)node.port.onmessage({data:{buf:frame,rms}});};
  const finish=async()=>{feed(23,.001);await tick();await tick();};
  feed(8,.09);
  assert.equal(el('orb').dataset.phase,'listening');
  assert.ok(Number(el('orb').style['--level'])>0.40);
  await finish();
  assert.equal(el('orb').dataset.phase,'speaking');
  assert.ok(el('audio').playing);assert.match(transcript(),/Coach answer 1/);
  feed(4,.09);
  assert.equal(el('audio').playing,false,'speech interrupts active playback');
  feed(4,.09);await finish();
  assert.equal(networkTurns,2);
  const stale=calls.at(-1).signal;
  feed(8,.09);assert.ok(stale.aborted);
  await finish();
  assert.match(transcript(),/Coach answer 3/);
  late(answer({reply:'stale result',audio:'AAAA'}));await tick();await tick();
  assert.doesNotMatch(transcript(),/stale result/);
  let cancelled=false;
  el('voice-stage').onkeydown({key:'Escape',preventDefault(){cancelled=true;},stopPropagation(){}});
  assert.ok(cancelled);assert.equal(el('voice-stage').hidden,true);assert.equal(el('live').hidden,false);assert.ok(el('live').focused);
  assert.ok(track.stopped);assert.equal(node.port.onmessage,null);assert.equal(el('conversation-panel').inert,false);
  assert.equal(el('rec').disabled,false);assert.equal(el('audio').playing,false);
  let unblock;micLater=new Promise(resolve=>{unblock=resolve;});
  track.stopped=false;
  const starting=el('live').onclick();await tick();
  assert.equal(el('voice-stage').hidden,false);
  el('voice-stage').onkeydown({key:'Escape',preventDefault(){},stopPropagation(){}});
  unblock({getTracks:()=>[track]});await starting;
  assert.equal(el('voice-stage').hidden,true);
  assert.ok(track.stopped,'late mic permission is released after dismissal');
  assert.equal(el('rec').disabled,false);
  micLater=null;track.stopped=false;
  await el('rec').onclick();assert.equal(el('rec').disabled,false);assert.equal(el('rec').getAttribute('aria-pressed'),'true');
  el('rec').onclick();await tick();await tick();await tick();
  assert.ok(track.stopped);assert.equal(el('rec').getAttribute('aria-pressed'),'false');assert.ok(el('draft').value.includes('sentence'));
  el('voice-toggle').onclick();assert.equal(el('voice').checked,false);assert.equal(el('voice-toggle').getAttribute('aria-pressed'),'false');
  el('voice-toggle').onclick();assert.equal(el('voice').checked,true);assert.equal(el('voice-toggle').getAttribute('aria-pressed'),'true');
  console.log('PASS voice dialog, phases, RMS, Escape and cancelled permission');
  console.log('PASS one-button recording start/stop and coach playback toggle');
  console.log('PASS UI auto-submit, barge-in pauses audio, stale response discarded, mic stops; manual control restored');
})().catch(e=>{console.error(e);process.exitCode=1;});
