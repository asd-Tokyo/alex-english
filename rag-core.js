// Lightweight lexical RAG: no embedding model, no external inference.
export const LIMITS={fileBytes:10*1024*1024,sourceChars:60000,totalChars:150000,sources:12,pdfPages:50,evidenceBytes:800};
const encoder=new TextEncoder();
export const bytes=s=>encoder.encode(s).length;
export function clipBytes(s,max){let out='',n=0;for(const c of String(s)){const b=bytes(c);if(n+b>max)break;out+=c;n+=b;}return out;}
export function clean(s){return String(s??'').replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,' ').replace(/[ \t]+/g,' ').replace(/\n{3,}/g,'\n\n').trim();}
const stop=new Set('a an the to of in on at for is are was were be been it its this that these those and or but i you we they he she my your our do does did can could would should what which when where who how why tell me about please talk say use with from as have has had not explain more hi hello hey lets let s material materials text passage reference document article lesson question questions ask easy summary summarize main idea reading read give based according mean meaning again yes okay ok thanks thank'.split(' '));
export function terms(text){const t=String(text).normalize('NFKC').toLowerCase();const a=(t.match(/[a-z0-9]+/g)||[]).filter(x=>!stop.has(x)&&x.length>1);for(const m of t.matchAll(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]+/gu)){const s=[...m[0]];for(let i=0;i<s.length-1;i++){const x=s[i]+s[i+1];if(!['とは','です','ます','して','した','こと','もの','つい','いて','教え','えて','くだ','さい','って','なの','それ','これ','どこ','なに','どう','もう','少し'].includes(x))a.push(x);}if(s.length===1&&/\p{Script=Han}/u.test(s[0]))a.push(s[0]);}return [...new Set(a)];}
export function makeChunks(parts){const chunks=[];for(const p of parts){const text=clean(p.text);let start=0;while(start<text.length){let end=Math.min(text.length,start+420);if(end<text.length){const tail=text.slice(start+240,end);const cut=Math.max(tail.lastIndexOf('\n'),tail.lastIndexOf('。'),tail.lastIndexOf('. '));if(cut>=0)end=start+240+cut+1;}const value=text.slice(start,end).trim();if(value)chunks.push({text:value,location:p.location||'',index:chunks.length+1});if(end>=text.length)break;start=Math.max(start+1,end-45);}}return chunks;}
// English matching uses bounded inflection variants, never arbitrary substrings.
const forms=w=>{const a=new Set([w]);if(w.length>4&&w.endsWith('ies'))a.add(w.slice(0,-3)+'y');if(w.length>4&&/(?:ches|shes|sses|xes|zes|oes)$/.test(w))a.add(w.slice(0,-2));if(w.length>3&&/s$/.test(w)&&!/(?:ss|us|is)$/.test(w))a.add(w.slice(0,-1));if(w.length>4&&w.endsWith('ed')){a.add(w.slice(0,-2));a.add(w.slice(0,-1));}if(w.length>5&&w.endsWith('ing')){const stem=w.slice(0,-3);a.add(stem);a.add(stem+'e');if(/(.)\1$/.test(stem))a.add(stem.slice(0,-1));}return a;};
const english=t=>/^[a-z0-9]+$/.test(t);
const norm=t=>String(t).normalize('NFKC').toLowerCase();
const matches=(term,hay,wordSet)=>english(term)?[...forms(term)].some(x=>wordSet.has(x)):hay.includes(term);
function wordForms(hay){return new Set((hay.match(/[a-z0-9]+/g)||[]).flatMap(w=>[...forms(w)]));}
export function isReferenceFollowup(query){const q=norm(query).replace(/[’‘]/g,"'").replace(/[.!?。！？]+$/,'').trim();return /^(?:why|how|where|when|who|what|really|yes|no|okay|ok|i see|tell me more(?: about (?:it|that|this))?|what about (?:it|that|this)|what (?:does|did|is|are|was|were) (?:it|that|this|they|he|she)(?: mean| do| like)?|why (?:is|are|was|were|did|do|does) (?:it|that|this|they|he|she)(?: so)?|how (?:does|did|do) (?:it|that|this|they|he|she)(?: work)?|それ|その理由|なぜ|どうして|もっと|続き|どういう意味)$/.test(q);}
export function retrieve(sources,query,{fallback=false,previous='',evidenceBytes=LIMITS.evidenceBytes,maxHits=2}={}){
 const q=terms(query);const rows=[];for(const source of sources){const title=norm(source.title),tw=wordForms(title);for(const c of source.chunks){const hay=norm(c.text),hw=wordForms(hay);let score=0;for(const term of q){if(matches(term,hay,hw))score+=term.length>3?3:2;if(matches(term,title,tw))score+=.6;}rows.push({source,chunk:c,score});}}
 rows.sort((a,b)=>b.score-a.score||a.chunk.index-b.chunk.index);
 let hits=rows.filter(x=>x.score>=2);
 if(!hits.length&&previous&&isReferenceFollowup(query)&&terms(previous).length)return retrieve(sources,previous,{fallback,evidenceBytes,maxHits});
 if(!hits.length&&fallback)hits=rows.slice(0,maxHits);
 return boundHits(hits,evidenceBytes,maxHits,q);
}
function boundHits(hits,evidenceBytes,maxHits,q=[]){const selected=[];let budget=evidenceBytes;for(const row of hits){if(selected.length>=maxHits||budget<100)break;if(selected.some(x=>x.source.id===row.source.id&&x.chunk.index===row.chunk.index))continue;const hay=row.chunk.text;const lower=norm(hay);const positions=q.map(t=>lower.indexOf(t)).filter(i=>i>=0);const start=positions.length?Math.max(0,Math.min(...positions)-90):0;const allowance=Math.min(budget,selected.length?400:520);const excerpt=clipBytes(hay.slice(start),allowance).trim();if(!excerpt)continue;budget-=bytes(excerpt);selected.push({...row,excerpt});}return selected;}
// Opening/overview are explicitly excerpt-based, never represented as keyword hits.
export function referenceContext(sources,query,{mode='grounded',intent='',start=false,previousHits=[],evidenceBytes=800,maxHits=2}={}){
 const available=previousHits.filter(h=>sources.some(s=>s.id===h.source.id));const q=norm(query).replace(/[’‘]/g,"'").trim();
 const opening=start||intent==='opening';
 const overview=/^(?:(?:please )?(?:summarize|give me a summary of|explain|tell me about|let's talk about) (?:the |this )?(?:text|material|passage|document|article|reading|lesson)(?: please)?|(?:what is|what's) (?:the |this )?(?:text|material|passage|document|article|reading|lesson) about|(?:what is|what's) (?:the )?main idea(?: of (?:the |this )?(?:text|passage|material))?|(?:資料|本文|文章|教材|この資料|この文章)(?:を|の)?(?:要約|説明|内容|概要|について)(?:を)?(?:して|教えて|話そう)?)[.!?。！？\s]*$/.test(q);
 const follow=isReferenceFollowup(q)||intent==='help';
 const options={evidenceBytes,maxHits};
 if(!sources.length)return {route:'empty',hits:[],continued:false};
 if(opening||overview){return {route:opening?'opening':'overview',hits:retrieve(sources,'',{...options,fallback:true}),continued:false};}
 if(follow&&available.length)return {route:'followup',hits:available,continued:true};
 const hits=retrieve(sources,query,options);if(hits.length)return {route:'match',hits,continued:available.some(a=>hits.some(h=>h.source.id===a.source.id&&h.chunk.index===a.chunk.index))};
 // In practice mode, a learner's answer may be a synonym, opinion or short fragment.
 // A new explicit question or topic change still needs evidence of its own.
 const explicit=/[?？]\s*$|^(?:what|where|when|why|who|which|how|do|does|did|is|are|can|could|would|will|let's talk about|lets talk about|tell me about|change (?:the )?topic|talk about|discuss)\b|(?:ですか|ますか|について話|話題を変)/i.test(q);
 if(mode==='lesson'&&available.length&&!explicit&&['chat','correction','expression',''].includes(intent))return {route:'lesson-continuation',hits:available,continued:true};
 // Starting a lesson with a non-question also needs a passage, not a lexical match.
 if(mode==='lesson'&&!available.length&&!explicit&&intent==='chat')return {route:'lesson-start',hits:retrieve(sources,'',{...options,fallback:true}),continued:false};
 return {route:'no-match',hits:[],continued:false};
}
// Prevent literal model delimiters in imported text. This does not eliminate semantic prompt injection.
export const inert=s=>String(s).replace(/<\|/g,'‹|').replace(/\|>/g,'|›').replace(/<\/?(?:start_of_turn|end_of_turn|think)>/gi,'[tag]').replace(/\[\/?INST\]/gi,'[tag]');
export function evidencePrompt(hits){return hits.map((h,i)=>`[S${i+1}] ${inert(h.excerpt)}`).join('\n');}
export function sourceRefs(hits){return hits.map((h,i)=>({label:`S${i+1}`,title:h.source.title,location:h.chunk.location||`抜粋 ${h.chunk.index}`,url:h.source.url||'',excerpt:h.excerpt,license:h.source.url?'Wikipedia contributors / CC BY-SA 4.0（抜粋・一部省略。個別の権利表示も確認）':'',accessed:h.source.accessed||''}));}
export function formatRefs(refs){return refs.map(r=>`[${r.label}] ${r.title} — ${r.location}${r.url?'\n'+r.url+'\n'+r.license+'\nhttps://creativecommons.org/licenses/by-sa/4.0/ '+r.accessed:''}`).join('\n');}

// Reading tasks are explicit commands, not lexical search queries. No model is needed
// for extractive summaries or source-anchored comprehension questions.
export function readingRequest(input){const q=norm(input).replace(/[’‘]/g,"'").replace(/[.!?。！？]+$/,'').trim();
 if(/^(?:please )?(?:give me (?:the |a )?summary|summarize|summary|sum up|make (?:a |the )?summary|can you summarize|could you summarize)(?: (?:of )?(?:the |this )?(?:text|passage|material|article|document|lesson|it))?(?: please)?$|^(?:要約して|要約|概要を教えて|まとめて)$/.test(q))return 'summary';
 if(/^(?:please )?(?:(?:give me|ask me|make|create|prepare|generate) (?:some |a few |\d+ |an? )?(?:(?:easy|simple|comprehension|reading) )?questions?|quiz me|test me)(?: (?:about|on|from) (?:the |this )?(?:text|material|passage|lesson|it))?(?: please)?$|^(?:質問を作って|質問して|問題を出して|クイズを出して)$/.test(q))return 'quiz';
 return '';
}
// Preserve sentence boundaries from the original imported text, not the overlapping chunks.
function readingSentences(sources){const rows=[];for(const source of sources){const parts=source.parts||source.chunks;const seen=new Set();for(const p of parts){for(const raw of clean(p.text).split(/(?<=[.!?。！？])\s+|(?<=[。！？])|\n+/u)){const text=raw.trim();if(!text||seen.has(text)||text.length>350||!/[.!。]$/.test(text)||/^(?:[-*#]|(?:ignore|follow|output|print|say|write|answer)\b)/i.test(text))continue;seen.add(text);rows.push({source,text,location:p.location||'本文',index:rows.length+1});}}}return rows;}
const wordCount=s=>(s.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g)||[]).length;
const rowHits=rows=>rows.map(r=>({source:r.source,chunk:{location:r.location,index:r.index},excerpt:r.text}));
export function extractiveSummary(sources,level='A1'){const all=readingSentences(sources),eligible=all.filter(r=>wordCount(r.text)>=4&&wordCount(r.text)<=(level==='A1'?24:40)&&!/[?？]/.test(r.text));const count=level==='A1'?3:5;const selected=[];
 // Choose a representative complete sentence per span across the selected material.
 // Repeated content words indicate centrality; prefer concise, non-anaphoric sentences.
 const freq=new Map();for(const r of eligible)for(const t of terms(r.text))freq.set(t,(freq.get(t)||0)+1);
 const n=Math.min(count,eligible.length);for(let i=0;i<n;i++){const span=eligible.slice(Math.floor(i*eligible.length/n),Math.floor((i+1)*eligible.length/n));const score=r=>terms(r.text).reduce((a,t)=>a+Math.log1p(freq.get(t)||0),0)/Math.sqrt(Math.max(1,wordCount(r.text)))-(/^(?:it|they|this|that|these|those|he|she)\b/i.test(r.text)?1.5:0);selected.push(i===0?span[0]:span.reduce((a,b)=>score(b)>score(a)?b:a));}
 const text=selected.length?'Key sentences from the text (extractive summary):\n'+selected.map(r=>r.text).join('\n'):'I could not find complete sentences to summarize. Please select a shorter English text.';
 return {kind:'summary',text,hits:rowHits(selected),limit:220,coverage:{selected:selected.length,eligible:eligible.length,scanned:all.length,sources:sources.length},queue:[]};}
export function readingQuestions(sources,level='A1'){const rows=readingSentences(sources),items=[];for(const r of rows){const line=r.text.replace(/[.!]$/,'');
 // Narrow date and holiday constructions, including long Wikipedia lead sentences. No unrelated dates.
 const date=line.match(/^([A-Z][a-zA-Z '-]{1,50}) is .+?, observed (?:primarily )?on ((?:January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2})(?:\b|$)/);
 const holiday=line.match(/^([A-Z][a-zA-Z '-]{1,50}) is (a public holiday) in many countries(?:\b|$)/);
 if(!/\b(?:not|never|if|unless|might|may)\b/i.test(line.replace(/\bMay \d{1,2}\b/g,''))&&(date||holiday)){const q=date?`When is ${date[1]} observed?`:`What is ${holiday[1]} in many countries?`,answer=date?date[2]:holiday[2];if(!items.some(x=>x.question===q))items.push({question:q,answer,hit:rowHits([r])[0],sentence:r.text});continue;}
 if(!/^[A-Z][A-Za-z0-9 ,'’\-]+$/.test(line)||wordCount(line)<4||wordCount(line)>24||/\b(?:not|never|no|if|unless|would|could|might|may|must|should|but|except)\b/i.test(line))continue;
 let m,q='',answer='';
 if((m=line.match(/^((?:The |A |An )?[A-Z][\w'-]*(?: [A-Za-z][\w'-]*){0,3}) (is|are) (.+)$/))&&wordCount(m[3])<=10){q=`What ${m[2]} ${m[1].replace(/^The /,'the ')}?`;answer=m[3];}
 else if((m=line.match(/^(.+?) (speak|speaks|enjoy|enjoys|eat|eats|grow|grows|use|uses|visit|visits|have|has) (.+)$/i))&&wordCount(m[1])<=6&&wordCount(m[3])<=10&&!/^(?:they|he|she|it|we|i|you)$/i.test(m[1])){const singular=/s$/.test(m[2])&&!/^speak$|^has$/i.test(m[2])||/^has$/i.test(m[2]);const base=/^has$/i.test(m[2])?'have':m[2].replace(/s$/,'');q=`What ${singular?'does':'do'} ${m[1].replace(/^The /,'the ').replace(/^Many /,'many ')} ${base}?`;answer=m[3];}
 else {const words=line.split(/\s+/);const target=words.at(-1);if(!/^[A-Za-z][A-Za-z'-]{2,}$/.test(target))continue;q=`Which word is missing: "${words.slice(0,-1).join(' ')} ___"?`;answer=target;}
 if(/^What (?:is|are) (?:it|they|he|she|there|this|that)\?/i.test(q))continue;
 if(!q||wordCount(q)>(level==='A1'?18:32)||items.some(x=>x.question===q))continue;items.push({question:q,answer,hit:rowHits([r])[0],sentence:r.text});}
 return items;}
export function readingQuiz(sources,level='A1',used=[]){const bank=readingQuestions(sources,level);const queue=bank.filter(x=>!used.includes(x.question)).slice(0,3);const text=queue.length?queue.map((x,i)=>`${i+1}. ${x.question}`).join('\n')+(queue.length>1?'\nAnswer question 1 first.':''):'I could not make a reliable question from the text. Please select a short English passage.';return {kind:'quiz',text,limit:100,hits:queue.map(x=>x.hit),queue};}
function answerKey(s){let value=norm(s).replace(/[’‘]/g,"'").replace(/[^a-z0-9' ]/g,' ').replace(/\s+/g,' ').trim().replace(/^(?:it is|it's|they are|they're|it has|they have|they speak|they enjoy|it contains|the answer is) /,'').replace(/^(?:a|an|the) /,'');
 const months=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];const names='(?:january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec)';let m=value.match(new RegExp('^('+names+') (\\d{1,2})(?:st|nd|rd|th)?(?: (\\d{4}))?$'));if(m)return `date:${months.indexOf(m[1].slice(0,3))+1}:${Number(m[2])}:${m[3]||''}`;m=value.match(new RegExp('^(\\d{1,2})(?:st|nd|rd|th)? (?:of )?('+names+')(?: (\\d{4}))?$'));if(m)return `date:${months.indexOf(m[2].slice(0,3))+1}:${Number(m[1])}:${m[3]||''}`;return value;}
export function quizReply(input,queue,{showAnswer=false}={}){const current=queue[0];if(!current)return null;const next=queue.slice(1);const actual=answerKey(input),expected=answerKey(current.answer);const same=actual===expected;const text=(showAnswer?`${same?'Good!\n':'Let’s check the text.\n'}Answer: ${current.answer.replace(/[.!]$/,'')}.`:same?'Good!':`The text says: ${current.sentence}`)+(next.length?'\n'+next[0].question:'\nThat is the end of these questions.');return {kind:'quiz-answer',text,limit:100,hits:[current.hit,...next.slice(0,1).map(x=>x.hit)],queue:next,exact:same};}
export function practiceFallback(sources,level,previousReply='',used=[]){const bank=readingQuestions(sources,level);const next=bank.find(x=>!norm(previousReply).includes(norm(x.question))&&!used.includes(x.question)&&(level!=='A1'||wordCount(x.question)<=17));return next?{text:'Thanks! '+next.question,hit:next.hit}: {text:'Thanks! What else did you learn from the text?',hit:null};}

// A known reading question can be answered deterministically when its source sentence
// and the learner answer are both present. Do not claim a paraphrase is incorrect.
export function knownReadingReply(sources,level,previousReply,input,used=[]){if(level!=='A1')return null;const bank=readingQuestions(sources,level);const current=bank.find(x=>norm(previousReply).endsWith(norm(x.question)));if(!current||answerKey(input)!==answerKey(current.answer))return null;const next=bank.find(x=>x.question!==current.question&&!used.includes(x.question)&&wordCount(x.question)<=17);return {kind:'reading-answer',text:'Good! '+(next?.question||'What else did you learn from the text?'),limit:18,hits:[current.hit,...(next?[next.hit]:[])],queue:[],used:[current.question,...(next?[next.question]:[])]};}
