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
