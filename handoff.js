import {isRepairRequest} from './dialogue-feedback.js?v=0.4.2';
// A small explicit conversational state, independent of KV cache. Never persisted.
const norm=s=>String(s||'').toLowerCase().replace(/[’]/g,"'").replace(/[.!?]+$/,'').replace(/\s+/g,' ').trim();
export function normalizeQuestion(s){return String(s).replace(/\bwhere do you to go\b/gi,'where do you go').replace(/\b(?:raman|ramne)\b/gi,'ramen');}
export const nonAnswer=s=>/^(?:i understand|i see|okay|ok|sorry|thanks)[.!\s]*$/i.test(String(s).trim())||/^(?:(?:sorry|oh|well|i see|i understand)[!, .]*\s*)*(?:i(?: am|'m) not sure|i (?:do not|don't) know|i (?:cannot|can't) answer|i (?:may have misunderstood|did not understand|didn't understand))\b[.!\s]*$/i.test(String(s).trim());
const repairRequest=s=>/^(?:don'?t you understand(?: me| my question)?|do you understand(?: me| my question)?|why (?:are you|aren't you) not sure|why (?:don't|do not) you know|you (?:didn't|did not|don't|do not) answer(?: my question)?|(?:please )?answer my question|that(?:'s| is) not what i asked|why are you unsure)$/i.test(norm(s));
// These are fictional habits for Alex, not recommendations or claims about named real businesses.
const venues=[
 [/\b(?:ramen)\b/,'ramen','I eat ramen at a shop near home.','I usually eat ramen at a small shop near home.'],
 [/\bsushi\b/,'sushi','I eat sushi at a shop near home.','I usually eat sushi at a small shop near home.'],
 [/\b(?:movies?|films?|cinema)\b/,'movies','I usually watch movies at home.','I often watch movies at home.'],
 [/\b(?:games?|gaming)\b/,'games','I usually play games at home.','I often play games at home.'],
 [/\b(?:music|songs?)\b/,'music','I usually listen to music at home.','I often listen to music at home.']
];
export function prepareHandoff(p,previous,last){
 const input=normalizeQuestion(p.original??p.input), prior=previous||null;
 const repair=(repairRequest(input)||prior?.status==='unresolved'&&isRepairRequest(input))&&!!prior?.question&&['answer','repair'].includes(prior.kind)&&(prior.status==='unresolved'||!last||norm(last)===norm(prior.answer));
 const question=repair?prior.question:input;
 if(p.rag||p.support&&!repair||(!repair&&p.intent!=='answer')||p.intent==='semantic-recall')return null;
 const q=norm(question);const personal=/^(?:(?:where|when|what|which|why|how) (?:do|did|would) you (?:go|eat|watch|play|listen|like|love|prefer|enjoy|cook|make|study|relax|spend|celebrate|visit|travel|read|drink|feel|want|usually|often|live|work)|(?:what|which) (?:is|are) your (?:favorite|favourite|hobby|hobbies|usual))\b/.test(q)&&! /\b(?:my|our|recommend|address|name of|best|near me|today|now|weather|price|hours|open|think about|remember)\b/.test(q);const venue=/^where do you (?:go (?:to )?(?:eat|watch|play|listen to)|eat|watch|play|listen to)\b/.test(q)&&personal&&!/\b(?:not|never|instead|when|if|in japan|in tokyo|in canada|with me)\b/.test(q)?venues.find(([r,k])=>r.test(q)&&((['ramen','sushi'].includes(k)&&/\beat\b/.test(q))||(k==='movies'&&/\bwatch\b/.test(q))||(k==='games'&&/\bplay\b/.test(q))||(k==='music'&&/\blisten\b/.test(q)))):null;
 const known=venue?{key:venue[1],answer:venue[2],rephrase:venue[3]}:null;
 // Keep explicit prior location answers, rather than overwriting a fictional habit.
 const old=known&&p.state.memory.turns.slice().reverse().filter(t=>/^where do you\b/i.test(normalizeQuestion(t.user))&&venue[0].test(normalizeQuestion(t.user))).flatMap(t=>t.alex.split(/(?<=[.!?])\s+/)).find(x=>/^I (?:usually |often )?(?:go|eat|watch|play|listen)\b/i.test(x)&&venue[0].test(x)&&/\b(?:at|near|in|to)\b/i.test(x)&&/\.$/.test(x)&&x.split(/\s+/).length<=Math.min(p.limit-(repair?1:0),p.level==='A1'?9:25));
 if(old)known.answer=old;
 if(known&&p.level==='A1'&&known.answer.split(/\s+/).length>9){known.answer=known.key==='ramen'?'I eat ramen at a small shop.':known.key==='sushi'?'I eat sushi at a small shop.':known.answer;} 
 if(repair&&known&&p.level!=='A1'&&(!old||old===venue[2]||old===venue[3]))known.answer=norm(prior.answer).includes(norm(venue[3]))?venue[2]:venue[3];
 return {kind:repair?'repair':'answer',question,original:String(p.original??p.input),normalized:input!==String(p.original??p.input),personal,priorStatus:prior?.status||null,priorAnswer:repair?prior.answer:null,known,policy:known?'fictional-habit-bank':'model-answer',status:'prepared'};
}
export function handoffFallback(h){if(!h)return '';if(h.known)return h.known.answer;if(h.kind==='repair')return 'Sorry, I missed your question. What do you mean?';return 'Sorry, I missed that. What do you mean?';}
export function finishHandoff(h,text,trace){if(!h)return null;const unresolved=trace.slotSource==='fallback'||trace.slotSource==='semantic-repair'||nonAnswer(text)||/\b(?:missed (?:that|your question)|ask it another way|say it another way|may have misunderstood)\b/i.test(text);return {...h,status:unresolved?'unresolved':'answered',answer:text,source:trace.slotSource||'none',released:true,obligation:unresolved?'pending':h.kind==='clarification'?'awaiting-learner-confirmation':'resolved'};}
