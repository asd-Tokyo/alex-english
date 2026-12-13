const CDN='https://cdn.jsdelivr.net/npm/@wllama/wllama@4.0.0/esm/';
const models={
 lite:{label:'Lite',size:400,name:'Qwen2.5-0.5B-Instruct-Q4_K_M.gguf',repo:'Qwen2.5-0.5B-Instruct-GGUF'},
 litePlus:{label:'Lite Plus',size:506,name:'Qwen_Qwen3-0.6B-Q4_K_M.gguf',repo:'Qwen_Qwen3-0.6B-GGUF'},
 standardCompact:{label:'Standard Compact',size:764,name:'google_gemma-3-1b-it-Q4_K_M.gguf',repo:'google_gemma-3-1b-it-GGUF'},
 standard:{label:'Standard',size:990,name:'Qwen2.5-1.5B-Instruct-Q4_K_M.gguf',repo:'Qwen2.5-1.5B-Instruct-GGUF'}
};
for(const m of Object.values(models))m.url=`https://huggingface.co/bartowski/${m.repo}/resolve/main/${m.name}`;
const $=id=>document.getElementById(id), selected=()=>document.querySelector('input[name=model]:checked').value;
let lib, manager, engine, ready=false, busy=false, current='', history=[], controller, lastAnswer='', recognition=null, preparing=false, tts=false, live=false, liveTimer=null, speechEpoch=0, micEpoch=0, micTimer=null, utterance=null, stopMicNow=null;
const setStatus=(t,error=false)=>{$('status').textContent=t;$('status').classList.toggle('error',error)};
const selectedModel=()=>models[selected()];
const voiceMode=()=>$('chatMode').value==='voice';
function updateRate(){const v=Number($('rate').value);$('rateValue').textContent=v.toFixed(2)+'×';$('rate').setAttribute('aria-valuetext',v.toFixed(2)+'倍');}
function controls(){
 const audio=voiceMode();
 $('voicePanel').hidden=!audio;$('voiceSettings').hidden=!audio;$('rateControl').hidden=!audio;$('mic').hidden=!audio;
 $('chat').classList.toggle('text-mode',!audio);
 $('modeHint').textContent=audio?'音声と文字入力が使えます。Alexの応答を読み上げます。':'文字入力・文字応答のみ。マイクと自動読み上げは停止します。会話履歴はそのままです。';
 const locked=busy||preparing||!!recognition||tts||live;
 $('gemmaConsent').hidden=selected()!=='standardCompact';$('acceptGemma').disabled=locked||(ready&&current==='standardCompact');
 for(const id of ['cached','download','check','local','remove','unload','backend','threads','file','reset','topic','level'])$(id).disabled=locked;
 document.querySelectorAll('input[name=model]').forEach(x=>x.disabled=locked);
 if(selected()==='standardCompact'&&!$('acceptGemma').checked){for(const id of ['cached','download','local'])$(id).disabled=true;}
 $('message').disabled=busy||preparing||!!recognition;
 for(const id of ['send','help','start'])$(id).disabled=!ready||busy||preparing||!!recognition;
 $('mic').disabled=!audio||busy||preparing||!!recognition?.transcribing; $('mic').textContent=recognition?.transcribing?'文字起こし中…':recognition?'■ 話し終わった':'🎙 話す'+(tts?'（割り込み）':ready?'':'・認識テスト');
 $('stop').disabled=!controller&&!tts&&!recognition&&!preparing&&!live;
 $('live').disabled=!audio||(!live&&(!ready||busy||preparing||!!recognition||!voiceSupported()));
 $('live').textContent=live?'■ 連続音声会話を終了':'連続音声会話を開始';
 $('live').setAttribute('aria-pressed',String(live));
 for(const id of ['lang','allowCloud','installSpeech','checkSpeech','autoSend'])$(id).disabled=!audio||live||preparing||!!recognition;
 $('allowCloud').disabled=!audio||$('lang').value==='auto'||live||preparing||!!recognition; $('installSpeech').disabled=!audio||busy||live||preparing||!!recognition||tts; $('voicePreview').disabled=!audio||busy||preparing||!!recognition||live; $('voiceSelect').disabled=!audio||tts||busy||preparing||!!recognition||live;
 $('voiceMode').textContent=!audio?'文字モード':live?'連続会話：ON（交互通話）': '連続会話：OFF';
}
function env(){ $('env').textContent=`WebGPU: ${navigator.gpu?'認識あり':'なし'} / マルチスレッド条件: ${crossOriginIsolated?'あり':'なし（1スレッドで実行）'} / 論理CPU: ${navigator.hardwareConcurrency||'不明'}`; }
async function setup(){if(!isSecureContext)throw Error('HTTPSまたはlocalhostで開いてください。');if(!lib)lib=await import(CDN+'index.js');if(!manager)manager=new lib.ModelManager();}
async function lookup(){await setup();const list=await manager.getModels();for(const [key,m] of Object.entries(models)){$(key+'Cache').textContent=list.some(x=>x.url===m.url)?'保存状況：保存済み':'保存状況：未保存';}return list;}
async function dispose(){ready=false;current='';if(engine){const old=engine;engine=null;await old.exit();}}
function resetChat(){history=[];lastAnswer='';$('chat').replaceChildren();$('metrics').textContent='生成時間・トークン数：—';stopTTS();}
function progress({loaded,total}){const el=$('progress');el.hidden=false;if(total>0){el.value=Math.min(100,100*loaded/total);setStatus(`取得中 ${Math.round(loaded/1e6)} / ${Math.round(total/1e6)} MB (${Math.floor(el.value)}%)`);}else{el.removeAttribute('value');setStatus(`取得中 ${Math.round(loaded/1e6)} MB`);}}
async function load(kind){if(busy)return;const key=selected(),m=models[key],file=$('file').files[0];
 if(key==='standardCompact'&&!$('acceptGemma').checked){setStatus('Gemmaの利用条件への同意が必要です。',true);return;}
 if(kind==='local'&&(!file||file.name!==m.name)){setStatus(`選択中の${m.label}には ${m.name} を指定してください。`,true);return;}
 if(kind==='download'&&!confirm(`${m.label} の未保存モデルは約${m.size}MB通信します。学校の一斉ダウンロードは避けてください。開始しますか？`))return;
 busy=true;controls();setStatus('推論エンジンを準備中…');
 let next;try{await setup();let source;if(kind==='local'){source=[file];}else{const list=await lookup();source=list.find(x=>x.url===m.url);if(!source&&kind==='cached')throw Error('保存済みモデルがありません。「取得して開始」または手元のGGUFを選択してください。');if(!source){try{await navigator.storage?.persist?.();}catch{}source=await manager.downloadModel(m.url,{progressCallback:progress});}}
 await dispose();resetChat();setStatus('モデルをメモリへ読み込み中…');
 next=new lib.Wllama({default:CDN+'wasm/wllama.wasm'},{modelManager:manager,allowOffline:true});
 const gpu=$('backend').value==='gpu';if(gpu&&!navigator.gpu)throw Error('WebGPU非対応です。CPUを選択してください。');
 const threads=crossOriginIsolated?($('threads').value==='auto'?Math.min(4,navigator.hardwareConcurrency||2):Number($('threads').value)):1;
 await next.loadModel(source,{n_ctx:1024,n_batch:32,n_ubatch:32,n_threads:threads,n_gpu_layers:gpu?999:0,flash_attn:false,jinja:true,n_parallel:1});engine=next;next=null;ready=true;current=key;setStatus(`${m.label} 起動完了 / ${gpu?'WebGPU（指定）':'CPU指定'} / ${engine.getNumThreads()}スレッド`);try{await lookup();}catch(e){console.warn(e);} $('message').focus();
 }catch(e){console.error(e);if(next)try{await next.exit();}catch{}setStatus('起動エラー：'+(e.message||e),true);}finally{busy=false;$('progress').hidden=true;controls();}}
