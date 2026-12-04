const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const pages=[...fs.readFileSync('index.html','utf8').matchAll(/<script id="([^"]+)">([\s\S]*?)<\/script>/g)];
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
  let node, late, networkTurns=0, transcriptions=0;
  const answer=data=>({ok:true,json:async()=>data});
  function el(id){
    if(!elements.has(id))elements.set(id,{value:id==='scene'?'lab':'',checked:true,textContent:'',pause(){this.playing=false;},load(){},removeAttribute(k){delete this[k];},play(){this.playing=true;return Promise.resolve();}});
    return elements.get(id);
  }
  const loc={Blob,AbortController,URL,document:{getElementById:el},
    navigator:{mediaDevices:{getUserMedia:async()=>({getTracks:()=>[track]})}},
    window:{addEventListener(){}},
    AudioContext:class{constructor(){this.audioWorklet={addModule:async()=>{}};this.sampleRate=48000;this.destination={};}
      async resume(){} async close(){this.closed=true;} createMediaStreamSource(){return {connect:n=>n};} createGain(){return {gain:{},connect:n=>n};}},
    AudioWorkletNode:class{constructor(){node=this;this.port={};}connect(n){return n;}disconnect(){this.disconnected=true;}},
    FileReader:class{readAsDataURL(blob){blob.arrayBuffer().then(x=>{this.result='data:audio/wav;base64,'+Buffer.from(x).toString('base64');this.onload();},()=>this.onerror());}},
    fetch:(url,opt)=>{
      const data=JSON.parse(opt.body);calls.push({url,data,signal:opt.signal});
      if(url.endsWith('transcribe')){transcriptions++;return Promise.resolve(answer({text:'I said sentence '+transcriptions}));}
      networkTurns++;
      if(networkTurns===2)return new Promise(resolve=>{late=resolve;});
      return Promise.resolve(answer({reply:'Coach answer '+networkTurns,audio:'AAA='}));
    }};
  Object.assign(loc.window,{AudioContext:loc.AudioContext,AudioWorkletNode:loc.AudioWorkletNode});
  const local=vm.createContext(loc);
  vm.runInContext(wrap['live-core'],local);vm.runInContext(wrap['app-ui'],local);
  await el('live').onclick();
  assert.equal(el('live').textContent,'关闭实时语音');
  const feed=(count,rms)=>{for(let n=0;n<count;n++)node.port.onmessage({data:{buf:frame,rms}});};
  const finish=async()=>{feed(23,.001);await tick();await tick();};
  feed(8,.09);await finish();
  assert.ok(el('audio').playing);assert.match(el('log').textContent,/Coach answer 1/);
  feed(4,.09);
  assert.equal(el('audio').playing,false,'speech interrupts active playback');
  feed(4,.09);await finish();
  assert.equal(networkTurns,2);
  const stale=calls.at(-1).signal;
  feed(8,.09);assert.ok(stale.aborted);
  await finish();
  assert.match(el('log').textContent,/Coach answer 3/);
  late(answer({reply:'stale result',audio:'AAAA'}));await tick();await tick();
  assert.doesNotMatch(el('log').textContent,/stale result/);
  await el('live').onclick();
  assert.ok(track.stopped);assert.equal(node.port.onmessage,null);
  assert.equal(el('rec').disabled,false);assert.equal(el('audio').playing,false);
  console.log('PASS UI auto-submit, barge-in pauses audio, stale response discarded, mic stops; manual control restored');
})().catch(e=>{console.error(e);process.exitCode=1;});

