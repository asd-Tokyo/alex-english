const CDN='https://cdn.jsdelivr.net/npm/@wllama/wllama@4.0.0/esm/';
const models={lite:{size:400,name:'Qwen2.5-0.5B-Instruct-Q4_K_M.gguf',repo:'Qwen2.5-0.5B-Instruct-GGUF'},standard:{size:990,name:'Qwen2.5-1.5B-Instruct-Q4_K_M.gguf',repo:'Qwen2.5-1.5B-Instruct-GGUF'}};
for(const m of Object.values(models))m.url=`https://huggingface.co/bartowski/${m.repo}/resolve/main/${m.name}`;
const $=id=>document.getElementById(id), selected=()=>document.querySelector('input[name=model]:checked').value;
let lib, manager, engine, ready=false, busy=false, current='', history=[], controller, lastAnswer='', recognition=null, preparing=false, tts=false, live=false, liveTimer=null, speechEpoch=0, micEpoch=0, micTimer=null, utterance=null, stopMicNow=null;
const setStatus=(t,error=false)=>{$('status').textContent=t;$('status').classList.toggle('error',error)};
const selectedModel=()=>models[selected()];
function controls(){
 const locked=busy||preparing||!!recognition||tts||live;
 for(const id of ['cached','download','check','local','remove','unload','backend','threads','file','reset','topic','level'])$(id).disabled=locked;
 document.querySelectorAll('input[name=model]').forEach(x=>x.disabled=locked);
 $('message').disabled=busy||preparing||!!recognition;
 for(const id of ['send','help','start'])$(id).disabled=!ready||busy||preparing||!!recognition;
 $('mic').disabled=busy||preparing; $('mic').textContent=recognition?'■ 話し終わった':'🎙 話す'+(tts?'（割り込み）':'・認識テスト');
 $('stop').disabled=!controller&&!tts;
 $('live').disabled=!live&&(!ready||busy||preparing||!!recognition||!SR);
 $('live').textContent=live?'■ 連続音声会話を終了':'連続音声会話を開始';
 $('live').setAttribute('aria-pressed',String(live));
 for(const id of ['lang','allowCloud','installSpeech','checkSpeech','autoSend','autoSpeak'])$(id).disabled=live||preparing||!!recognition;
 $('voiceMode').textContent=live?'連続会話：ON（交互通話）': '連続会話：OFF';
}
function env(){ $('env').textContent=`WebGPU: ${navigator.gpu?'認識あり':'なし'} / マルチスレッド条件: ${crossOriginIsolated?'あり':'なし（1スレッドで実行）'} / 論理CPU: ${navigator.hardwareConcurrency||'不明'}`; }
async function setup(){if(!isSecureContext)throw Error('HTTPSまたはlocalhostで開いてください。');if(!lib)lib=await import(CDN+'index.js');if(!manager)manager=new lib.ModelManager();}
async function lookup(){await setup();const list=await manager.getModels();for(const [key,m] of Object.entries(models)){$(key+'Cache').textContent=list.some(x=>x.url===m.url)?'保存状況：保存済み':'保存状況：未保存';}return list;}
async function dispose(){ready=false;current='';if(engine){const old=engine;engine=null;await old.exit();}}
function resetChat(){history=[];lastAnswer='';$('chat').replaceChildren();$('metrics').textContent='生成時間・トークン数：—';stopTTS();}
function progress({loaded,total}){const el=$('progress');el.hidden=false;if(total>0){el.value=Math.min(100,100*loaded/total);setStatus(`取得中 ${Math.round(loaded/1e6)} / ${Math.round(total/1e6)} MB (${Math.floor(el.value)}%)`);}else{el.removeAttribute('value');setStatus(`取得中 ${Math.round(loaded/1e6)} MB`);}}
async function load(kind){if(busy)return;const key=selected(),m=models[key],file=$('file').files[0];
 if(kind==='local'&&(!file||file.name!==m.name)){setStatus(`選択中の${key}には ${m.name} を指定してください。`,true);return;}
 if(kind==='download'&&!confirm(`${key==='lite'?'Lite':'Standard'} の未保存モデルは約${m.size}MB通信します。学校の一斉ダウンロードは避けてください。開始しますか？`))return;
 busy=true;controls();setStatus('推論エンジンを準備中…');
 let next;try{await setup();let source;if(kind==='local'){source=[file];}else{const list=await lookup();source=list.find(x=>x.url===m.url);if(!source&&kind==='cached')throw Error('保存済みモデルがありません。「取得して開始」または手元のGGUFを選択してください。');if(!source){try{await navigator.storage?.persist?.();}catch{}source=await manager.downloadModel(m.url,{progressCallback:progress});}}
 await dispose();resetChat();setStatus('モデルをメモリへ読み込み中…');
 next=new lib.Wllama({default:CDN+'wasm/wllama.wasm'},{modelManager:manager,allowOffline:true});
 const gpu=$('backend').value==='gpu';if(gpu&&!navigator.gpu)throw Error('WebGPU非対応です。CPUを選択してください。');
 const threads=crossOriginIsolated?($('threads').value==='auto'?Math.min(4,navigator.hardwareConcurrency||2):Number($('threads').value)):1;
 await next.loadModel(source,{n_ctx:1024,n_batch:32,n_ubatch:32,n_threads:threads,n_gpu_layers:gpu?999:0,flash_attn:false,jinja:true,n_parallel:1});engine=next;next=null;ready=true;current=key;setStatus(`${key==='lite'?'Lite':'Standard'} 起動完了 / ${gpu?'WebGPU（指定）':'CPU指定'} / ${engine.getNumThreads()}スレッド`);try{await lookup();}catch(e){console.warn(e);} $('message').focus();
 }catch(e){console.error(e);if(next)try{await next.exit();}catch{}setStatus('起動エラー：'+(e.message||e),true);}finally{busy=false;$('progress').hidden=true;controls();}}