function bubble(role,text){const box=document.createElement('article');box.className='bubble '+role;const who=document.createElement('div');who.className='who';who.textContent=role==='user'?'You':'Alex';const content=document.createElement('div');content.className='content';content.textContent=text;box.append(who,content);if(role==='assistant'){const b=document.createElement('button');b.type='button';b.textContent='▶ もう一度';b.onclick=()=>{if(!voiceMode()||busy||recognition||preparing)return;clearLiveTimer();speak(text);};box.append(b);}$('chat').querySelector('.empty')?.remove();$('chat').append(box);$('chat').scrollTop=$('chat').scrollHeight;return box;}
function prompt(user,mode){const level=$('level').value,limit=level==='A1'?25:level==='A2'?40:60;let s=`You are Alex, a fictional friendly 24-year-old Canadian in Vancouver. You work in IT and like ramen, movies, cameras and games. Talk as a friend to a Japanese student. Use safe school topics. Level ${level}. Use simple English, at most ${limit} English words. Share an opinion or experience. Ask at most one question; do not ask every turn. Do not request personal information. `;if(mode==='help'||/[\u3040-\u30ff\u3400-\u9fff]/.test(user))s+='If the learner needs Japanese help, explain briefly in Japanese and give one correct, simple English example. Keep the meaning, including time words. ';else s+='Reply in English. Recast mistakes naturally. ';if(history.slice(-4).filter(x=>x.role==='assistant').length===2&&history.filter(x=>x.role==='assistant').slice(-2).every(x=>x.content.includes('?')))s+='Do not ask any question in this reply. ';return s;}
function chatOptions(key,instruction,prior,text){
 const turns=[...prior.map(x=>({...x})),{role:'user',content:text}];
 if(key==='standardCompact'){
  // Gemma templates vary in system-role support. Fold instructions into first user turn.
  turns[0].content=instruction+'\n\nLearner: '+turns[0].content;
  return {messages:turns};
 }
 if(key==='litePlus'){
  // Qwen3 template hard switch; /no_think is a fallback for templates supporting soft switches.
  turns[turns.length-1].content+='\n/no_think';
  return {messages:[{role:'system',content:instruction},...turns],chat_template_kwargs:{enable_thinking:false}};
 }
 return {messages:[{role:'system',content:instruction},...turns]};
}
function visibleAnswer(raw,key){
 if(typeof raw!=='string')return '';
 if(key==='litePlus'){
  // Never show/read a truncated thinking block. The API may separate reasoning_content itself.
  if(/<think>/i.test(raw)&&!/<\/think>/i.test(raw))return '';
  raw=raw.replace(/<think>[\s\S]*?<\/think>/gi,'').replace(/^[\s\S]*?<\/think>/i,'');
 }
 return raw.trim();
}
async function send(text,mode='normal'){text=text.trim().slice(0,240);if(!ready||busy||recognition||preparing||!text)return;clearLiveTimer();stopTTS();busy=true;controller=new AbortController();controls();bubble('user',text);const prior=history.slice(-4);const options=chatOptions(current,prompt(text,mode),prior,text);const t=performance.now();setStatus(`${models[current].label}：考えています…`);
 try{const res=await engine.createChatCompletion({...options,max_tokens:mode==='help'||/[\u3040-\u30ff\u3400-\u9fff]/.test(text)?100:80,temperature:0.55,top_p:0.9,stream:false,abortSignal:controller.signal});if(controller.signal.aborted)throw new DOMException('Stopped','AbortError');const raw=res.choices?.[0]?.message?.content;const answer=visibleAnswer(raw,current);if(!answer)throw Error(current==='litePlus'?'Qwen3の応答本文がありません。非思考設定の互換性を確認するか、Liteを試してください。':'空の応答です。');history.push({role:'user',content:text},{role:'assistant',content:answer});history=history.slice(-8);lastAnswer=answer;bubble('assistant',answer);const sec=(performance.now()-t)/1000,n=res.usage?.completion_tokens; $('metrics').textContent=`応答全体 ${sec.toFixed(2)} 秒${typeof n==='number'?` / ${n} tokens / 平均 ${(n/Math.max(sec,.001)).toFixed(1)} tokens/s（入力処理を含む）`:''}`;setStatus('会話できます。');if(voiceMode())speak(answer);
 }catch(e){console.error(e);setStatus(controller.signal.aborted?'生成を停止しました。':'生成エラー：'+(e.message||e),!controller.signal.aborted);pauseLive();}finally{controller=null;busy=false;controls();scheduleLive();}}
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
const voiceSupported=()=>$('lang').value==='auto'?!!(navigator.mediaDevices?.getUserMedia&&window.MediaRecorder&&window.AudioContext&&window.Worker):!!SR;
function refreshVoices(){const select=$('voiceSelect'),prev=select.value;select.replaceChildren();const add=(value,text)=>{const o=document.createElement('option');o.value=value;o.textContent=text;select.append(o);};add('','自動選択（端末内）');for(const v of window.speechSynthesis?.getVoices()||[])if(v.localService&&/^en/i.test(v.lang))add(v.voiceURI,`${v.name} (${v.lang})`);if([...select.options].some(o=>o.value===prev))select.value=prev;}
window.speechSynthesis?.addEventListener('voiceschanged',refreshVoices);refreshVoices();
$('voicePreview').onclick=()=>{if(voiceMode()&&!busy&&!recognition&&!preparing&&!live)speak('Hello! I am Alex. Nice to meet you.');};
$('lang').onchange=()=>{controls();$('asrStatus').textContent=$('lang').value==='auto'?(asrReady?'Whisper準備完了。':'日英自動：初回のみ音声モデルの取得が必要です。'):'ブラウザ音声認識：言語を固定。端末内が使えない場合は外部認識の許可が必要です。';};
function logVoice(message){const el=$('voiceLog');el.textContent=(el.textContent+`[${new Date().toLocaleTimeString()}] ${message}\n`).split('\n').slice(-45).join('\n');}
function voiceStatus(message){$('voiceStatus').textContent=message;logVoice(message);}
function clearLiveTimer(){clearTimeout(liveTimer);liveTimer=null;}
function pauseLive(){live=false;clearLiveTimer();controls();}
function scheduleLive(){clearLiveTimer();if(!voiceMode()||!live||!ready||busy||tts||recognition||preparing)return;liveTimer=setTimeout(()=>{liveTimer=null;if(voiceMode()&&live&&!busy&&!tts&&!recognition&&!preparing&&ready)mic(true);},500);}
function stopTTS(){speechEpoch++;tts=false;utterance=null;window.speechSynthesis?.cancel();controls();}
function speak(text){
 if(!voiceMode())return;
 clearLiveTimer();stopTTS();
 if(!window.speechSynthesis){voiceStatus('読み上げ非対応。');pauseLive();return;}
 const voices=speechSynthesis.getVoices().filter(v=>v.localService&&/^en/i.test(v.lang));const voice=voices.find(v=>v.voiceURI===$('voiceSelect').value)||voices.find(v=>/^en[-_]US/i.test(v.lang))||voices[0];
 if(!voice){voiceStatus('端末内の英語音声が見つかりません。端末設定で英語音声を追加してください。');pauseLive();return;}
 const english=(text.match(/[A-Za-z][A-Za-z\s0-9'’.,!?;:\-]*/g)||[]).join(' ').trim();if(!english){scheduleLive();return;}
 const epoch=speechEpoch;const u=new SpeechSynthesisUtterance(english);utterance=u;u.voice=voice;u.lang=voice.lang;u.rate=Number($('rate').value);tts=true;controls();
 u.onstart=()=>{if(epoch===speechEpoch)voiceStatus(`Alexが発話中：${voice.name}`);};
 u.onend=()=>{if(epoch!==speechEpoch)return;tts=false;utterance=null;voiceStatus('Alexの発話が終了しました。');controls();scheduleLive();};
 u.onerror=e=>{if(epoch!==speechEpoch)return;tts=false;utterance=null;voiceStatus('読み上げエラー：'+e.error);pauseLive();controls();};
 try{speechSynthesis.speak(u);}catch(e){stopTTS();pauseLive();voiceStatus('読み上げエラー：'+e.message);}
}
async function localState(lang){if(!SR)return 'unsupported';const r=new SR();if(!('processLocally'in r)||typeof SR.available!=='function')return 'unsupported';try{return await Promise.race([SR.available({langs:[lang],processLocally:true}),new Promise(resolve=>setTimeout(()=>resolve('unknown'),3500))]);}catch(e){logVoice('端末内認識の確認に失敗：'+e.message);return 'unknown';}}
const recognitionErrors={'not-allowed':'マイクが許可されていません。Chromeのサイト設定とmacOSのマイク権限を確認してください。','service-not-allowed':'音声認識サービスが許可されていません。ブラウザや学校の管理設定を確認してください。','audio-capture':'マイクが見つからないか使用できません。入力装置を確認してください。','network':'外部音声認識への通信に失敗しました。接続や学校のネットワーク制限を確認してください。','no-speech':'音声を検出できませんでした。もう一度話してください。','language-not-supported':'認識言語が非対応、または端末内言語パックが未準備です。','aborted':'音声認識を中止しました。'};
function cancelMic(){micEpoch++;if(asrPending&&preparing){closeASR();$('asrStatus').textContent='準備を中止しました。';}clearTimeout(micTimer);micTimer=null;const r=recognition;recognition=null;$('micLevel').value=0;$('micLevelText').textContent='停止中';stopMicNow=null;preparing=false;if(r)try{r.abort();}catch{}controls();}
let asrWorker=null,asrReady=false,asrId=0,asrPending=null;
function closeASR(){if(asrPending){const p=asrPending;asrPending=null;clearTimeout(p.timer);p.reject(Error('音声処理を中止しました。'));}asrWorker?.terminate();asrWorker=null;asrReady=false;}
function callASR(type,extra={},transfer=[]){
 if(asrPending)throw Error('音声処理が実行中です。');
 if(!asrWorker){asrWorker=new Worker(new URL('asr-worker.js?v=0.2.3',document.baseURI),{type:'module'});asrWorker.onmessage=({data:m})=>{
  const p=asrPending;if(!p||m.id!==p.id)return;
  if(m.type==='progress'){if(Number.isFinite(m.progress))$('asrStatus').textContent=`音声モデル準備：${m.file||''} ${Math.round(m.progress)}%`;else $('asrStatus').textContent=`音声モデル準備：${m.file||m.status||''}`;return;}
  asrPending=null;clearTimeout(p.timer);m.type==='error'?p.reject(Error(m.message)):p.resolve(m);
 };asrWorker.onerror=e=>{logVoice('Whisper worker: '+e.message);closeASR();};}
 const id=++asrId;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{closeASR();},type==='prepare'?600000:90000);asrPending={id,resolve,reject,timer};try{asrWorker.postMessage({id,type,...extra},transfer);}catch(e){closeASR();}});
}
async function prepareASR(){
 if(!voiceMode())return false;
 if(asrReady){voiceStatus('日英自動認識は準備済みです。');return true;}
 if(preparing||busy||recognition)return false;
 if(!voiceSupported()){voiceStatus('マイク録音またはWeb Workerが非対応です。HTTPSのChromeなどで開いてください。');return false;}
 if(!confirm('日英自動認識用のWhisperモデルと実行ライブラリを準備します。初回は数十MB以上の追加通信が発生する場合があります。開始しますか？'))return false;
 const epoch=++micEpoch;preparing=true;controls();voiceStatus('日英自動認識を準備中…');$('asrStatus').textContent='Whisperを読み込み中…';
 try{await callASR('prepare');if(epoch!==micEpoch)return false;asrReady=true;$('asrStatus').textContent='Whisper準備完了（CPU・端末内）。';voiceStatus('日英自動認識を準備しました。「話す」を押してください。');return true;}
 catch(e){if(epoch!==micEpoch)return false;closeASR();$('asrStatus').textContent='準備失敗。再試行するか英語／日本語のブラウザ認識を選択してください。';voiceStatus('Whisper準備エラー：'+e.message);return false;}
 finally{if(epoch===micEpoch){preparing=false;controls();}}
}
async function pcm16(blob,ctx){const decoded=await ctx.decodeAudioData(await blob.arrayBuffer());const n=Math.max(1,Math.round(decoded.duration*16000));const offline=new OfflineAudioContext(1,n,16000);const src=offline.createBufferSource();src.buffer=decoded;src.connect(offline.destination);src.start();return (await offline.startRendering()).getChannelData(0);}
async function mic(automatic=false){
 if(!voiceMode())return;
 if(recognition){stopMicNow?.();return;}if(busy||preparing)return;
 if($('lang').value!=='auto'){return nativeMic(automatic);}
 clearLiveTimer();if(tts)stopTTS();
 if(!asrReady){pauseLive();await prepareASR();return;}
 if(!voiceSupported()){pauseLive();voiceStatus('マイク録音非対応。HTTPSとブラウザを確認してください。');return;}
 const epoch=++micEpoch;preparing=true;controls();voiceStatus('マイクの許可を確認しています…');
 let stream,ctx,rec,timer,session,stopped=false,heard=false,lastLoud=0,start=0,peak=0,chunks=[];
 const active=()=>epoch===micEpoch;
 const cleanup=()=>{clearInterval(timer);if(stream)stream.getTracks().forEach(t=>t.stop());$('micLevel').value=0;$('micLevelText').textContent='停止中';};
 const close=()=>{cleanup();if(ctx&&ctx.state!=='closed')ctx.close().catch(()=>{});};
 try{
  // Begin permission request immediately after user interaction.
  stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
  if(!active()){close();return;}
  ctx=new AudioContext();await ctx.resume();if(!active()){close();return;}
  const analyser=ctx.createAnalyser();analyser.fftSize=1024;ctx.createMediaStreamSource(stream).connect(analyser);const wave=new Float32Array(analyser.fftSize);
  rec=new MediaRecorder(stream);session={transcribing:false,abort(){stopped=true;close();if(rec.state!=='inactive')try{rec.stop();}catch{}if(asrPending){closeASR();$('asrStatus').textContent='音声処理を中止しました。次回は再準備してください（保存済みファイルを再利用）。';}}};
  recognition=session;preparing=false;controls();
  rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
  rec.onerror=e=>{if(!active())return;cancelMic();pauseLive();voiceStatus('録音エラー：'+(e.error?.message||'録音に失敗'));};
  rec.onstop=async()=>{
   cleanup();if(!active()||recognition!==session){close();return;}
   session.transcribing=true;controls();voiceStatus('Whisperで文字起こし中…（端末内）');
   try{
    if(!heard&&peak<.008)throw Error('マイク入力が小さいか、無音でした。入力レベルとマイク権限を確認してください。');
    const audio=await pcm16(new Blob(chunks,{type:rec.mimeType}),ctx);close();if(!active())return;
    if(audio.length<4000)throw Error('録音が短すぎます。もう一度話してください。');
    const started=performance.now();const result=await callASR('transcribe',{audio},[audio.buffer]);if(!active())return;
    const text=String(result.text||'').trim().slice(0,240);if(!text)throw Error('文字起こし結果が空でした。もう一度話してください。');
    recognition=null;stopMicNow=null;$('message').value=text;$('transcript').textContent=text;controls();
    voiceStatus('文字起こし完了（推定：'+(/[\u3040-\u30ff\u3400-\u9fff]/.test(text)?'日本語を含む':'英語など')+`） / ${((performance.now()-started)/1000).toFixed(1)}秒`);
    if(ready&&($('autoSend').checked||live)){$('message').value='';send(text);}else $('message').focus();
   }catch(e){if(!active())return;recognition=null;stopMicNow=null;pauseLive();voiceStatus('文字起こしエラー：'+e.message);controls();}finally{close();}
  };
  stopMicNow=()=>{if(stopped||!active()||rec.state==='inactive')return;stopped=true;clearInterval(timer);session.transcribing=true;controls();voiceStatus('録音を終了しています…');rec.stop();};
  rec.start();start=lastLoud=performance.now();voiceStatus('🎙 聞いています（日英自動）。話し終わると自動で文字起こしします。');
  timer=setInterval(()=>{if(!active()||stopped)return;analyser.getFloatTimeDomainData(wave);let sum=0;for(const x of wave)sum+=x*x;const rms=Math.sqrt(sum/wave.length);peak=Math.max(peak,rms);$('micLevel').value=Math.min(1,rms*7);$('micLevelText').textContent=`${Math.round(Math.min(1,rms*7)*100)}%`;const now=performance.now();if(rms>.012){heard=true;lastLoud=now;}if((heard&&now-lastLoud>1700)||(!heard&&now-start>12000)||now-start>20000)stopMicNow?.();},100);
 }catch(e){close();if(active()){cancelMic();pauseLive();voiceStatus('マイク開始エラー：'+(e.name?e.name+' — ':'')+e.message+'。Chromeのサイト設定とmacOSのマイク権限を確認してください。');}}
}

