// Lightweight lexical RAG: no embedding model, no external inference.
export const LIMITS={fileBytes:10*1024*1024,sourceChars:60000,totalChars:150000,sources:12,pdfPages:50,evidenceBytes:800};
const encoder=new TextEncoder();
export const bytes=s=>encoder.encode(s).length;
export function clipBytes(s,max){let out='',n=0;for(const c of String(s)){const b=bytes(c);if(n+b>max)break;out+=c;n+=b;}return out;}
export function clean(s){return String(s??'').replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,' ').replace(/[ \t]+/g,' ').replace(/\n{3,}/g,'\n\n').trim();}
const stop=new Set('a an the to of in on at for is are was were be been it its this that these those and or but i you we they he she my your our do does did can could would should what which when where who how why tell me about please talk say use with from as have has had not explain more'.split(' '));
export function terms(text){const t=String(text).normalize('NFKC').toLowerCase();const a=(t.match(/[a-z0-9]+/g)||[]).filter(x=>!stop.has(x)&&x.length>1);for(const m of t.matchAll(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]+/gu)){const s=[...m[0]];for(let i=0;i<s.length-1;i++){const x=s[i]+s[i+1];if(!['とは','です','ます','して','した','こと','もの','つい','いて','教え','えて','くだ','さい','って','なの','それ','これ','どこ','なに','どう','もう','少し'].includes(x))a.push(x);}if(s.length===1&&/\p{Script=Han}/u.test(s[0]))a.push(s[0]);}return [...new Set(a)];}
export function makeChunks(parts){const chunks=[];for(const p of parts){const text=clean(p.text);let start=0;while(start<text.length){let end=Math.min(text.length,start+420);if(end<text.length){const tail=text.slice(start+240,end);const cut=Math.max(tail.lastIndexOf('\n'),tail.lastIndexOf('。'),tail.lastIndexOf('. '));if(cut>=0)end=start+240+cut+1;}const value=text.slice(start,end).trim();if(value)chunks.push({text:value,location:p.location||'',index:chunks.length+1});if(end>=text.length)break;start=Math.max(start+1,end-45);}}return chunks;}
export function retrieve(sources,query,{fallback=false,previous='',evidenceBytes=LIMITS.evidenceBytes,maxHits=2}={}){
 const q=terms(query);const prev=terms(previous);const rows=[];for(const source of sources){const title=source.title.normalize('NFKC').toLowerCase();for(const c of source.chunks){const hay=c.text.normalize('NFKC').toLowerCase();let score=0;for(const term of q){const has=/^[a-z0-9]+$/.test(term)?new RegExp('\\b'+term+'\\b').test(hay):hay.includes(term);if(has)score+=term.length>3?3:2;if(title.includes(term))score+=.6;}rows.push({source,chunk:c,score});}}
 rows.sort((a,b)=>b.score-a.score||a.chunk.index-b.chunk.index);
 let hits=rows.filter(x=>x.score>=2);
 // Only use previous query for explicit follow-up-like wording, not unrelated questions.
 if(!hits.length&&previous&&/^(?:why|how|what about|tell me more|and\b|それ|その|なぜ|どうして|もっと|続き)/i.test(query.trim())&&prev.length){return retrieve(sources,previous,{fallback,evidenceBytes,maxHits});}
 if(!hits.length&&fallback)hits=rows.slice(0,maxHits);
 const selected=[];let budget=evidenceBytes;for(const row of hits){if(selected.length>=maxHits||budget<100)break;if(selected.some(x=>x.source.id===row.source.id&&x.chunk.index===row.chunk.index))continue;const hay=row.chunk.text;const lower=hay.toLowerCase();const positions=q.map(t=>lower.indexOf(t)).filter(i=>i>=0);let start=positions.length?Math.max(0,Math.min(...positions)-90):0;const allowance=Math.min(budget,selected.length?400:520);const excerpt=clipBytes(hay.slice(start),allowance).trim();if(!excerpt)continue;budget-=bytes(excerpt);selected.push({...row,excerpt});}return selected;
}
// Prevent literal model delimiters in imported text. This does not eliminate semantic prompt injection.
export const inert=s=>String(s).replace(/<\|/g,'‹|').replace(/\|>/g,'|›').replace(/<\/?(?:start_of_turn|end_of_turn|think)>/gi,'[tag]').replace(/\[\/?INST\]/gi,'[tag]');
export function evidencePrompt(hits){return hits.map((h,i)=>`[S${i+1}] ${inert(h.excerpt)}`).join('\n');}
export function sourceRefs(hits){return hits.map((h,i)=>({label:`S${i+1}`,title:h.source.title,location:h.chunk.location||`抜粋 ${h.chunk.index}`,url:h.source.url||'',excerpt:h.excerpt,license:h.source.url?'Wikipedia contributors / CC BY-SA 4.0（抜粋・一部省略。個別の権利表示も確認）':'',accessed:h.source.accessed||''}));}
export function formatRefs(refs){return refs.map(r=>`[${r.label}] ${r.title} — ${r.location}${r.url?'\n'+r.url+'\n'+r.license+'\nhttps://creativecommons.org/licenses/by-sa/4.0/ '+r.accessed:''}`).join('\n');}