function bubble(role,text){const box=document.createElement('article');box.className='bubble '+role;const who=document.createElement('div');who.className='who';who.textContent=role==='user'?'You':'Alex';const content=document.createElement('div');content.className='content';content.textContent=text;box.append(who,content);if(role==='assistant'){const b=document.createElement('button');b.type='button';b.textContent='▶ もう一度';b.onclick=()=>{if(busy||recognition||preparing)return;clearLiveTimer();speak(text);};box.append(b);}$('chat').querySelector('.empty')?.remove();$('chat').append(box);$('chat').scrollTop=$('chat').scrollHeight;return box;}
function prompt(user,mode){const level=$('level').value,limit=level==='A1'?25:level==='A2'?40:60;let s=`You are Alex, a fictional friendly 24-year-old Canadian in Vancouver. You work in IT and like ramen, movies, cameras and games. Talk as a friend to a Japanese student. Use safe school topics. Level ${level}. Use simple English, at most ${limit} English words. Share an opinion or experience. Ask at most one question; do not ask every turn. Do not request personal information. `;if(mode==='help'||/[\u3040-\u30ff\u3400-\u9fff]/.test(user))s+='If the learner needs Japanese help, explain briefly in Japanese and give one correct, simple English example. Keep the meaning, including time words. ';else s+='Reply in English. Recast mistakes naturally. ';if(history.slice(-4).filter(x=>x.role==='assistant').length===2&&history.filter(x=>x.role==='assistant').slice(-2).every(x=>x.content.includes('?')))s+='Do not ask any question in this reply. ';return s;}
async function send(text,mode='normal'){text=text.trim().slice(0,240);if(!ready||busy||recognition||preparing||!text)return;clearLiveTimer();stopTTS();busy=true;controller=new AbortController();controls();bubble('user',text);const prior=history.slice(-4);const messages=[{role:'system',content:prompt(text,mode)},...prior,{role:'user',content:text}];const t=performance.now();setStatus(`${current==='lite'?'Lite':'Standard'}：考えています…`);
 try{const res=await engine.createChatCompletion({messages,max_tokens:mode==='help'||/[\u3040-\u30ff\u3400-\u9fff]/.test(text)?100:80,temperature:0.55,top_p:0.9,stream:false,abortSignal:controller.signal});if(controller.signal.aborted)throw new DOMException('Stopped','AbortError');const raw=res.choices?.[0]?.message?.content;const answer=typeof raw==='string'?raw.trim():'';if(!answer)throw Error('空の応答です。');history.push({role:'user',content:text},{role:'assistant',content:answer});history=history.slice(-8);lastAnswer=answer;bubble('assistant',answer);const sec=(performance.now()-t)/1000,n=res.usage?.completion_tokens; $('metrics').textContent=`応答全体 ${sec.toFixed(2)} 秒${typeof n==='number'?` / ${n} tokens / 平均 ${(n/Math.max(sec,.001)).toFixed(1)} tokens/s（入力処理を含む）`:''}`;setStatus('会話できます。');if($('autoSpeak').checked||live)speak(answer);
 }catch(e){console.error(e);setStatus(controller.signal.aborted?'生成を停止しました。':'生成エラー：'+(e.message||e),!controller.signal.aborted);pauseLive();}finally{controller=null;busy=false;controls();scheduleLive();}}
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
function logVoice(message){const el=$('voiceLog');el.textContent=(el.textContent+`[${new Date().toLocaleTimeString()}] ${message}\n`).split('\n').slice(-45).join('\n');}
function voiceStatus(message){$('voiceStatus').textContent=message;logVoice(message);}
function clearLiveTimer(){clearTimeout(liveTimer);liveTimer=null;}
function pauseLive(){live=false;clearLiveTimer();controls();}
function scheduleLive(){clearLiveTimer();if(!live||!ready||busy||tts||recognition||preparing)return;liveTimer=setTimeout(()=>{liveTimer=null;if(live&&!busy&&!tts&&!recognition&&!preparing&&ready)mic(true);},500);}
function stopTTS(){speechEpoch++;tts=false;utterance=null;window.speechSynthesis?.cancel();controls();}
function speak(text){
 clearLiveTimer();stopTTS();
 if(!window.speechSynthesis){voiceStatus('読み上げ非対応。');pauseLive();return;}
 const voices=speechSynthesis.getVoices().filter(v=>v.localService&&/^en/i.test(v.lang));const voice=voices.find(v=>/^en[-_]US/i.test(v.lang))||voices[0];
 if(!voice){voiceStatus('端末内の英語音声が見つかりません。端末設定で英語音声を追加してください。');pauseLive();return;}
 const english=(text.match(/[A-Za-z][A-Za-z\s0-9'’.,!?;:\-]*/g)||[]).join(' ').trim();if(!english){scheduleLive();return;}
 const epoch=speechEpoch;const u=new SpeechSynthesisUtterance(english);utterance=u;u.voice=voice;u.lang=voice.lang;u.rate=Number($('rate').value);tts=true;controls();
 u.onstart=()=>{if(epoch===speechEpoch)voiceStatus(`Alexが発話中：${voice.name}`);};
 u.onend=()=>{if(epoch!==speechEpoch)return;tts=false;utterance=null;voiceStatus('Alexの発話が終了しました。');controls();scheduleLive();};
 u.onerror=e=>{if(epoch!==speechEpoch)return;tts=false;utterance=null;voiceStatus('読み上げエラー：'+e.error);pauseLive();controls();};
 try{speechSynthesis.speak(u);}catch(e){stopTTS();pauseLive();voiceStatus('読み上げエラー：'+e.message);}
}
async function localState(lang){if(!SR)return 'unsupported';const r=new SR();if(!('processLocally'in r)||typeof SR.available!=='function')return 'unsupported';try{return await SR.available({langs:[lang],processLocally:true});}catch(e){logVoice('端末内認識の確認に失敗：'+e.message);return 'unknown';}}
const recognitionErrors={'not-allowed':'マイクが許可されていません。Chromeのサイト設定とmacOSのマイク権限を確認してください。','service-not-allowed':'音声認識サービスが許可されていません。ブラウザや学校の管理設定を確認してください。','audio-capture':'マイクが見つからないか使用できません。入力装置を確認してください。','network':'外部音声認識への通信に失敗しました。接続や学校のネットワーク制限を確認してください。','no-speech':'音声を検出できませんでした。もう一度話してください。','language-not-supported':'認識言語が非対応、または端末内言語パックが未準備です。','aborted':'音声認識を中止しました。'};
function cancelMic(){micEpoch++;clearTimeout(micTimer);micTimer=null;const r=recognition;recognition=null;stopMicNow=null;preparing=false;if(r)try{r.abort();}catch{}controls();}
async function mic(automatic=false){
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
 function finish(){if(!active())return;ended=true;clearTimeout(micTimer);micTimer=null;recognition=null;stopMicNow=null;const text=finalText.trim();if(text)$('message').value=text;else if(!interimText)$('message').value=previous;controls();
 if(failed){if(text)logVoice('確定済みの文字は入力欄に残しました。');return;}
 if(!text){if(interimText)$('message').value=interimText.trim();pauseLive();voiceStatus('確定した音声がありません。表示された文字を確認するか、もう一度話してください。');return;}
 if(ready&&($('autoSend').checked||live)){ $('message').value='';voiceStatus('音声認識完了：Alexに送信します。');send(text); }
 else{voiceStatus(ready?'音声認識完了。内容を確認して送信してください。':'音声認識テスト成功。AIを起動すると送信できます。');$('message').focus();}
 }
 stopMicNow=()=>{if(!active()||stopping)return;stopping=true;voiceStatus('音声認識を確定中…');clearTimeout(micTimer);micTimer=setTimeout(()=>{if(!active())return;failed=true;pauseLive();voiceStatus('音声認識の終了が応答しません。入力欄を確認してください。');try{r.abort();}catch{}finish();},5000);try{r.stop();}catch(e){failed=true;pauseLive();voiceStatus(e.message);finish();}};
 r.onstart=()=>{if(active())voiceStatus(local?'🎙 聞いています（端末内認識）':'🎙 聞いています（外部音声認識）');};
 r.onaudiostart=()=>{if(active())logVoice('マイク入力を開始');};r.onspeechstart=()=>{if(active())logVoice('発話を検出');};
 r.onresult=e=>{if(!active())return;const finals=[],interims=[];for(let i=0;i<e.results.length;i++){const result=e.results[i];(result.isFinal?finals:interims).push(result[0].transcript);}finalText=finals.join(' ').trim();interimText=interims.join(' ').trim();$('message').value=[finalText,interimText].filter(Boolean).join(' ');voiceStatus(finalText&&!interimText?'認識結果を確定しました。':'音声を文字に変換中…');};
 r.onerror=e=>{if(!active())return;failed=true;pauseLive();voiceStatus('音声認識エラー：'+e.error+' — '+(recognitionErrors[e.error]||'ブラウザの設定を確認してください。'));clearTimeout(micTimer);micTimer=setTimeout(finish,1500);};
 r.onend=finish;
 voiceStatus(local?'端末内音声認識を開始します。':'外部音声認識を開始します。');r.start();if(active())micTimer=setTimeout(()=>stopMicNow?.(),30000);
 }catch(e){if(epoch!==micEpoch)return;cancelMic();pauseLive();voiceStatus('音声認識の開始に失敗：'+(e.message||e));}
}
$('checkSpeech').onclick=async()=>{const state=await localState($('lang').value);let permission='確認不可';try{permission=(await navigator.permissions.query({name:'microphone'})).state;}catch{}voiceStatus(`端末内認識：${state} ／ マイク権限：${permission} ／ Web Speech API：${SR?'対応':'非対応'}`);};
$('installSpeech').onclick=async()=>{if(!SR||typeof SR.install!=='function'){voiceStatus('このブラウザは端末内音声認識パックの導入に非対応です。');return;}preparing=true;controls();try{const lang=$('lang').value;const state=await localState(lang);if(state==='available'){voiceStatus('端末内音声認識はすでに利用可能です。');return;}voiceStatus('端末内音声認識パックを準備中…（追加通信が発生する場合があります）');const ok=await SR.install({langs:[lang]});voiceStatus(ok?'音声認識パック準備完了':'準備に失敗しました。');}catch(e){voiceStatus(e.message);}finally{preparing=false;controls();}};
$('clearVoiceLog').onclick=()=>{$('voiceLog').textContent='';};
$('live').onclick=()=>{if(live){pauseLive();cancelMic();stopTTS();controller?.abort();voiceStatus('連続音声会話を終了しました。');return;}if(!ready||busy||recognition||preparing)return;live=true;controls();mic();};
$('cached').onclick=()=>load('cached');$('download').onclick=()=>load('download');$('local').onclick=()=>load('local');$('check').onclick=async()=>{busy=true;controls();try{await lookup();setStatus('保存状況を確認しました。');}catch(e){setStatus(e.message,true);}finally{busy=false;controls();}};
$('remove').onclick=async()=>{if(!confirm('選択したモデルのブラウザ保存データを削除しますか？'))return;busy=true;controls();try{const list=await lookup();if(current===selected())await dispose();const m=list.find(x=>x.url===selectedModel().url);if(m)await m.remove();await lookup();setStatus('選択モデルのキャッシュを削除しました。');}catch(e){setStatus(e.message,true);}finally{busy=false;controls();}};
$('unload').onclick=async()=>{busy=true;controls();try{await dispose();setStatus('AIを停止しました。保存済みモデルは削除していません。');}catch(e){setStatus(e.message,true);}finally{busy=false;controls();}};
$('form').onsubmit=e=>{e.preventDefault();const t=$('message').value;if(t.trim()){ $('message').value='';send(t);}};$('message').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('form').requestSubmit();}};
$('start').onclick=()=>send(`Let's talk about ${$('topic').value.toLowerCase()}.`);$('help').onclick=()=>send(lastAnswer?'直前の英語をやさしい日本語で説明して、短い英語例文を示して。':'英会話を始めるための簡単な英語を日本語で教えて。','help');$('stop').onclick=()=>{pauseLive();controller?.abort();stopTTS();voiceStatus('Alexを停止しました。再開するには「話す」または「連続音声会話を開始」を押してください。');};$('reset').onclick=()=>{resetChat();$('chat').innerHTML='<p class="empty">新しい会話を始めましょう。</p>';};$('mic').onclick=()=>mic();window.addEventListener('pagehide',()=>{pauseLive();cancelMic();stopTTS();controller?.abort();});env();controls();
