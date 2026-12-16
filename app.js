import {newReview,beginReview,endReview,reviewData,recordCall,finishCall} from './review-export.js?v=0.4.2';
import {planReference,verifyReference,referenceEvidenceFallback} from './reference-dialogue.js?v=0.4.2';
import {FIXED_PROMPT,chooseContext} from './context-window.js?v=0.4.2';
import {newState,runTurn,classify} from './dialogue-engine.js?v=0.4.2';
import {resolveProfile,threadCount,loadConfig,benchmarkSummary} from './performance.js?v=0.4.2';
import {makePolicy,oldPolicy,enforceAnswer,inspectAnswer,speechSegments,comparisonCases,boundedHistory} from './conversation.js?v=0.4.2';
import {makeChunks,retrieve,evidencePrompt,inert,sourceRefs,clipBytes} from './rag-core.js?v=0.4.2';
import {initDiagnostics} from './diagnostics.js?v=0.4.2';
import {initSources,formatRefs} from './sources.js?v=0.4.2';
const CDN='https://cdn.jsdelivr.net/npm/@wllama/wllama@4.0.0/esm/';
const models={
 lite:{label:'Qwen2.5 Lite',size:400,name:'Qwen2.5-0.5B-Instruct-Q4_K_M.gguf',repo:'Qwen2.5-0.5B-Instruct-GGUF'},
 mini:{label:'SmolLM2 Mini',size:105,name:'SmolLM2-135M-Instruct-Q4_K_M.gguf',repo:'SmolLM2-135M-Instruct-GGUF'},
 llama:{label:'Llama 3.2 1B',size:808,name:'Llama-3.2-1B-Instruct-Q4_K_M.gguf',repo:'Llama-3.2-1B-Instruct-GGUF'},
 standard:{label:'Qwen2.5 Standard',size:986,name:'Qwen2.5-1.5B-Instruct-Q4_K_M.gguf',repo:'Qwen2.5-1.5B-Instruct-GGUF'}
};
for(const m of Object.values(models))m.url=`https://huggingface.co/bartowski/${m.repo}/resolve/main/${m.name}`;
const $=id=>document.getElementById(id), selected=()=>document.querySelector('input[name=model]:checked').value;
let lib, manager, engine, ready=false, busy=false, current='', history=[], controller, lastAnswer='', recognition=null, preparing=false, tts=false, live=false, liveTimer=null, speechEpoch=0, micEpoch=0, micTimer=null, utterance=null, stopMicNow=null;
const setStatus=(t,error=false)=>{$('status').textContent=t;$('status').classList.toggle('error',error)};
const selectedModel=()=>models[selected()];
let activeConfig=null;
let dialogueState=newState();
const device=()=>({memory:navigator.deviceMemory,cores:navigator.hardwareConcurrency,isolated:globalThis.crossOriginIsolated,shared:typeof SharedArrayBuffer!=='undefined'});
const requestedProfile=()=>resolveProfile($('profile').value,device());
const sourceManager=initSources(()=>activeConfig?.profile||requestedProfile());
// Full visible transcript; model context history is deliberately much shorter.
let transcriptEntries=[], copyEpoch=0,reviewLog=newReview();
function reviewText(){return JSON.stringify(reviewData(reviewLog,transcriptEntries,{model:current?models[current].name:null,profile:activeConfig,mode:sourceManager.mode(),level:$('level').value}),null,2);}
function refreshReview(){const enabled=reviewLog.records.length>0;for(const id of ['reviewCopy','reviewSave','reviewPreview'])$(id).disabled=!enabled;$('reviewCount').textContent=`${reviewLog.records.length} ターン記録${reviewLog.dropped?'（古い詳細 '+reviewLog.dropped+' 件省略）':''}`;}
function previewReview(){const text=reviewText();$('reviewText').value=text;$('reviewBox').hidden=false;return text;}
$('reviewPreview').onclick=previewReview;$('reviewCopy').onclick=async()=>{const text=previewReview(),log=reviewLog;try{if(!navigator.clipboard?.writeText)throw Error('clipboard');await navigator.clipboard.writeText(text);if(log===reviewLog)$('reviewStatus').textContent='査読用JSONをコピーしました。';}catch{if(log!==reviewLog)return;$('reviewText').focus();$('reviewText').select();$('reviewStatus').textContent='自動コピーできない場合は選択されたJSONを手動でコピーしてください。';}};
$('reviewSave').onclick=()=>{const text=previewReview(),url=URL.createObjectURL(new Blob([text],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='alex-review-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);$('reviewStatus').textContent='JSONの保存を開始しました。';};
$('reviewClose').onclick=()=>{$('reviewBox').hidden=true;$('reviewText').value='';};
function updateCopy(){ $('copyChat').disabled=transcriptEntries.length===0; }
function clearCopy(){copyEpoch++;$('copyStatus').textContent='';$('copyFallback').hidden=true;$('copyText').value='';updateCopy();}
function localTimestamp(date){const pad=n=>String(n).padStart(2,'0');const time=`${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;return {time,full:`${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())} ${time}`,iso:date.toISOString()};}
function formatTranscript(){return transcriptEntries.map(({role,text,refs,timestamp})=>`${timestamp?'['+timestamp.full+'] ':''}${role==='user'?'You':'Alex'}: ${text}${refs?.length?'\n参照資料（LLM入力またはJS抽出根拠）:\n'+formatRefs(refs):''}`).join('\n\n');}
async function copyChat(){
 const text=formatTranscript();if(!text)return;
 const epoch=++copyEpoch;$('copyFallback').hidden=true;$('copyText').value='';$('copyStatus').textContent='';
 try{if(!navigator.clipboard?.writeText)throw Error('Clipboard API unavailable');await navigator.clipboard.writeText(text);if(epoch===copyEpoch)$('copyStatus').textContent='チャット全文をコピーしました。';}
 catch(e){if(epoch!==copyEpoch)return;$('copyText').value=text;$('copyFallback').hidden=false;$('copyStatus').textContent='自動コピーできませんでした。下の全文を手動でコピーしてください。';$('copyText').focus();$('copyText').select();}
}
$('copyChat').onclick=copyChat;$('closeCopy').onclick=clearCopy;
const voiceMode=()=>$('chatMode').value==='voice';
function updateRate(){const v=Number($('rate').value);$('rateValue').textContent=v.toFixed(2)+'×';$('rate').setAttribute('aria-valuetext',v.toFixed(2)+'倍');}
function controls(){
 const audio=voiceMode();
 $('voicePanel').hidden=!audio;$('voiceSettings').hidden=!audio;$('rateControl').hidden=!audio;$('mic').hidden=!audio;
 $('chat').classList.toggle('text-mode',!audio);
 $('modeHint').textContent=audio?'音声と文字入力が使えます。Alexの応答を読み上げます。':'文字入力・文字応答のみ。マイクと自動読み上げは停止します。会話履歴はそのままです。';
 const locked=busy||preparing||!!recognition||tts||live;
 $('llamaConsent').hidden=selected()!=='llama';$('acceptLlama').disabled=locked||(ready&&current==='llama');
 for(const id of ['cached','download','check','local','remove','unload','backend','threads','profile','file','reset','topic','level'])$(id).disabled=locked;
 document.querySelectorAll('input[name=model]').forEach(x=>x.disabled=locked);
 if(selected()==='llama'&&!$('acceptLlama').checked){for(const id of ['cached','download','local'])$(id).disabled=true;}
 $('message').disabled=(audio&&busy)||preparing||!!recognition; $('ragMode').disabled=locked; $('sourceScope').disabled=locked;
 for(const id of ['send','start'])$(id).disabled=!ready||busy||preparing||!!recognition;
 $('mic').disabled=!audio||busy||preparing||!!recognition?.transcribing; $('mic').textContent=recognition?.transcribing?'文字起こし中…':recognition?'■ 話し終わった':'🎙 話す'+(tts?'（割り込み）':ready?'':'・認識テスト');
 $('stop').disabled=!controller&&!tts&&!recognition&&!preparing&&!live;
 $('live').disabled=!audio||(!live&&(!ready||busy||preparing||!!recognition||!voiceSupported()));
 $('live').textContent=live?'■ 連続音声会話を終了':'連続音声会話を開始';
 $('live').setAttribute('aria-pressed',String(live));
 for(const id of ['lang','allowCloud','installSpeech','checkSpeech','autoSend'])$(id).disabled=!audio||live||preparing||!!recognition;
 $('allowCloud').disabled=!audio||$('lang').value==='auto'||live||preparing||!!recognition; $('installSpeech').disabled=!audio||busy||live||preparing||!!recognition||tts; $('voicePreview').disabled=!audio||busy||preparing||!!recognition||live; $('voiceSelect').disabled=!audio||tts||busy||preparing||!!recognition||live;
 $('diagLongAuto').disabled=locked; $('diagThemeAuto').disabled=locked; $('diagReferenceAuto').disabled=locked;$('diagFeedbackAuto').disabled=locked; $('bench').disabled=!ready||locked; $('releaseSpeech').disabled=locked||!asrReady; updateProfile();
 $('voiceMode').textContent=!audio?'文字モード':live?'連続会話：ON（交互通話）': '連続会話：OFF';
}
function updateProfile(){const p=requestedProfile(),d=device(),n=threadCount(p,$('threads').value,d);$('profileBadge').textContent='・'+p.label;$('profileInfo').textContent=`${p.label} / RAM ${Number.isFinite(d.memory)?'約'+d.memory+'GB（参考値）':'不明'} / ctx ${p.context} / batch ${p.batch} / ${n}スレッド / 生成上限 ${p.normal}/${p.support} tokens（B2/C1自由会話 ${p.key==='low'?'128/128':'160/192'}） / 資料 ${p.evidence}B${p.key==='low'&&['standard','llama'].includes(selected())?' / 4GB級端末ではMiniまたはLiteを先に検証してください。':''}`;$('activeProfile').textContent=activeConfig?`稼働中：${activeConfig.profile.label} / ctx ${activeConfig.profile.context} / batch ${activeConfig.profile.batch} / ${activeConfig.threads}スレッド${activeConfig.profile.key!==p.key||activeConfig.requestedThreads!==$('threads').value||activeConfig.backend!==$('backend').value?'（設定変更は次回起動時）':''}`:'稼働中の設定：なし';}
function env(){ $('env').textContent=`WebGPU: ${navigator.gpu?'認識あり':'なし'} / マルチスレッド条件: ${device().isolated&&device().shared?'あり':'なし（1スレッドで実行）'} / 論理CPU: ${navigator.hardwareConcurrency||'不明'}`; }
async function setup(){if(!isSecureContext)throw Error('HTTPSまたはlocalhostで開いてください。');if(!lib)lib=await import(CDN+'index.js');if(!manager)manager=new lib.ModelManager();}
async function lookup(){await setup();const list=await manager.getModels();for(const [key,m] of Object.entries(models)){$(key+'Cache').textContent=list.some(x=>x.url===m.url)?'保存状況：保存済み':'保存状況：未保存';}return list;}
async function dispose(){ready=false;current='';activeConfig=null;$('benchResult').textContent='モデル起動後に測定できます。';if(engine){const old=engine;engine=null;await old.exit();}}
function resetChat(){dialogueState=newState();reviewLog=newReview();$('reviewBox').hidden=true;$('reviewText').value='';$('reviewStatus').textContent='';refreshReview();$('dialogueTrace').textContent='まだ会話がありません。';sourceManager.reset();history=[];transcriptEntries=[];clearCopy();lastAnswer='';$('chat').replaceChildren();$('metrics').textContent='生成時間・トークン数：—';stopTTS();}
function progress({loaded,total}){const el=$('progress');el.hidden=false;if(total>0){el.value=Math.min(100,100*loaded/total);setStatus(`取得中 ${Math.round(loaded/1e6)} / ${Math.round(total/1e6)} MB (${Math.floor(el.value)}%)`);}else{el.removeAttribute('value');setStatus(`取得中 ${Math.round(loaded/1e6)} MB`);}}
async function load(kind){if(busy)return;const key=selected(),m=models[key],file=$('file').files[0];
 if(key==='llama'&&!$('acceptLlama').checked){setStatus('Llamaの利用条件への同意が必要です。',true);return;}
 if(kind==='local'&&(!file||file.name!==m.name)){setStatus(`選択中の${m.label}には ${m.name} を指定してください。`,true);return;}
 if(kind==='download'&&!confirm(`${m.label} の未保存モデルは約${m.size}MB通信します。学校の一斉ダウンロードは避けてください。開始しますか？`))return;
 busy=true;controls();setStatus('推論エンジンを準備中…');
 let next;try{await setup();let source;if(kind==='local'){source=[file];}else{const list=await lookup();source=list.find(x=>x.url===m.url);if(!source&&kind==='cached')throw Error('保存済みモデルがありません。「取得して開始」または手元のGGUFを選択してください。');if(!source){try{await navigator.storage?.persist?.();}catch{}source=await manager.downloadModel(m.url,{progressCallback:progress});}}
 await dispose();resetChat();setStatus('モデルをメモリへ読み込み中…');
 next=new lib.Wllama({default:CDN+'wasm/wllama.wasm'},{modelManager:manager,allowOffline:true});
 const gpu=$('backend').value==='gpu';if(gpu&&!navigator.gpu)throw Error('WebGPU非対応です。CPUを選択してください。');
 const profile=requestedProfile(),threads=threadCount(profile,$('threads').value,device());
 await next.loadModel(source,loadConfig(profile,threads,gpu));engine=next;next=null;ready=true;current=key;activeConfig={profile,threads:engine.getNumThreads(),requestedThreads:$('threads').value,backend:$('backend').value};$('benchResult').textContent='このモデル・設定で測定できます。';setStatus(`${m.label} 起動完了 / ${gpu?'WebGPU（指定）':'CPU指定'} / ${engine.getNumThreads()}スレッド`);try{await lookup();}catch(e){console.warn(e);} $('message').focus();
 }catch(e){console.error(e);if(next)try{await next.exit();}catch{}setStatus('起動エラー：'+(e.message||e),true);}finally{busy=false;$('progress').hidden=true;controls();}}
function bubble(role,text,refs=[]){const timestamp=localTimestamp(new Date());transcriptEntries.push({role,text,refs,timestamp});updateCopy();const box=document.createElement('article');box.className='bubble '+role;const who=document.createElement('div');who.className='who';who.textContent=role==='user'?'You':'Alex';const clock=document.createElement('time');clock.className='chat-timestamp';clock.dateTime=timestamp.iso;clock.textContent=timestamp.time;clock.title=timestamp.full;clock.setAttribute('aria-label',timestamp.full);who.append(' ',clock);const content=document.createElement('div');content.className='content';content.textContent=text;box.append(who,content);if(role==='assistant'){const b=document.createElement('button');b.type='button';b.textContent='▶ もう一度';b.onclick=()=>{if(!voiceMode()||busy||recognition||preparing)return;clearLiveTimer();speak(text);};box.append(b);sourceManager.appendRefs(box,refs);}$('chat').querySelector('.empty')?.remove();$('chat').append(box);$('chat').scrollTop=$('chat').scrollHeight;return box;}
function chatOptions(key,instruction,prior,text){
 // All four selected Instruct GGUFs use their embedded chat templates (jinja:true).
 const turns=[...prior.map(x=>({...x})),{role:'user',content:text}];
 return {messages:[{role:'system',content:instruction},...turns]};
}
function visibleAnswer(raw,key){
 if(typeof raw!=='string')return '';
 // Defensive filtering, regardless of model. Do not present truncated reasoning markup.
 if(/<think>/i.test(raw)&&!/<\/think>/i.test(raw))return '';
 return raw.replace(/<think>[\s\S]*?<\/think>/gi,'').trim();
}
// Shared adapter used by both the actual chat and the real-model diagnostic.
// Dedicated reference adapter: no free-talk question frame in Q&A. The reference history belongs to its source scope.
async function runReference(input,ctx,state,level,signal,reviewCalls=[]){
 const profile=activeConfig?.profile||requestedProfile(),trace={intent:ctx.activity?.kind||ctx.policy,frame:'Reference / '+ctx.route,topic:ctx.topic||ctx.focus||'資料',theme:{label:ctx.focus||ctx.topic||'資料',turns:ctx.turns||0,reason:'reference'},limit:ctx.activity?.limit||ctx.limit||220,calls:0,attempts:[],fallback:false,slotSource:'none',question:'',questionType:'none',branch:'',prompt:ctx.instruction||'',inference:[]};
 if(signal?.aborted)throw new DOMException('Stopped','AbortError');
 if(ctx.activity)return {text:ctx.activity.text,state,trace,tokens:0};
 const t=performance.now();
 // Preserve actual prior speaker turns, limited to budget. For a low profile use at most 4 pairs, subject to the byte budget.
 const prior=ctx.prior||[];const count=Math.min(profile.key==='low'?4:20,prior.length);const clip=(v,n)=>clipBytes(v,n)+(new TextEncoder().encode(v).length>n?' [excerpt]':'');let recent=prior.slice(-count).flatMap(x=>[{role:'user',content:clip(x.user,profile.key==='low'?120:240)},{role:'assistant',content:clip(x.alex,profile.key==='low'?220:480)}]);
 recent=boundedHistory(recent,profile.key==='low'?520:profile.key==='high'?3000:2400);
 const options=chatOptions(current,ctx.instruction,recent,ctx.text);let res;trace.calls=1;const params={max_tokens:Math.min(profile.normal,ctx.policy==='qa'?100:128),temperature:0.2,top_p:0.9,cache_prompt:true,stream:false};const call=recordCall(reviewCalls,options,params);
 try{res=await engine.createChatCompletion({...options,...params,abortSignal:signal});}catch(e){call.status='error';call.error=String(e.message||e);if(signal?.aborted||!/context|kv.cache.full|too many tokens|prompt.*(?:long|large)/i.test(String(e.message||e)+' '+String(e.type||'')))throw e;trace.attempts.push({raw:'',issues:['context-limit']});trace.fallback=true;return {text:ctx.fallback,state,trace,tokens:0};}
 if(signal?.aborted){call.status='aborted';throw new DOMException('Stopped','AbortError');}trace.calls=1;
 trace.referenceInput=(ctx.hits||[]).map(h=>({title:h.source.title,index:h.chunk.index}));
 const raw=visibleAnswer(res.choices?.[0]?.message?.content,current);finishCall(call,res,raw,(performance.now()-t)/1000);const checked=referenceEvidenceFallback(verifyReference(raw,ctx),ctx);
 trace.attempts.push({raw,issues:checked.issues});trace.fallback=!checked.accepted;trace.semantic=checked.guard||null;trace.slotSource=checked.accepted?'model':'reference-fallback';trace.inference.push({included:Math.floor(recent.length/2),stored:ctx.turns||0,promptTokens:res.usage?.prompt_tokens??null,cachedTokens:res.usage?.prompt_tokens_details?.cached_tokens??res.timings?.cache_n??null,completionTokens:res.usage?.completion_tokens??null,seconds:(performance.now()-t)/1000,cacheRequested:true});
 if(ctx.policy==='qa'&&checked.hits){ctx.hits=checked.hits;ctx.refs=sourceRefs(ctx.hits);}
 return {text:checked.text,state,trace,tokens:res.usage?.completion_tokens??null};
}
async function runDialogue(input,mode,ctx,state,level,topic,prior,last,signal,reviewCalls=[]){
 if(ctx?.policy||ctx?.activity)return runReference(input,ctx,state,level,signal,reviewCalls);
 const profile=activeConfig?.profile||requestedProfile();let tokens=0,tokenKnown=true;const inference=[];
 const result=await runTurn(state,{input,mode,level,topic,rag:ctx?.mode||'',referenceRoute:ctx?.route||'',referenceActivity:ctx?.activity||null,referencePractice:ctx?.practice||false,referenceFallback:ctx?.fallback?.text||'',last,prior,modelTier:current==='mini'?'mini':'default'},async (plan,attempt)=>{
  const previous=ctx&&ctx.previousReply&&(ctx.continued||mode==='help')&&mode!=='start'?'\nPrevious reply (context only, not evidence): '+inert(ctx.previousReply.slice(0,profile.previous)):'';
  const user=ctx?String(ctx.text||'')+previous:(mode==='help'||plan.intent==='help')&&last?`Previous Alex reply: ${inert(last.slice(0,profile.previous))}\nLearner: ${input}`:plan.input;
  const max=Math.min(plan.tokens,plan.advanced?(profile.key==='low'?128:192):plan.support?profile.support:(['B2','C1'].includes(plan.level)?(profile.key==='low'?128:224):profile.normal));
  // Reference modes and language help keep their dedicated prompt and never consume free-chat history.
  const free=!ctx&&!plan.rag&&!plan.support&&mode==='normal';
  let windowInfo=null,options;
  if(free&&plan.mini&&!plan.advanced){const turns=plan.state.memory.turns.slice(-2);const recent=turns.flatMap(t=>[{role:'user',content:t.user},{role:'assistant',content:t.alex}]);windowInfo={included:turns.length,stored:plan.state.memory.turns.length,estimate:null};options=chatOptions(current,'You are Alex, a Canadian friend. You speak a little Japanese. Use easy English. Reply only as Alex.',recent,plan.instruction+'\nLearner: '+user);}else if(free){const tail=`Current task (not part of history):\n${plan.instruction}\nLearner says: ${user}`;windowInfo=chooseContext(plan.state.memory.turns,plan.instruction,user,{context:profile.context,maxTokens:max,floor:plan.state.memory.promptFloor||0});
   if(windowInfo.overflow){inference.push({skipped:'estimated context overflow',...windowInfo,messages:undefined});return '';}
   plan.state.memory.promptFloor=windowInfo.floor;
   options=chatOptions(current,FIXED_PROMPT,windowInfo.messages,tail);
  }else{const budget=plan.slot?Math.min(profile.history,360):profile.history;const recent=ctx||plan.advanced||plan.memoryContext?[]:boundedHistory(prior.slice(-profile.pairs*2),budget);options=chatOptions(current,plan.instruction,recent,user);}
  const t=performance.now();let res;const params={max_tokens:max,temperature:attempt?0.15:0.4,top_p:0.9,cache_prompt:free,stream:false};const call=recordCall(reviewCalls,options,params);
  try{res=await engine.createChatCompletion({...options,...params,abortSignal:signal});}
  catch(e){call.status='error';call.error=String(e.message||e);if(signal?.aborted||!free||!/context|kv.cache.full|too many tokens|prompt.*(?:long|large)/i.test(String(e.message||e)+' '+String(e.type||'')))throw e;inference.push({error:'context limit',included:windowInfo.included,estimate:windowInfo.estimate});return '';}
  inference.push({included:windowInfo?.included??0,stored:windowInfo?.stored??0,estimate:windowInfo?.estimate??null,promptTokens:res.usage?.prompt_tokens??null,cachedTokens:res.usage?.prompt_tokens_details?.cached_tokens??res.timings?.cache_n??null,completionTokens:res.usage?.completion_tokens??null,seconds:(performance.now()-t)/1000,cacheRequested:free});
  if(typeof res.usage?.completion_tokens==='number')tokens+=res.usage.completion_tokens;else tokenKnown=false;
  const candidate=visibleAnswer(res.choices?.[0]?.message?.content,current);finishCall(call,res,candidate,(performance.now()-t)/1000);return candidate;
 },{signal});result.trace.inference=inference;return {...result,tokens:tokenKnown?tokens:null};
}
function showTrace(trace){$('dialogueTrace').textContent=`意図: ${trace.intent} / フレーム: ${trace.frame} / 話題: ${trace.topic} / テーマ: ${trace.referenceMemory?`${trace.referenceMemory.focus||trace.theme?.label||'資料'}（資料セッション）`:`${trace.theme?.label||'—'} (${trace.theme?.turns??0}/10往復・${trace.theme?.reason||'—'})`} / 英語上限: ${trace.limit} / LLM ${trace.calls}回 / 一文の出所: ${trace.slotSource||'なし'}${trace.fallback?' / 代替応答':''}\n${trace.discourse?'談話: '+JSON.stringify(trace.discourse)+'\n':''}記憶: ${trace.referenceMemory?.retained??trace.memory?.retained??0}/最大40往復${trace.referenceMemory?`（資料会話の確定ターン数・直近入力 ${trace.referenceMemory.included??0} 往復）`:''} / ${trace.memory?.known?.join(', ')||'—'}\n意味監査: ${JSON.stringify(trace.semantic??null)} / 対話行為: ${trace.acts?.join(',')||'—'} / 記憶根拠: ${trace.recallSource||'—'}\nハンドオフ: ${JSON.stringify(trace.handoff??null)}\n具体的反応: ${JSON.stringify(trace.feedback??null)} / ${trace.feedbackApplied||'—'} / モデル経路: ${trace.modelTier||'—'} / 文抽出: ${JSON.stringify(trace.salvage??null)}\n推論計測: ${JSON.stringify(trace.inference||[])}\n質問枠: ${trace.question||'なし'} / ${trace.questionType||'—'} / 展開: ${trace.branch||'—'}\n指示: ${trace.prompt||'JS処理'}\n${trace.attempts.map((a,i)=>`生成${i+1}: ${a.raw||'（空）'}\n検査: ${a.issues.join(', ')||'通過'}`).join('\n')}`;}
async function send(text,mode='normal'){
 text=text.trim().slice(0,240);if(!ready||busy||recognition||preparing||!text)return;
 clearLiveTimer();stopTTS();busy=true;controller=new AbortController();controls();bubble('user',text);const restoreInput=!voiceMode()&&mode==='normal';const review=beginReview(reviewLog,{input:text,mode,level:$('level').value,topic:$('topic').value,sourceMode:sourceManager.mode(),model:models[current]?.name,config:activeConfig,previousHandoff:dialogueState.handoff||null,historyBefore:history.length/2});const started=performance.now();let reviewResult={status:'aborted',reply:null,trace:null};
 try{
 const profile=activeConfig?.profile||requestedProfile();const recent=history.slice(-(sourceManager.mode()==='free'?Math.max(20,profile.pairs):profile.pairs)*2);
 // Meta-requests do not depend on RAG retrieval. Vocabulary in a reference is still handled via the reference.
 const intent=classify(text,lastAnswer,mode);const ragMode=sourceManager.mode();
 const bypass=['simpler','slower','repeat'].includes(intent.id);const ctx=bypass?null:sourceManager.context(text,intent.id==='help'?'help':mode,intent.id,$('level').value);
 if(ctx?.missing){const policy=makePolicy({user:text,mode,level:$('level').value,rag:ragMode,prior:recent});const answer=enforceAnswer(ctx.message,policy).text;bubble('assistant',answer);lastAnswer=answer;remember(text,answer);pauseLive();$('metrics').textContent='資料検索：LLM 0回 / '+ctx.route;setStatus('資料を確認してください。');const trace={intent:intent.id,frame:'RAG: '+(ctx.route||'no-match'),topic:'資料',limit:policy.limit,calls:0,attempts:[],fallback:true,handoff:null};showTrace(trace);trace.handoff={kind:'reference',status:'no-evidence',events:['prepared','fallback','released'],released:true,commitStatus:'committed'};showTrace(trace);reviewResult={status:'committed',reply:answer,trace};if(voiceMode())speak(answer);return;}
 const t=performance.now();setStatus(`${models[current].label}：会話を準備しています…`);
 // A meta-request keeps the active source mode in state, without retrieving new evidence.
 const result=await runDialogue(text,mode,ctx||(bypass&&ragMode!=='free'?{mode:ragMode}:null),dialogueState,$('level').value,$('topic').value,recent,lastAnswer,controller.signal,review.calls);reviewResult.trace=result.trace;
 if(controller.signal.aborted)throw new DOMException('Stopped','AbortError');
 if(ctx&&!sourceManager.isCurrent(ctx)){reviewResult.status='source-changed';setStatus('資料が変更されたため、回答を確定しませんでした。もう一度送信してください。');return;}
 const answer=result.text;dialogueState=result.state;if(result.trace.intent==='slower'){const rate=Math.max(.5,Math.round((Number($('rate').value)-.10)*100)/100);$('rate').value=String(rate);updateRate();}remember(text,answer);lastAnswer=answer;sourceManager.commit(ctx,answer,result.trace);bubble('assistant',answer,result.trace.intent==='repeat'?(transcriptEntries.slice(0,-1).reverse().find(x=>x.role==='assistant')?.refs||[]):ctx?.refs||[]);if(ctx?.route)result.trace.frame+=' / RAG: '+ctx.route;result.trace.handoff={...(result.trace.handoff||{kind:'reference',route:ctx?.route||null,previousReply:review.previousHandoff?.answer||null,events:['prepared','reply-selected','released'],released:true}),commitStatus:'committed'};showTrace(result.trace);reviewResult={status:'committed',reply:answer,trace:result.trace,refs:ctx?.refs||[],handoffAfter:dialogueState.handoff||null};
 const sec=(performance.now()-t)/1000,n=result.tokens;
 $('metrics').textContent=`応答全体 ${sec.toFixed(2)} 秒 / LLM ${result.trace.calls}回${typeof n==='number'?` / ${n} tokens`:''} / ${result.trace.intent}${result.trace.inference?.length?' / 入力 '+(result.trace.inference.at(-1).promptTokens??'不明')+'・再利用 '+(result.trace.inference.at(-1).cachedTokens??'不明')+' tokens':''}${result.trace.fallback?' / 代替応答':''}`;
 setStatus('会話できます。');if(voiceMode())speak(answer);
 }catch(e){reviewResult.status=controller.signal.aborted?'aborted':'error';reviewResult.error=String(e.message||e);console.error(e);setStatus(controller.signal.aborted?'生成を停止しました。':'生成エラー：'+(e.message||e),!controller.signal.aborted);pauseLive();}
 finally{if(reviewResult.status!=='committed'){for(const c of review.calls)if(c.status==='started')c.status=reviewResult.status;reviewResult.handoffAfter=dialogueState.handoff||null;reviewResult.lifecycle=['prepared',reviewResult.status,'released'];}endReview(reviewLog,review,{...reviewResult,seconds:(performance.now()-started)/1000,historyAfter:history.length/2});refreshReview();controller=null;busy=false;controls();if(restoreInput&&!voiceMode()&&!$('message').disabled&&(document.activeElement===document.body||document.activeElement===$('send')||document.activeElement===$('message')||document.activeElement===$('stop'))) $('message').focus({preventScroll:true});scheduleLive();}
}
function remember(user,answer){history.push({role:'user',content:user},{role:'assistant',content:answer});history=history.slice(-80);}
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
 const voices=speechSynthesis.getVoices().filter(v=>v.localService),en=voices.filter(v=>/^en/i.test(v.lang)),ja=voices.filter(v=>/^ja/i.test(v.lang));
 const english=en.find(v=>v.voiceURI===$('voiceSelect').value)||en.find(v=>/^en[-_]US/i.test(v.lang))||en[0];
 const japanese=ja.find(v=>/^ja[-_]JP/i.test(v.lang))||ja[0];
 if(!english){voiceStatus('端末内の英語音声が見つかりません。端末設定で英語音声を追加してください。');pauseLive();return;}
 const parts=speechSegments(text),missingJa=parts.some(p=>p.lang==='ja')&&!japanese;
 const queue=parts.map(p=>({...p,voice:p.lang==='ja'?japanese:english})).filter(p=>p.voice);
 if(missingJa)logVoice('端末内の日本語音声がないため日本語部分は文字表示のみです。');
 if(!queue.length){scheduleLive();return;}
 const epoch=speechEpoch;tts=true;controls();let index=0;
 function next(){if(epoch!==speechEpoch||!voiceMode())return;
  if(index>=queue.length){tts=false;utterance=null;voiceStatus(missingJa?'Alexの発話が終了しました（日本語は文字表示のみ）。':'Alexの発話が終了しました。');controls();scheduleLive();return;}
  const part=queue[index++];try{const u=new SpeechSynthesisUtterance(part.text);utterance=u;u.voice=part.voice;u.lang=part.voice.lang;u.rate=Number($('rate').value);
  u.onstart=()=>{if(epoch===speechEpoch)voiceStatus(`Alexが発話中：${part.voice.name}`);};
  u.onend=()=>{if(epoch===speechEpoch)next();};
  u.onerror=e=>{if(epoch!==speechEpoch)return;stopTTS();pauseLive();voiceStatus('読み上げエラー：'+e.error);};
  speechSynthesis.speak(u);}catch(e){stopTTS();pauseLive();voiceStatus('読み上げエラー：'+e.message);}
 }next();
}
async function localState(lang){if(!SR)return 'unsupported';const r=new SR();if(!('processLocally'in r)||typeof SR.available!=='function')return 'unsupported';try{return await Promise.race([SR.available({langs:[lang],processLocally:true}),new Promise(resolve=>setTimeout(()=>resolve('unknown'),3500))]);}catch(e){logVoice('端末内認識の確認に失敗：'+e.message);return 'unknown';}}
const recognitionErrors={'not-allowed':'マイクが許可されていません。Chromeのサイト設定とmacOSのマイク権限を確認してください。','service-not-allowed':'音声認識サービスが許可されていません。ブラウザや学校の管理設定を確認してください。','audio-capture':'マイクが見つからないか使用できません。入力装置を確認してください。','network':'外部音声認識への通信に失敗しました。接続や学校のネットワーク制限を確認してください。','no-speech':'音声を検出できませんでした。もう一度話してください。','language-not-supported':'認識言語が非対応、または端末内言語パックが未準備です。','aborted':'音声認識を中止しました。'};
function cancelMic(){micEpoch++;if(asrPending&&preparing){closeASR();$('asrStatus').textContent='準備を中止しました。';}clearTimeout(micTimer);micTimer=null;const r=recognition;recognition=null;$('micLevel').value=0;$('micLevelText').textContent='停止中';stopMicNow=null;preparing=false;if(r)try{r.abort();}catch{}controls();}
let asrWorker=null,asrReady=false,asrId=0,asrPending=null;
function closeASR(reason='音声処理を中止しました。'){if(asrPending){const p=asrPending;asrPending=null;clearTimeout(p.timer);p.reject(Error(reason));}asrWorker?.terminate();asrWorker=null;asrReady=false;}
function callASR(type,extra={},transfer=[]){
 if(asrPending)throw Error('音声処理が実行中です。');
 if(!asrWorker){asrWorker=new Worker(new URL('asr-worker.js?v=0.4.2',document.baseURI),{type:'module'});asrWorker.onmessage=({data:m})=>{
  const p=asrPending;if(!p||m.id!==p.id)return;
  if(m.type==='progress'){if(Number.isFinite(m.progress))$('asrStatus').textContent=`音声モデル準備：${m.file||''} ${Math.round(m.progress)}%`;else $('asrStatus').textContent=`音声モデル準備：${m.file||m.status||''}`;return;}
  asrPending=null;clearTimeout(p.timer);m.type==='error'?p.reject(Error(m.message)):p.resolve(m);
 };asrWorker.onerror=e=>{logVoice('Whisper worker: '+e.message);closeASR('Whisper worker: '+(e.message||'起動失敗')); };}
 const id=++asrId;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{closeASR(type==='prepare'?'Whisperモデルの準備がタイムアウトしました。':'Whisperの文字起こしがタイムアウトしました。');},type==='prepare'?600000:90000);asrPending={id,resolve,reject,timer};try{asrWorker.postMessage({id,type,...extra},transfer);}catch(e){closeASR(e.message||String(e));}});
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
$('form').onsubmit=e=>{e.preventDefault();const t=$('message').value;if(t.trim()&&ready&&!busy&&!preparing&&!recognition){ $('message').value='';if(!voiceMode())$('message').focus({preventScroll:true});send(t);}};$('message').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('form').requestSubmit();}};
$('start').onclick=()=>sourceManager.mode()==='free'?send(`Let's talk about ${$('topic').value.toLowerCase()}.`,'start'):send(sourceManager.mode()==='grounded'?'Hello.':'Let’s talk about the material.','start');$('stop').onclick=()=>{pauseLive();cancelMic();controller?.abort();stopTTS();voiceStatus('Alexを停止しました。再開するには「話す」または「連続音声会話を開始」を押してください。');};$('reset').onclick=()=>{resetChat();$('chat').innerHTML='<p class="empty">新しい会話を始めましょう。</p>';};$('mic').onclick=()=>mic();
$('rate').oninput=updateRate;
for(const id of ['profile','threads','backend'])$(id).onchange=updateProfile;
$('releaseSpeech').onclick=()=>{if(busy||preparing||recognition||tts||live)return;closeASR();$('asrStatus').textContent='Whisperのメモリを解放しました。キャッシュは保持します。';controls();};
$('bench').onclick=async()=>{if(!ready||busy||preparing||recognition||tts||live)return;const cfg=activeConfig;if(!cfg)return;busy=true;controller=new AbortController();controls();const signal=controller.signal;const samples=[];try{for(const [i,q] of ['Describe a favorite food in two simple English sentences.','Describe a rainy day in two simple English sentences.'].entries()){if(signal.aborted)throw new DOMException('Stopped','AbortError');$('benchResult').textContent=`測定中 ${i+1}/2（Alexを停止で中止）`;const opts=chatOptions(current,'Reply in simple English, two short sentences.',[],q),t=performance.now();const res=await engine.createChatCompletion({...opts,max_tokens:48,temperature:0.1,top_p:0.9,cache_prompt:false,stream:false,abortSignal:signal});if(signal.aborted)throw new DOMException('Stopped','AbortError');const text=visibleAnswer(res.choices?.[0]?.message?.content,current);if(!text)throw Error('応答本文がありません。');samples.push({seconds:(performance.now()-t)/1000,tokens:res.usage?.completion_tokens,text});}const m=benchmarkSummary(samples,cfg.profile);$('benchResult').textContent=`${models[current].label} / ${cfg.profile.label} / 平均 ${m.avg?.toFixed(2)??'不明'}秒 / ${m.rate===null?'tokens/s 不明':m.rate.toFixed(1)+' tokens/s（入力処理込み・'+m.tokenSamples+'/2件）'}\n${samples.map((s,i)=>`${i+1}: ${s.seconds.toFixed(2)}秒 / ${s.tokens??'不明'} tokens / ${s.text}`).join('\n')}\n${m.advice} 設定は自動変更しません。`; }catch(e){$('benchResult').textContent=signal.aborted?'測定を中止しました。':'測定エラー：'+e.message;}finally{controller=null;busy=false;controls();}};
$('chatMode').onchange=()=>{if(!voiceMode()){pauseLive();if(recognition||preparing)cancelMic();stopTTS();voiceStatus('文字モードに切り替えました。');}else{voiceStatus('音声モードに切り替えました。「話す」または「連続音声会話を開始」を押してください。');}controls();};
document.querySelectorAll('input[name=model]').forEach(x=>x.addEventListener('change',()=>{controls();}));$('acceptLlama').onchange=controls;
updateCopy();updateRate();window.addEventListener('pagehide',()=>{pauseLive();cancelMic();stopTTS();controller?.abort();closeASR();});env();controls();

// Fixed synthetic turns: real app adapter, no learner transcript or personal data. One click.
let longReport=null;
function saveLongReport(){if(!longReport)return;const url=URL.createObjectURL(new Blob([JSON.stringify(longReport,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='alex-v0.4.2-'+(longReport.kind||'long')+'-'+longReport.started.replace(/[:.]/g,'-')+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
$('diagLongSave').onclick=saveLongReport;
async function runAutoDiagnostic(kind='long'){if(busy||preparing||recognition||tts||live)return;
 const longInputs=['My first concert was in Osaka.','I went to Lisbon last spring.','I dislike coffee.','I like miso ramen.','I put eggs on ramen.','I eat ramen at home.','I like science fiction movies.','I watched a movie yesterday.','I like music.','I enjoy reading books.','I collect stamps.','I like hiking.','I am learning to play the violin.','I bought the violin second-hand.','The instrument belonged to a retired teacher.','I like old cameras.','New cameras are not always better.','Limitations make photography interesting.','Learning English takes effort.','The process matters as much as the result.','I disagree. Convenience matters to me.','I like quiet places.','I enjoy drawing.','I play games at home.','Where was my first concert?','Where did I travel last spring?','Do I like coffee?','Who owned my violin before me?','What did I say about ramen?','I enjoy reading books.'];
 const themeInputs=['hi','I rake miso ramen','its deep broth. it has great impression','I like its rich taste.','The noodles are soft.','I put eggs on it.','At home.','I like garlic.','Because it is warm.','It reminds me of winter.','I like the smell.',"Let's talk about cameras."];
 const feedbackInputs=['hi','I like ramen','miso','I agree','I usually put corns on ramen','I eat instant ramen at home','I agree','I like spicyy seasoning','the spicy taste','What do you mean by that?','What is your intention?','何がわからないのですか','I don’t understand you','hi?','Do you speak Japanese?',"Let’s talk about cameras.",'I collect unusual lenses.','What makes an old lens interesting?'];
 const tasks=kind==='feedback'?feedbackInputs.map(input=>({input,level:'A2',topic:'Food'})):kind==='theme'?['A1','A2','B1','B2','C1'].flatMap(level=>themeInputs.map((input,j)=>({input,level,topic:'Food',reset:j===0,expected:j===0?'food':j===11?'camera':'ramen',expectedTurns:j===0?0:j===11?1:j}))):longInputs.map((input,i)=>({input,level:i<6?'A1':i<12?'A2':i<15?'B1':i<18?'B2':i<24?'C1':'B1',topic:'Free talk'}));
 longReport={version:'0.4.2',kind,started:new Date().toISOString(),status:'starting',planned:tasks.length,model:null,profile:null,records:[],errors:[]};$('diagLongSave').disabled=false;
 const checkpoint=()=>{try{localStorage.setItem('alex-v036-synthetic-long-report',JSON.stringify(longReport));}catch{}};checkpoint();let wake=null;
 try{if(!ready){$('diagLongStatus').textContent='保存済みモデルを起動中…';await load('cached');if(!ready)throw Error($('status').textContent);}
 busy=true;controller=new AbortController();controls();const signal=controller.signal;longReport.status='running';longReport.model=models[current].name;longReport.profile={...activeConfig.profile,threads:activeConfig.threads};
 try{wake=await navigator.wakeLock?.request?.('screen');}catch{}let state=newState(),prior=[],last='';
 for(const [i,task] of tasks.entries()){if(signal.aborted)throw new DOMException('Stopped','AbortError');const {input,level,topic}=task;if(task.reset){state=newState();prior=[];last='';}$('diagLongStatus').textContent=`${i+1}/${tasks.length} ${level} 実測中`;const t=performance.now();
 try{const reviewCalls=[];const r=await runDialogue(input,'normal',null,state,level,topic,prior,last,signal,reviewCalls);if(signal.aborted)throw new DOMException('Stopped','AbortError');state=r.state;last=r.text;prior.push({role:'user',content:input},{role:'assistant',content:last});longReport.records.push({turn:i+1,level,input,reply:last,stored:state.memory.turns.length,seconds:(performance.now()-t)/1000,trace:r.trace,...(kind==='feedback'?{calls:reviewCalls,handoffAfter:state.handoff}:{}),...(kind==='theme'?{expectedTheme:task.expected,expectedThemeTurns:task.expectedTurns,themeStateMatch:r.trace.theme?.label===task.expected&&r.trace.theme?.turns===task.expectedTurns}:{})});}
 catch(e){if(signal.aborted)throw e;longReport.errors.push({turn:i+1,error:String(e.message||e)});}checkpoint();}
 longReport.status=longReport.errors.length?'complete-with-errors':'complete';
 }catch(e){longReport.status=controller?.signal.aborted?'stopped':'error';longReport.errors.push({error:String(e.message||e)});}finally{longReport.finished=new Date().toISOString();checkpoint();if(wake)try{await wake.release();}catch{}busy=false;controller=null;controls();$('diagLongStatus').textContent=`${longReport.status}: ${longReport.records.length}/${tasks.length} 件（JSON保存）`;saveLongReport();}
}
// One-click reference diagnostic, fixed public-style sample facts, no teacher/student data.
async function runReferenceDiagnostic(){if(busy||preparing||recognition||tts||live)return;
 const make=(id,title,text)=>({id,title,parts:[{text,location:'fixed diagnostic'}],chunks:makeChunks([{text,location:'fixed diagnostic'}])});
 const materials=[make('d1','Winter Festival','The Winter Festival is a cultural event, observed primarily on December 25. The festival is a public holiday in many towns. Families give gifts. Visitors enjoy music.'),make('d2','Winter Festival Film','Winter Festival Film is a 2024 comedy film directed by Jane Smith.')];
 const tasks=[{mode:'grounded',q:'hi'},{mode:'grounded',q:'When is the Winter Festival?'},{mode:'grounded',q:'What do visitors enjoy?'},{mode:'grounded',q:'Who directed Winter Festival Film?'},{mode:'grounded',q:'When is Winter Festival Eve?'},...['hello','winter festival presents','a camera','I like old cameras.','Because they are fun.','24th dec.','As I said, it is 24th dec.','I eat cake.','I like music.','I like gifts.','What do you like about gifts?','Let’s talk about movies.'].map(q=>({mode:'lesson',q}))];
 longReport={version:'0.4.2',kind:'reference',started:new Date().toISOString(),status:'starting',planned:tasks.length,model:null,profile:null,records:[],errors:[]};$('diagLongSave').disabled=false;
 const checkpoint=()=>{try{localStorage.setItem('alex-v036-synthetic-long-report',JSON.stringify(longReport));}catch{}};checkpoint();let wake=null;
 try{if(!ready){await load('cached');if(!ready)throw Error($('status').textContent);}busy=true;controller=new AbortController();controls();const signal=controller.signal;longReport.status='running';longReport.model=models[current].name;longReport.profile={...activeConfig.profile,threads:activeConfig.threads};try{wake=await navigator.wakeLock?.request?.('screen');}catch{}
 let history=[],previousHits=[],previousQuery='',focus='',sourceId='',mode='';const state=newState();for(const [i,task] of tasks.entries()){if(signal.aborted)throw new DOMException('Stopped','AbortError');if(task.mode!==mode){history=[];previousHits=[];previousQuery='';focus='';sourceId='';mode=task.mode;}$('diagLongStatus').textContent=`資料実測 ${i+1}/${tasks.length}`;try{const t=performance.now(),p=planReference(materials,task.q,{mode,intent:classify(task.q,history.at(-1)?.alex).id,level:'A1',profile:activeConfig.profile,history,previousHits,previousQuery,focus,sourceId});const ctx={...p,mode,query:task.q,turns:history.length,hits:p.activity?.hits||p.hits||[]};const r=await runReference(task.q,ctx,state,'A1',signal);history.push({user:task.q,alex:r.text});previousHits=ctx.hits;previousQuery=task.q;focus=ctx.focus||focus;sourceId=ctx.sourceId||sourceId;longReport.records.push({turn:i+1,mode,input:task.q,reply:r.text,route:p.route,seconds:(performance.now()-t)/1000,trace:r.trace});}catch(e){if(signal.aborted)throw e;longReport.errors.push({turn:i+1,error:String(e.message||e)});}checkpoint();}
 longReport.status=longReport.errors.length?'complete-with-errors':'complete';}catch(e){longReport.status=controller?.signal.aborted?'stopped':'error';longReport.errors.push({error:String(e.message||e)});}finally{longReport.finished=new Date().toISOString();checkpoint();if(wake)try{await wake.release();}catch{}busy=false;controller=null;controls();$('diagLongStatus').textContent=`${longReport.status}: ${longReport.records.length}/${tasks.length} 件（JSON保存）`;saveLongReport();}}
$('diagReferenceAuto').onclick=runReferenceDiagnostic;
$('diagLongAuto').onclick=()=>runAutoDiagnostic('long');
$('diagThemeAuto').onclick=()=>runAutoDiagnostic('theme');
$('diagFeedbackAuto').onclick=()=>runAutoDiagnostic('feedback');
try{const stored=localStorage.getItem('alex-v036-synthetic-long-report');if(stored){longReport=JSON.parse(stored);$('diagLongSave').disabled=false;$('diagLongStatus').textContent='前回の固定データ実測結果を再保存できます。';}}catch{}

initDiagnostics({isBusy:()=>busy||preparing||!!recognition||tts||live,
 async modelTest(){if(!ready)throw Error('AIを先に起動してください。モデルの追加取得はしません。');busy=true;controller=new AbortController();controls();const t=performance.now();try{const q='When does the library open?',sources=[{id:'diagnostic',title:'Library test',chunks:makeChunks([{text:'The library opens at eight.',location:'本文'}])}],hits=retrieve(sources,q);if(!hits.length)throw Error('RAG検索結果なし');const opts=chatOptions(current,'You answer in English using only the supplied reference. Give a short answer.',[],`Reference: ${evidencePrompt(hits)}\nQuestion: ${q}`);const res=await engine.createChatCompletion({...opts,max_tokens:40,temperature:0.1,stream:false,abortSignal:controller.signal});const answer=visibleAnswer(res.choices?.[0]?.message?.content,current);if(!answer)throw Error('応答本文なし');const matched=/\beight\b|\b8(?::00)?\b/i.test(answer);return {name:'実AI・RAG '+models[current].label+' / '+(activeConfig?.profile.label||'設定不明'),state:matched?'PASS':'REVIEW',detail:answer,seconds:((performance.now()-t)/1000).toFixed(2)};}finally{busy=false;controller=null;controls();}},
 async conversationTest(report){
 if(!ready)throw Error('AIを先に起動してください。');busy=true;controller=new AbortController();controls();
 const key=current,signal=controller.signal;
 try{for(const [i,c] of comparisonCases.entries()){
   const args={...c,level:'A1',prior:c.prior||[]},policy=makePolicy(args);
   const user=c.reference?`<reference>\n[S1] ${c.reference}\n</reference>\nLearner: ${c.user}`:c.user;
   const prior=c.reference?[]:args.prior;
   // Alternate order to reduce systematic warm-up bias. Same decoding settings, no fixed seed guarantee.
   for(const variant of i%2?['new','old']:['old','new']){
    if(signal.aborted)throw new DOMException('Stopped','AbortError');
    const opts=chatOptions(key,variant==='old'?oldPolicy(args):policy.instruction,prior,user),t=performance.now();
    const res=await engine.createChatCompletion({...opts,max_tokens:policy.support?112:88,temperature:0.45,top_p:0.9,stream:false,abortSignal:signal});
    if(signal.aborted)throw new DOMException('Stopped','AbortError');
    const raw=visibleAnswer(res.choices?.[0]?.message?.content,key);
    const checked=raw?enforceAnswer(raw,policy):null;
    const metric=inspectAnswer(raw,policy),fmt=m=>`英語終端=${m.englishEnd?'○':'×'}, 質問=${m.questions}, 英語語数=${m.words}/${policy.limit}`;
    report({name:`${models[key].label} / ${c.id} / ${variant==='old'?'旧指示':'新指示'}`,state:raw?'REVIEW':'FAIL',detail:`入力: ${c.user}\n評価観点: ${c.check}\n生出力: ${raw||'（空）'}\n${fmt(metric)}${variant==='new'&&checked?'\n制御後: '+checked.text+'\n'+fmt(checked.final)+' / 補正: '+(checked.changes.join('・')||'なし'):''}`,seconds:((performance.now()-t)/1000).toFixed(2)});
   }
 }}finally{busy=false;controller=null;controls();}
 },
 async dynamicTest(report){
 if(!ready)throw Error('AIを先に起動してください。');busy=true;controller=new AbortController();controls();const signal=controller.signal;
 let total=0,calls=0,fallbacks=0,slots=0,modelSlots=0;const groups=[{level:'A1',topic:'Food',inputs:['hi','lets speak','ramen','delightful?','I like seven eleven ramen','you speek very difficurt','I like sushi','昨日、友達と映画を見た。','What food do you like?','Math is difficult.']},{level:'A2',topic:'Movies',inputs:['I like movies.','I watched a movie yesterday.','What movies do you like?']},{level:'B1',topic:'Music',inputs:['I love music.','Music helps me relax.','I disagree with you.']},{level:'B2',topic:'Food',inputs:['I like cheap ramen.','The atmosphere matters more to me.','I disagree. Price is important.','Coffee shops are a good example.','Anyway, let us talk about cameras.']},{level:'C1',topic:'Free talk',inputs:['I still use an old camera.','New cameras are not always better.','Limitations make creative choices interesting.','Learning English takes effort.','The process matters as much as the result.','What food do you like?']},{level:'A1',topic:'Food',inputs:['hi','misoramen','ramen',"I said, miso ramen. don't you remember?",'Eggs','At home',{input:'What did I say about ramen?',level:'B1'},{input:'What did I say about ramen?',level:'C1'}]},{level:'A1',topic:'Food',inputs:['hellp','ramne','yes, spicy','yes','yes',{input:'Yes, i ike rame',level:'B1'},{input:'I like miso type',level:'B1'}]}];
 try{for(const group of groups){let state=newState(),prior=[],last='';for(const item of group.inputs){const input=typeof item==='string'?item:item.input,level=typeof item==='string'?group.level:item.level;if(signal.aborted)throw new DOMException('Stopped','AbortError');const t=performance.now();const r=await runDialogue(input,'normal',null,state,level,group.topic,prior,last,signal);state=r.state;last=r.text;total++;calls+=r.trace.calls;fallbacks+=Number(r.trace.fallback);if(r.trace.frame.includes('optional LLM statement')||r.trace.frame.includes('new angle')||r.trace.frame.includes('discourse')){slots++;modelSlots+=Number(r.trace.slotSource==='model');}prior.push({role:'user',content:input},{role:'assistant',content:last});report({name:`動的フレーム / ${models[current].label} / ${level} / ${r.trace.intent}`,state:'REVIEW',detail:`入力: ${input}\n話題: ${r.trace.topic} / ${r.trace.frame}${r.trace.discourse?" / 談話: "+JSON.stringify(r.trace.discourse):""} / 記憶=${r.trace.memory?.retained??0}/40 / 既知=${r.trace.memory?.known?.join(', ')||'—'} / 質問=${r.trace.questionType} / 展開=${r.trace.branch||'—'} / LLM ${r.trace.calls}回 / 代替=${r.trace.fallback} / 一文の出所=${r.trace.slotSource}\n指示: ${r.trace.prompt||'JS処理'}\n${r.trace.attempts.map(a=>`生出力: ${a.raw||'（空）'} / 検査: ${a.issues.join(', ')||'通過'}`).join('\n')}\n最終: ${r.text}`,seconds:((performance.now()-t)/1000).toFixed(2)});}}report({name:'動的制御の集計',state:'REVIEW',detail:`${total}発話 / LLM ${calls}回 / 代替 ${fallbacks}回 / 通常フレームのLLM内容採用 ${modelSlots}/${slots}（品質は目視評価）`});}finally{busy=false;controller=null;controls();}
 },
 async asrTest(file){if(!asrReady)throw Error('先に音声モードの日英自動で「音声認識を準備」を実行してください。');if(file.size>5*1024*1024)throw Error('5MB以内の短いテスト音声を選択してください。');busy=true;controls();let ctx;try{ctx=new AudioContext();const decoded=await ctx.decodeAudioData(await file.arrayBuffer());if(decoded.duration>20||decoded.duration<.25)throw Error('0.25～20秒の音声を選択してください。');const offline=new OfflineAudioContext(1,Math.round(decoded.duration*16000),16000);const src=offline.createBufferSource();src.buffer=decoded;src.connect(offline.destination);src.start();const audio=(await offline.startRendering()).getChannelData(0);const t=performance.now();const res=await callASR('transcribe',{audio},[audio.buffer]);return {name:'実Whisper文字起こし',state:res.text?.trim()?'REVIEW':'FAIL',detail:res.text?.trim()||'空の応答',seconds:((performance.now()-t)/1000).toFixed(2)};}finally{if(ctx)await ctx.close().catch(()=>{});busy=false;controls();}}
});
