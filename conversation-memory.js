// Session-only shared memory. Raw evidence is separate from conservative derived facts.
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[’‘]/g,"'").trim();
const clean=s=>norm(s).replace(/[.!?。！？]+$/,'').trim();
const clip=(s,n)=>Array.from(String(s||'')).slice(0,n).join('');
const thin=s=>/^(?:yes|no|yeah|yep|nope|sure|ok(?:ay)?|right|true|exactly|i (?:do|don't|agree|disagree)|maybe|probably|はい|いいえ|うん|そう)[.!?。！？\s]*$/i.test(s.trim());
const negative=s=>/\b(?:don't|do not|doesn't|does not|didn't|did not|not|never|hate|dislike|no)\b|嫌い|好きじゃない|好きではない|苦手/i.test(s);
const quote=s=>JSON.stringify(clip(s,180));
export const explicitShift=s=>/^(?:anyway|by the way|changing (?:the )?subject|(?:let['’]s|let us|can we|could we) (?:talk about|discuss|change)|i want to talk about|new topic)\b|^(?:話題を変|別の話|ところで)/i.test(s.trim());
export const recallRequest=s=>/\b(?:don['’]?t you remember|do you remember|can you remember|what did i (?:say|tell you)|i (?:already|just) (?:said|told you)|i said,|you (?:forgot|already asked)|what (?:food|kind of ramen|movies|music|games|subject) do i like|what is my favou?rite (?:food|ramen|movie|music|game|subject))\b|(?:覚えて(?:る|いない|ますか)|さっき言った|もう言った)/i.test(s);
export function normalizeMemoryInput(s){return String(s).replace(/\b(miso|shio|shoyu|tonkotsu|spicy)ramen\b/gi,'$1 ramen').replace(/\bramne\b/gi,'ramen');}
export function newMemory(){return {turns:[],facts:{},pending:null,serial:0,nextTurn:0,promptFloor:0,scope:'',focus:'',lastContent:''};}
export function copyMemory(m){return m?JSON.parse(JSON.stringify(m)):newMemory();}
const questionSlots={
 'What food do you like?':'food','What kind of ramen do you like?':'ramen-type','What do you put on ramen?':'ramen-topping','What else do you put on it?':'ramen-topping','Which topping do you like best?':'ramen-topping','Where do you eat ramen?':'ramen-place','Where do you eat ramen with eggs?':'ramen-place','Who do you eat it with?':'ramen-place','What do you eat with ramen?':'ramen-side','What do you like about miso ramen?':'ramen-taste','What do you like about ramen?':'ramen-taste','What do you like about the soup?':'ramen-taste','What does the soup taste like?':'ramen-taste','What is your favorite part of the soup?':'ramen-taste','What do you put in your soup?':'ramen-cooking','What kind of sushi do you like?':'sushi-type','What do you put on pizza?':'pizza-type','What food do you make at home?':'food-home','What food do you want to try?':'food-new','What do you like to drink?':'food-drink','What do you eat with your friends?':'food-with','What other food do you like?':'food-other','What movies do you like?':'movie-kind','What movie did you see?':'movie-past','Who is your favorite character?':'movie-character','Where do you watch movies?':'movie-place','What happens in the movie?':'movie-story','What movie do you want to see?':'movie-next','What music do you like?':'music-kind','What song did you sing?':'music-karaoke','What song do you like?':'music-song','When do you listen to music?':'music-time','What music do you want to play?':'music-play','Who do you listen to?':'music-other','What games do you like?':'game-kind','Who do you play with?':'game-friends','What do you do in the game?':'game-action','When do you play games?':'game-time','What game do you want to play?':'game-next','What subject do you like?':'school-subject','What do you do after school?':'school-after','How do you study?':'school-study','What do you do with friends?':'school-friends','What do you want to learn?':'school-new'};
const ramenType=/\b(?:miso|shio|shoyu|tonkotsu|spicy|soy sauce|salt)\s*(?:ramen)?\b/i;
const foodItem=/\b(?:ramen|sushi|pizza|rice|curry|noodles?|bread|pasta|chicken|fish|eggs?|salad)\b/i;
const isQuestion=s=>/\?$/.test(s.trim())||/^(?:what|where|who|when|why|how|do|does|did|is|are|can|could|would|will|have)\b/i.test(s.trim());
function set(m,id,value,input,polarity='positive',scope=m.scope){if(!id||!value)return; m.facts[id]={value:clip(value,120),evidence:clip(input,240),polarity,scope,serial:m.serial};}
export function changeMemoryScope(m,topic,focus=''){if(m.scope!==topic){m.scope=topic;m.focus='';m.pending=null;m.lastContent='';}if(focus)m.focus=focus;}
export function observeMemory(m,input,intent,topic){
 const raw=normalizeMemoryInput(input),s=clean(raw);m.serial++;const pending=m.pending;const prevScope=m.scope;
 if(!['chat','correction','expression','recall'].includes(intent)||!s||thin(s)||isQuestion(raw)&&intent!=='recall')return;
 // Explicit preference, not another person's preference or a question. No general semantic inference.
 const pref=s.match(/^(?:yes[, ]+|actually[, ]+|no[, ]+)?i\s+(like|love|prefer|hate|dislike|don't like|do not like)\s+(.+)$/i);
 const favorite=s.match(/^my favou?rite (?:food|ramen|movie|music|game|subject) is\s+(.+)$/i);
 const value=pref?.[2]||favorite?.[1]||'';
 const simple=!/\b(?:but|although|if|unless|used to|might|maybe|sometimes|my friend|my brother|my sister)\b/i.test(s);
 if(simple&&value){const pol=negative(pref?.[1]||'')||negative(value)?'negative':'positive';
  const item=foodItem.exec(value)?.[0];
  if(item&&topic==='Food'){if(!(pol==='negative'&&ramenType.test(value)&&/\bramen\b/.test(value))||norm(m.facts.food?.value)===norm(value))set(m,'food',value,raw,pol,topic);if(/\bramen\b/.test(value)){const type=ramenType.exec(value);if(type)set(m,'ramen-type',type[0].trim(),raw,pol,topic);else if(pol==='negative')delete m.facts['ramen-type'];}}
  if(topic==='Movies'&&/\b(?:movies?|films?|anime)\b/.test(value))set(m,'movie-kind',value,raw,pol,topic);
  if(topic==='Music'&&/\b(?:music|songs?|j-pop|k-pop|rock|jazz|pop)\b/.test(value))set(m,'music-kind',value,raw,pol,topic);
  if(topic==='Games'&&/\b(?:games?|minecraft)\b/.test(value))set(m,'game-kind',value,raw,pol,topic);
  if(topic==='School life'&&/\b(?:english|maths?|science|history|school)\b/.test(value))set(m,'school-subject',value,raw,pol,topic);
 }
 // A short answer can fill only a matching pending question, not an arbitrary preference.
 if(pending&&pending.scope===topic&&prevScope===topic&&!explicitShift(s)&&!negative(s)&&intent==='chat'&&!/\b(?:but|because|if|maybe|not sure|my friend|my brother|my sister|he likes|she likes)\b/.test(s)){
  const id=pending.id;let v='';
  if(id==='food'&&foodItem.test(s)&&((/^[\w -]{1,45}$/.test(s)&&!/\b(?:i|we|my|you|he|she|they|it|is|are|was|were|eat|ate|buy|bought|make|made|cook|cooked|bad|terrible)\b/.test(s))||pref&&/^(?:like|love|prefer)$/.test(pref[1])))v=value||s;
  else if(id==='ramen-type'&&ramenType.test(s)&&(/^[\w ,'-]{1,45}$/.test(s)))v=ramenType.exec(s)[0].trim();
  else if(id==='ramen-place'&&!pref&&/\b(?:home|shop|restaurant|store|school|at work|outside)\b/.test(s))v=s;
  else if(id==='ramen-topping'&&!pref&&/\b(?:eggs?|corns?|butter|pork|onions?|cheese|vegetables|meat|garlic|seaweed)\b/.test(s))v=s;
  else if(id==='ramen-side'&&foodItem.test(s)&&!pref&&!/\bramen\b/.test(s))v=s;
  else if(id==='ramen-cooking'&&/\b(?:eggs?|corns?|butter|pork|salt|spicy|seasonings?|chili|pepper|garlic|onions?|vegetables)\b/.test(s))v=s;
  else if(id==='food-home'&&foodItem.test(s)&&!pref)v=s;
  else if(id==='food-drink'&&/\b(?:tea|coffee|water|milk|juice|cola|soda)\b/.test(s))v=s;
  else if(id==='ramen-taste'&&/\b(?:soup|broth|taste|flavor|flavour|noodles|spicy|salty|sweet|rich)\b/.test(s))v=s;
  else if(id==='sushi-type'&&/\b(?:tuna|salmon|fish|egg|shrimp|squid)\b/.test(s))v=s;
  else if(id==='pizza-type'&&/\b(?:cheese|pepperoni|ham|mushrooms?|tomato|pineapple)\b/.test(s))v=s;
  else if(id==='movie-kind'&&/\b(?:action|science fiction|sci-fi|comedy|horror|anime|drama|movies?)\b/.test(s))v=s;
  else if(id==='movie-place'&&/\b(?:home|cinema|theat[er]+|school|phone|tv)\b/.test(s))v=s;
  else if(id==='music-kind'&&/\b(?:j-pop|k-pop|rock|jazz|pop|classical|music)\b/.test(s))v=s;
  else if(id==='game-kind'&&/\b(?:minecraft|games?|chess|fortnite|pokemon)\b/.test(s))v=s;
  else if(id==='school-subject'&&/\b(?:english|maths?|science|history|art|music|japanese|physics)\b/.test(s))v=s;
  if(v){set(m,id,v,raw,'positive',topic);if(id==='ramen-topping'||id==='ramen-cooking'){set(m,id==='ramen-topping'?'ramen-cooking':'ramen-topping',v,raw,'positive',topic);}m.pending=null;
   if(id==='food'&&/\bramen\b/.test(v)){const t=ramenType.exec(v);if(t)set(m,'ramen-type',t[0].trim(),raw,'positive',topic);}
  }
 }
 if(topic==='Food'&&simple&&!negative(s)&&/\b(?:ramen|soup)\b/.test(s)&&/\b(?:put|add)\b/.test(s)&&/\b(?:corns?|eggs?|garlic|butter|chili|seasoning)\b/.test(s)){set(m,'ramen-topping',s,raw,'positive',topic);set(m,'ramen-cooking',s,raw,'positive',topic);}
 // Explicit revision of ramen preference (positive, negative or corrected type).
 if(topic==='Food'&&simple&&/\bramen\b/.test(s)&&/^i (?:like|love|prefer|hate|dislike|don't like|do not like)\b/i.test(s)&&ramenType.test(s)){
   const v=ramenType.exec(s)[0].trim();set(m,'ramen-type',v,raw,negative(s)?'negative':'positive',topic);
 }
 // Bare preference in response to a question is evidence; otherwise only keep the actual utterance.
 if(!explicitShift(s))m.lastContent=clip(raw,240);
}
export function knownBranch(m,id,topic){const f=m?.facts?.[id];return !!f&&f.scope===topic&&(f.polarity==='positive'||id==='ramen-type');}
export function focusFromMemory(m,topic){if(topic!=='Food')return '';const f=m.facts.food; if(f?.scope===topic&&f.polarity==='positive'){if(/\bramen\b/i.test(f.value))return 'ramen';if(/\bsushi\b/i.test(f.value))return 'sushi';if(/\bpizza\b/i.test(f.value))return 'pizza';}return '';}
export function applyRecallCorrection(m,input,topic){const match=norm(normalizeMemoryInput(input)).match(/\bi (?:already |just )?said[, ]+(?:i (?:like|love) )?((?:miso|shio|shoyu|tonkotsu|spicy) ramen)\b/);if(!match||topic!=='Food'||!/ramen[.!?, ]*(?:(?:don['’]?t|do|can) you remember[?!., ]*|$)/i.test(norm(input)))return '';const value=match[1],old=m.facts['ramen-type'];if(old&&old.value.replace(/\s+ramen$/,'')===value.replace(/\s+ramen$/,''))return '';if(old?.polarity==='negative')return 'Sorry! You said '+value+'.';m.serial++;set(m,'food',value,input,'positive',topic);set(m,'ramen-type',value,input,'positive',topic);return 'Sorry! '+value.charAt(0).toUpperCase()+value.slice(1)+'. I understand now.';}
export function recallText(m,input,level){
 const s=norm(input), f=Object.entries(m.facts).filter(([,v])=>v.scope===m.scope).sort((a,b)=>b[1].serial-a[1].serial);let hit;
 if(/\bramen\b|\bmiso\b|\bshio\b/.test(s))hit=f.find(([id,v])=>id==='ramen-type')||f.find(([id,v])=>id==='food'&&/\bramen\b/i.test(v.value));
 else if(/\b(?:favorite|favourite|like|food|prefer)\b/.test(s))hit=f.find(([id])=>/^(?:food|ramen-type|movie-kind|music-kind|game-kind|school-subject)$/.test(id));
 else if(/\b(?:where|home|place)\b/.test(s))hit=f.find(([id])=>id.endsWith('-place'));
 if(!hit&&/\b(?:i said|i told you|already said)\b/.test(s)){const t=m.turns.slice().reverse().find(t=>clean(t.user).length>2&&(' '+clean(s).replace(/[^\w ]/g,' ')+' ').includes(' '+clean(t.user).replace(/[^\w ]/g,' ')+' '));if(t&&t.user.split(/\s+/).length<=(level==='A1'?11:35))return `Sorry! You said, "${t.user.replace(/["\n]/g,' ')}".`;}
 if(hit){const [id,v]=hit;if(id==='ramen-type'){const type=v.value.replace(/\bramen\b/i,'').trim();return v.polarity==='positive'?`Sorry! You said ${type} ramen.`:`You said you don't like ${type} ramen.`;}if(['food','movie-kind','music-kind','game-kind','school-subject'].includes(id)&&v.value.split(/\s+/).length<=(level==='A1'?10:30))return `You said you ${v.polarity==='positive'?'like':"don't like"} ${v.value}.`;if(id.endsWith('-place')&&v.value.split(/\s+/).length<=8)return `You said, "${v.evidence.replace(/["\n]/g,' ')}".`;}
 // Targeted retrieval of verbatim previous learner evidence, not a fabricated paraphrase.
 const target=s.match(/\b(?:about|regarding) (.+?)[?.!]*$/)?.[1];
 if(target){const ts=target.split(/\s+/).filter(w=>w.length>2&&!['the','you','that','this','what'].includes(w));const t=m.turns.slice().reverse().find(t=>!['recall','help','vocabulary','repeat','slower','simpler','opening'].includes(t.intent)&&ts.some(w=>norm(t.user).split(/[^a-z0-9]+/).includes(w)));if(t&&t.user.split(/\s+/).length<=(level==='A1'?11:35))return `You said, "${t.user.replace(/["\n]/g,' ')}".`;}
 return '';
}
export function finishMemory(m,p,text){
 m.nextTurn=(m.nextTurn||0)+1;m.turns.push({id:m.nextTurn,user:clip(p.original??p.input,1200),alex:clip(text,1200),intent:p.intent,topic:p.memoryTopic||p.topic,level:p.level});if(m.turns.length>40)m.turns=m.turns.slice(5);
 const scope=p.memoryTopic||p.topic;const q=String(text).match(/[^.!?\n]*\?/g)?.at(-1)?.trim()||'';
 if(!['repeat','slower','simpler','help','vocabulary','recall','correction','expression'].includes(p.intent))m.pending=q?{question:q,id:questionSlots[q]||'',scope}:null;
 return m;
}
const bytes=s=>new TextEncoder().encode(s).length;
function utf8clip(s,n){let out='';for(const c of String(s)){if(bytes(out+c)>n)break;out+=c;}return out;}
// Up to 40 raw exchanges stay in JS. The short packet is supplemental; raw context is budgeted separately.
export function memoryPacket(m,{budget=480,advanced=false,level='A1'}={}){
 const facts=Object.entries(m.facts).filter(([,v])=>v.scope===m.scope).sort((a,b)=>b[1].serial-a[1].serial);
 let out='';const add=line=>{if(bytes(out+line+'\n')<=budget)out+=line+'\n';};
 for(const [id,v] of facts.slice(0,6))add(`${id} ${v.polarity}: ${quote(v.value)}`);
 if(m.pending&&!advanced)add('Last question: '+quote(m.pending.question));
 if(!advanced){const turns=m.turns.filter(t=>t.topic===m.scope&&!['help','repeat','slower','simpler','vocabulary'].includes(t.intent)).slice(-6);const remaining=Math.max(0,budget-bytes(out));const each=Math.max(12,Math.min(100,Math.floor(remaining/Math.max(1,turns.length))-16));for(const t of turns){add('Learner: '+JSON.stringify(utf8clip(t.user,each)));}if(turns.length&&bytes(out)<budget-28){const t=turns.at(-1);add('Last Alex: '+JSON.stringify(utf8clip(t.alex,Math.min(100,budget-bytes(out)-18))));}}
 return out.trim();
}

// Retrieve at most one older, lexically relevant learner utterance beyond the discourse window.
// This is a lexical hint, not semantic similarity or proof of topic continuity.
export function retrieveOlderEvidence(m,input,window,budget=120){
 const stop=new Set('the that this what with from about they them have been like love think want would could should really very more some much most just when where because said remember'.split(' '));
 const tokens=s=>new Set((norm(s).match(/[a-z]{4,}/g)||[]).filter(w=>!stop.has(w)));
 const q=tokens(input);const t=m.turns.slice(0,Math.max(0,m.turns.length-window)).reverse().find(t=>t.topic===m.scope&&['chat','correction','expression'].includes(t.intent)&&[...tokens(t.user)].some(w=>q.has(w)));
 return t?'Earlier learner: '+JSON.stringify(utf8clip(t.user,Math.max(0,budget-24))):'';
}