async function nativeMic(automatic=false){
 if(!voiceMode())return;
 if(recognition){stopMicNow?.();return;}if(busy||preparing)return;clearLiveTimer();
 if(!SR){pauseLive();voiceStatus('音声認識非対応。Chromeなどの対応ブラウザ、または文字入力を利用してください。');return;}
 if(tts){stopTTS();voiceStatus('Alexを中断しました。マイクに切り替えます。');}
 const epoch=++micEpoch;preparing=true;controls();voiceStatus('音声認識を準備中…');
 try{
 const r=new SR();r.lang=$('lang').value;r.interimResults=true;r.continuous=false;r.maxAlternatives=1;
 const state=await localState(r.lang);if(epoch!==micEpoch)return;logVoice('端末内音声認識の状態：'+state);
 const local=state==='available';if(!local&&!$('allowCloud').checked){preparing=false;pauseLive();voiceStatus(`端末内認識：${state}。「端末内音声認識を準備」を押すか、外部音声認識を明示的に許可してください。`);controls();return;}
 if('processLocally'in r)r.processLocally=local;
 recognition=r;preparing=false;controls();let finalText='',interimText='',failed=false,ended=false,stopping=false;const previous=$('message').value;
 const active=()=>epoch===micEpoch&&recognition===r&&!ended;
 function finish(){if(!active())return;ended=true;clearTimeout(micTimer);micTimer=null;recognition=null;stopMicNow=null;$('micLevelText').textContent='停止中';const text=finalText.trim();if(text){$('message').value=text;$('transcript').textContent=text;}else if(!interimText)$('message').value=previous;controls();
 if(failed){if(text)logVoice('確定済みの文字は入力欄に残しました。');return;}
 if(!text){if(interimText)$('message').value=interimText.trim();pauseLive();voiceStatus('確定した音声がありません。表示された文字を確認するか、もう一度話してください。');return;}
 if(ready&&($('autoSend').checked||live)){ $('message').value='';voiceStatus('音声認識完了：Alexに送信します。');send(text); }
 else{voiceStatus(ready?'音声認識完了。内容を確認して送信してください。':'音声認識テスト成功。AIを起動すると送信できます。');$('message').focus();}
 }
 stopMicNow=()=>{if(!active()||stopping)return;stopping=true;voiceStatus('音声認識を確定中…');clearTimeout(micTimer);micTimer=setTimeout(()=>{if(!active())return;failed=true;pauseLive();voiceStatus('音声認識の終了が応答しません。入力欄を確認してください。');try{r.abort();}catch{}finish();},5000);try{r.stop();}catch(e){failed=true;pauseLive();voiceStatus(e.message);finish();}};
 r.onstart=()=>{if(active())voiceStatus(local?'🎙 聞いています（端末内認識）':'🎙 聞いています（外部音声認識）');};
 r.onaudiostart=()=>{if(active()){$('micLevelText').textContent='入力開始（ブラウザ認識）';logVoice('マイク入力を開始');}};r.onspeechstart=()=>{if(active())logVoice('発話を検出');};
 r.onresult=e=>{if(!active())return;const finals=[],interims=[];for(let i=0;i<e.results.length;i++){const result=e.results[i];(result.isFinal?finals:interims).push(result[0].transcript);}finalText=finals.join(' ').trim();interimText=interims.join(' ').trim();$('message').value=[finalText,interimText].filter(Boolean).join(' ');$('transcript').textContent=$('message').value;voiceStatus(finalText&&!interimText?'認識結果を確定しました。':'音声を文字に変換中…');if(finalText&&!interimText)stopMicNow?.();};
 r.onerror=e=>{if(!active())return;failed=true;pauseLive();voiceStatus('音声認識エラー：'+e.error+' — '+(recognitionErrors[e.error]||'ブラウザの設定を確認してください。'));clearTimeout(micTimer);micTimer=setTimeout(finish,1500);};
 r.onend=finish;
 voiceStatus(local?'端末内音声認識を開始します。':'外部音声認識を開始します。');r.start();if(active())micTimer=setTimeout(()=>stopMicNow?.(),30000);
 }catch(e){if(epoch!==micEpoch)return;cancelMic();pauseLive();voiceStatus('音声認識の開始に失敗：'+(e.message||e));}
}
$('checkSpeech').onclick=async()=>{const state=$('lang').value==='auto'?(asrReady?'Whisper準備完了':'Whisper未準備'):await localState($('lang').value);let permission='確認不可';try{permission=(await navigator.permissions.query({name:'microphone'})).state;}catch{}voiceStatus(`端末内認識：${state} ／ マイク権限：${permission} ／ Web Speech API：${SR?'対応':'非対応'}`);};
$('installSpeech').onclick=async()=>{if($('lang').value==='auto'){await prepareASR();return;}if(!SR||typeof SR.install!=='function'){voiceStatus('このブラウザは端末内音声認識パックの導入に非対応です。');return;}preparing=true;controls();try{const lang=$('lang').value;const state=await localState(lang);if(state==='available'){voiceStatus('端末内音声認識はすでに利用可能です。');return;}voiceStatus('端末内音声認識パックを準備中…（追加通信が発生する場合があります）');const ok=await SR.install({langs:[lang]});voiceStatus(ok?'音声認識パック準備完了':'準備に失敗しました。');}catch(e){voiceStatus(e.message);}finally{preparing=false;controls();}};
$('clearVoiceLog').onclick=()=>{$('voiceLog').textContent='';};
$('live').onclick=()=>{if(!voiceMode())return;if(live){pauseLive();cancelMic();stopTTS();controller?.abort();voiceStatus('連続音声会話を終了しました。');return;}if(!ready||busy||recognition||preparing)return;live=true;controls();mic();};
$('cached').onclick=()=>load('cached');$('download').onclick=()=>load('download');$('local').onclick=()=>load('local');$('check').onclick=async()=>{busy=true;controls();try{await lookup();setStatus('保存状況を確認しました。');}catch(e){setStatus(e.message,true);}finally{busy=false;controls();}};
$('remove').onclick=async()=>{if(!confirm('選択したモデルのブラウザ保存データを削除しますか？'))return;busy=true;controls();try{const list=await lookup();if(current===selected())await dispose();const m=list.find(x=>x.url===selectedModel().url);if(m)await m.remove();await lookup();setStatus('選択モデルのキャッシュを削除しました。');}catch(e){setStatus(e.message,true);}finally{busy=false;controls();}};
$('unload').onclick=async()=>{busy=true;controls();try{await dispose();setStatus('AIを停止しました。保存済みモデルは削除していません。');}catch(e){setStatus(e.message,true);}finally{busy=false;controls();}};
$('form').onsubmit=e=>{e.preventDefault();const t=$('message').value;if(t.trim()){ $('message').value='';send(t);}};$('message').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('form').requestSubmit();}};
$('start').onclick=()=>send(`Let's talk about ${$('topic').value.toLowerCase()}.`);$('help').onclick=()=>send(lastAnswer?'直前の英語をやさしい日本語で説明して、短い英語例文を示して。':'英会話を始めるための簡単な英語を日本語で教えて。','help');$('stop').onclick=()=>{pauseLive();cancelMic();controller?.abort();stopTTS();voiceStatus('Alexを停止しました。再開するには「話す」または「連続音声会話を開始」を押してください。');};$('reset').onclick=()=>{resetChat();$('chat').innerHTML='<p class="empty">新しい会話を始めましょう。</p>';};$('mic').onclick=()=>mic();
$('rate').oninput=updateRate;
$('chatMode').onchange=()=>{if(!voiceMode()){pauseLive();if(recognition||preparing)cancelMic();stopTTS();voiceStatus('文字モードに切り替えました。');}else{voiceStatus('音声モードに切り替えました。「話す」または「連続音声会話を開始」を押してください。');}controls();};
document.querySelectorAll('input[name=model]').forEach(x=>x.addEventListener('change',()=>{controls();}));$('acceptGemma').onchange=controls;
updateRate();window.addEventListener('pagehide',()=>{pauseLive();cancelMic();stopTTS();controller?.abort();closeASR();});env();controls();
