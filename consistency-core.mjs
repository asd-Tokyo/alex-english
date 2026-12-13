// Conservative experimental rule set. Unknown is NOT evidence of correctness.
const norm=s=>String(s).toLowerCase().replace(/[’]/g,"'").replace(/\s+/g,' ').trim();
const tidy=s=>norm(s).replace(/[.!?]+$/,'').trim();
const person=(s,speaker)=>{s=norm(s);const other=speaker==='learner'?'alex':'learner';if(['i','me','my'].includes(s))return speaker;if(['you','your'].includes(s))return other;if(s.startsWith('my '))return speaker+':'+s.slice(3);if(s.startsWith('your '))return other+':'+s.slice(5);return s;};
export function extract(text,speaker,id){
 const out=[];for(const raw of String(text).split(/(?<=[.!?])\s+|\n+/)){let s=tidy(raw).replace(/^(?:i see|right|okay|ok|yes),\s*/,'');if(!s||/[?"“”]/.test(raw)||/\b(?:if|unless|might|may|maybe|perhaps|would|could|should|said|says|think|guess|suppose|wish|used to|not only|but|except|rather than|or|and|never mind)\b/.test(s))continue;
 const put=(actor,predicate,object,polarity=true,qualifier='',recipient='')=>out.push({actor:person(actor,speaker),predicate,object:tidy(object),polarity,qualifier,recipient:recipient?person(recipient,speaker):'',source:id,speaker,quote:raw.trim()});let m;
 if((m=s.match(/^(i|you) (?:am|are) not afraid of ([a-z ]+), only ([a-z ]+)$/))){put(m[1],'fear',m[2],false);put(m[1],'fear',m[3],true);continue;}
 if(s.includes(','))continue;
 if((m=s.match(/^(i|you|my (?:friend|brother|sister|father|mother)|your (?:friend|brother|sister|father|mother)) (like|likes|dislike|dislikes|love|loves|hate|hates|do not like|don't like|does not like|doesn't like) (.+)$/))) {put(m[1],'like',m[3],!/(?:dislike|hate|not|n't)/.test(m[2]));continue;}
 if((m=s.match(/^(my|your) first concert was in (.+)$/))){put(m[1],'first concert place',m[2]);continue;}
 if((m=s.match(/^(?:the first concert (i|you) attended) was in (.+)$/))){put(m[1],'first concert place',m[2]);continue;}
 if((m=s.match(/^(i|you) (went|traveled|travelled|did not travel|didn't travel|did not go|didn't go) to (.+?)(?: (last spring|last summer|last year|yesterday))?$/))){put(m[1],'travel to',m[3],!/(?:not|n't)/.test(m[2]),m[4]||'');continue;}
 if((m=s.match(/^(i|you) went with (my|your) (cousin|friend|brother|sister) ([\w-]+)$/))){put(m[1],'travel with',m[4],true,m[3]+' of '+person(m[2],speaker));continue;}
 if((m=s.match(/^(my|your) father introduced (me|you) to (.+)$/))){put(m[1]+' father','introduce hobby',m[3],true,'',m[2]);continue;}
 if((m=s.match(/^([\w-]+) (cannot|can't|can|can not) hear well$/))){put(m[1],'hear well','',m[2]==='can');continue;}
 if((m=s.match(/^([\w-]+) is (older|younger) than ([\w-]+)$/))){put(m[2]==='older'?m[1]:m[3],'older than',m[2]==='older'?m[3]:m[1]);continue;}
 if((m=s.match(/^(i|you|my father|your father|my friend|your friend|[a-z][\w-]*) gave (.+?) to (me|you|my father|your father|my friend|your friend|[a-z][\w-]*)$/))){put(m[1],'give',m[2],true,'',m[3]);continue;}
 if((m=s.match(/^(i|you) (am|are) (not )?afraid of (.+)$/))){put(m[1],'fear',m[4],!m[3]);continue;}
 if((m=s.match(/^(i|you) (?:now )?work (?:at|in) (.+)$/))){put(m[1],'work at',m[2].replace(/ now$/,''),true,'current');continue;}
 if((m=s.match(/^(i|you) (?:am|are) learning to play (.+)$/))){put(m[1],'learn instrument',m[2]);continue;}
 if((m=s.match(/^(?:the instrument|the violin) belonged to (.+)$/))){put(speaker+':violin','previous owner',m[1].replace(/^(?:a|an|the) /,''));continue;}
 if((m=s.match(/^(coffee|tea|ramen|miso ramen) is (my|your) favorite$/))){put(m[2],'like',m[1],true);continue;}
 }return out;}
const key=f=>[f.actor,f.predicate,f.object,f.qualifier,f.recipient].join('|');
export function check(candidate,facts,{recall=false,expectedActor=null,expectedPredicate=null}={}){
 const claims=extract(candidate,'alex','candidate'), conflicts=[], matches=[];
 for(const c of claims){for(const f of facts){if(key(c)===key(f)&&c.polarity!==f.polarity)conflicts.push({type:'polarity',claim:c,source:f});if(key(c)===key(f)&&c.polarity===f.polarity)matches.push({claim:c,source:f});if(c.actor===f.actor&&c.predicate===f.predicate&&c.predicate==='first concert place'&&c.object!==f.object)conflicts.push({type:'exclusive-place',claim:c,source:f});if(c.predicate==='older than'&&f.predicate==='older than'&&c.actor===f.object&&c.object===f.actor)conflicts.push({type:'comparison-reversed',claim:c,source:f});if(c.actor!==f.actor&&c.predicate==='give'&&f.predicate==='give'&&c.object===f.object&&c.recipient===f.actor&&f.recipient===c.actor&&recall)conflicts.push({type:'agent-recipient-reversed',claim:c,source:f});}
 if(recall&&expectedActor&&c.actor!==expectedActor&&facts.some(f=>f.actor===expectedActor&&f.predicate===c.predicate&&f.object===c.object&&f.polarity===c.polarity))conflicts.push({type:'speaker-mismatch',claim:c});}
 return {route:conflicts.length?'repair':claims.length&&claims.every(c=>matches.some(m=>m.claim===c))&&(!recall||(!expectedActor&&!expectedPredicate)||claims.some(c=>(!expectedActor||c.actor===expectedActor)&&(!expectedPredicate||c.predicate===expectedPredicate)))&&claims.length===String(candidate).trim().split(/(?<=[.!?])\s+|\n+/).filter(Boolean).length?'supported':'unverified',claims,conflicts,matches};
}
export function ledger(history){let f=[];for(const t of history){for(const [speaker,raw] of [['learner',t.user],['alex',t.alex]])for(const fact of extract(raw,speaker,(speaker==='learner'?'U':'A')+t.id)){// explicit later claims supersede matching polarity only; exclusive place corrections replace prior place.
 if(speaker==='alex'&&f.some(x=>x.speaker==='learner'&&x.actor===fact.actor&&x.predicate===fact.predicate))continue;
 if(speaker==='alex'&&(fact.actor==='learner'||fact.actor.startsWith('learner:')||fact.recipient==='learner'))continue;if(speaker==='learner'&&(fact.actor==='alex'||fact.actor.startsWith('alex:')||fact.recipient==='alex'))continue;
 f=f.filter(x=>key(x)!==key(fact)&&!(x.actor===fact.actor&&x.predicate===fact.predicate&&fact.predicate==='first concert place'));f.push(fact);}}return f;}
export function factText(facts){return facts.map(f=>`${f.source}: subject=${f.actor}; action=${f.predicate}; object=${f.object||'-'}; polarity=${f.polarity?'positive':'negative'}${f.qualifier?'; qualifier='+f.qualifier:''}${f.recipient?'; recipient='+f.recipient:''}`).join('\n');}
export function handoff(history,ids){const original=history.filter(t=>ids.includes(t.id));const facts=ledger(history).filter(f=>original.some(t=>f.source.slice(1)===String(t.id)));return {version:1,ids:[...new Set(ids)],facts,original:original.map(t=>({...t}))};}
// handoff is a transient copy; the permanent history is not erased on release.
export class Transaction{constructor(history){this.history=history;this.pending=null;this.state='idle';this.events=[];}begin(ids){if(this.state!=='idle')throw Error('busy');this.pending=handoff(this.history,ids);this.state='prepared';this.events.push('prepared');return this.pending;}validate(candidate,opts){if(this.state!=='prepared')throw Error('not prepared');const decision=check(candidate,ledger(this.history),opts);this.state='reviewed';this.events.push(decision.route);this.decision=decision;this.candidate=candidate;return decision;}commit({user,allowUnverified=false}={}){if(this.state!=='reviewed'||this.decision.route==='repair'||(this.decision.route==='unverified'&&!allowUnverified))throw Error('not approved');this.history.push({id:(this.history.at(-1)?.id||0)+1,user,alex:this.candidate});this.events.push('commit');this.release();}release(){this.pending=null;this.candidate=null;this.decision=null;this.state='idle';this.events.push('release');}abort(){this.events.push('abort');this.release();}}
export function parseSimple(raw){const t=String(raw).trim().toUpperCase().replace(/^\[([ADQHU])\]$/,'$1');return /^[ADQHU]$/.test(t)?t:null;}
export function simpleRoute(text,label){const question=/\?\s*$/.test(text),help=/^(?:you can say|try saying|it means)\b/i.test(text);return question&&label!=='Q'||help&&label!=='H'?'disagreement':label===null||label==='U'?'unverified':'compatible';}
