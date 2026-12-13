// Conservative experimental rule set. Unknown is NOT evidence of correctness.
const norm=s=>String(s).toLowerCase().replace(/[’]/g,"'").replace(/\s+/g,' ').trim();
const tidy=s=>norm(s).replace(/[.!?]+$/,'').trim();
const person=(s,speaker)=>{s=norm(s);const other=speaker==='learner'?'alex':'learner';if(['i','me','my'].includes(s))return speaker;if(['you','your'].includes(s))return other;if(s.startsWith('my '))return speaker+':'+s.slice(3);if(s.startsWith('your '))return other+':'+s.slice(5);return s;};
export function extract(text,speaker,id,{referenceActor=null}={}){
 const out=[];for(const raw of String(text).split(/(?<=[.!?])\s+|\n+/)){let s=tidy(raw).replace(/^(?:i see|i agree|right|okay|ok|yes|actually|no),\s*/,'');if(!s||/[?"“”]/.test(raw)||/\b(?:if|unless|might|may|maybe|perhaps|would|could|should|said|says|think|guess|suppose|wish|not only|but|except|rather than|or|and|never mind)\b/.test(s))continue;
 const put=(actor,predicate,object,polarity=true,qualifier='',recipient='')=>out.push({actor:person(actor,speaker),predicate,object:tidy(object),polarity,qualifier,recipient:recipient?person(recipient,speaker):'',source:id,speaker,quote:raw.trim()});let m;
 if((m=s.match(/^(i|you) (?:am|are) not afraid of ([a-z ]+), only ([a-z ]+)$/))){put(m[1],'fear',m[2],false);put(m[1],'fear',m[3],true);continue;}
 if(s.includes(','))continue;
 if((m=s.match(/^(i|you|my (?:friend|brother|sister|father|mother)|your (?:friend|brother|sister|father|mother)) (like|likes|dislike|dislikes|love|loves|hate|hates|do not like|don't like|does not like|doesn't like) (.+)$/))) {put(m[1],'like',m[3],!/(?:dislike|hate|not|n't)/.test(m[2]));continue;}
 if((m=s.match(/^(my|your) first concert was in (.+)$/))){put(m[1],'first concert place',m[2]);continue;}
 if((m=s.match(/^(?:the first concert (i|you) attended) was in (.+)$/))){put(m[1],'first concert place',m[2]);continue;}
 if((m=s.match(/^(i|you) (went|traveled|travelled|did not travel|didn't travel|did not go|didn't go) to (.+?)(?: (last spring|last summer|last year|yesterday))?$/))){put(m[1],'travel to',m[3],!/(?:not|n't)/.test(m[2]),m[4]||'');continue;}
 if((m=s.match(/^(i|you) went with (my|your) (cousin|friend|brother|sister) ([\w-]+)$/))){put(m[1],'travel with',m[4],true,m[3]+' of '+person(m[2],speaker));continue;}
 if((m=s.match(/^(?:a hobby that )?(my|your) father introduced (me|you) to (?:was )?(.+)$/))){put(m[1]+' father','introduce hobby',m[3],true,'',m[2]);continue;}
 if((m=s.match(/^([\w-]+) (cannot|can't|can|can not) hear well$/))){put(m[1],'hear well','',m[2]==='can');continue;}
 if((m=s.match(/^([\w-]+) is (older|younger) than ([\w-]+)$/))){put(m[2]==='older'?m[1]:m[3],'older than',m[2]==='older'?m[3]:m[1]);continue;}
 if((m=s.match(/^(i|you|my father|your father|my friend|your friend|[a-z][\w-]*) gave (.+?) to (me|you|my father|your father|my friend|your friend|[a-z][\w-]*)$/))){put(m[1],'give',m[2],true,'',m[3]);continue;}
 if((m=s.match(/^(i|you) (am|are) (not )?afraid of (.+)$/))){put(m[1],'fear',m[4],!m[3]);continue;}
 if((m=s.match(/^(i|you) (?:now )?work (?:at|in) (.+)$/))){put(m[1],'work at',m[2].replace(/ now$/,''),true,'current');continue;}
 if((m=s.match(/^(i|you) (?:am|are) learning to play (.+)$/))){put(m[1],'learn instrument',m[2]);continue;}
 if((m=s.match(/^(my|your) violin (?:used to belong|previously belonged) to (.+)$/))){put(person(m[1],speaker)+':violin','previous owner',m[2].replace(/^(?:a|an|the) /,''));continue;}
 if((m=s.match(/^(my|your|the) (?:instrument|violin) belonged to (.+)$/))){const owner=m[1]==='the'?referenceActor:person(m[1],speaker)+':violin';if(owner)put(owner,'previous owner',m[2].replace(/^(?:a|an|the) /,''));continue;}
 if((m=s.match(/^([a-z][a-z -]{0,60}) is (my|your) favou?rite$/))){put(m[2],'like',m[1],true);continue;}
 }return out;}
const key=f=>[f.actor,f.predicate,f.object,f.qualifier,f.recipient].join('|');
export function check(candidate,facts,{recall=false,expectedActor=null,expectedPredicate=null,referenceActor=null}={}){
 const claims=extract(candidate,'alex','candidate',{referenceActor}), conflicts=[], matches=[];
 for(const c of claims){for(const f of facts){if(key(c)===key(f)&&c.polarity!==f.polarity)conflicts.push({type:'polarity',claim:c,source:f});if(key(c)===key(f)&&c.polarity===f.polarity)matches.push({claim:c,source:f});if(c.actor===f.actor&&c.predicate===f.predicate&&c.predicate==='first concert place'&&c.object!==f.object)conflicts.push({type:'exclusive-place',claim:c,source:f});if(c.predicate==='older than'&&f.predicate==='older than'&&c.actor===f.object&&c.object===f.actor)conflicts.push({type:'comparison-reversed',claim:c,source:f});if(c.actor!==f.actor&&c.predicate==='give'&&f.predicate==='give'&&c.object===f.object&&c.recipient===f.actor&&f.recipient===c.actor&&recall)conflicts.push({type:'agent-recipient-reversed',claim:c,source:f});}
 if(recall&&expectedActor&&(!expectedPredicate||c.predicate===expectedPredicate)&&c.actor!==expectedActor&&facts.some(f=>f.actor===expectedActor&&f.predicate===c.predicate&&f.object===c.object&&f.polarity===c.polarity))conflicts.push({type:'speaker-mismatch',claim:c});}
 return {route:conflicts.length?'repair':claims.length&&claims.every(c=>matches.some(m=>m.claim===c))&&(!recall||(!expectedActor&&!expectedPredicate)||claims.some(c=>(!expectedActor||c.actor===expectedActor)&&(!expectedPredicate||c.predicate===expectedPredicate)))&&claims.length===String(candidate).trim().split(/(?<=[.!?])\s+|\n+/).filter(Boolean).length?'supported':'unverified',claims,conflicts,matches};
}
export function ledger(history){let f=[];for(const [index,t] of history.entries()){for(const [speaker,raw] of [['learner',t.user],['alex',t.alex]]){
 // Resolve 'the instrument' only with a nearby explicit violin antecedent, with no competing instrument.
 const recent=history.slice(Math.max(0,index-2),index).map(x=>speaker==='learner'?x.user:x.alex).join(' ');
 const explicit=/\b(?:i (?:bought|have|own) (?:a |the |my )?violin|i am learning to play (?:the )?violin|my violin)\b/i.test(recent);
 const competing=/\b(?:piano|guitar|cello|flute|trumpet|instrument[s]?|viola|drum[s]?)\b/i.test(recent);
 const ref=explicit&&!competing?speaker+':violin':null;
 const skip=['expression','correction','vocabulary','help','repeat','recall','semantic-recall','slower','simpler'].includes(t.intent);
 for(const fact of extract(skip?'':raw,speaker,(speaker==='learner'?'U':'A')+t.id,{referenceActor:ref})){// explicit later claims supersede matching polarity only; exclusive place corrections replace prior place.
 if(speaker==='alex'&&f.some(x=>x.speaker==='learner'&&x.actor===fact.actor&&x.predicate===fact.predicate))continue;
 if(speaker==='alex'&&(fact.actor==='learner'||fact.actor.startsWith('learner:')||fact.recipient==='learner'))continue;if(speaker==='learner'&&(fact.actor==='alex'||fact.actor.startsWith('alex:')||fact.recipient==='alex'))continue;
 f=f.filter(x=>key(x)!==key(fact)&&!(x.actor===fact.actor&&x.predicate===fact.predicate&&fact.predicate==='first concert place'));f.push(fact);}}}return f;}

// Recall targets are intentionally a small, explicit grammar. A missing fact is not a licence to invent.
export function recallSpec(input){const s=tidy(input);let m;
 if((m=s.match(/^where (?:was|did) (my|your) first concert(?: take place)?$/)))return {actor:m[1]==='my'?'learner':'alex',predicate:'first concert place',optional:m[1]==='your'};
 if((m=s.match(/^where did (i|you) (?:travel|go) (last spring|last summer|last year|yesterday)$/)))return {actor:m[1]==='i'?'learner':'alex',predicate:'travel to',qualifier:m[2],optional:m[1]==='you'};
 if((m=s.match(/^what hobby did (my|your) father introduce (me|you) to$/))&&((m[1]==='my')===(m[2]==='me')))return {actor:(m[1]==='my'?'learner':'alex')+':father',predicate:'introduce hobby',recipient:m[2]==='me'?'learner':'alex',optional:m[1]==='your'};
 if((m=s.match(/^who owned (my|your) violin before (me|you)$/))&&((m[1]==='my')===(m[2]==='me')))return {actor:(m[1]==='my'?'learner':'alex')+':violin',predicate:'previous owner',optional:m[1]==='your'};
 if((m=s.match(/^do (i|you) like ([a-z][a-z -]{0,50})$/)))return {actor:m[1]==='i'?'learner':'alex',predicate:'like',object:tidy(m[2]),optional:m[1]==='you'};
 return null;
}
const cap=s=>s.charAt(0).toUpperCase()+s.slice(1);
export function directRecall(spec,facts){if(!spec)return null;const eligible=facts.filter(f=>f.actor===spec.actor&&f.predicate===spec.predicate&&(!spec.qualifier||f.qualifier===spec.qualifier)&&(!spec.recipient||f.recipient===spec.recipient)&&(!spec.object||f.object===spec.object));
 if(eligible.length!==1)return null;const f=eligible[0],who=spec.actor==='learner'?'You':'I',poss=spec.actor.startsWith('learner')?'Your':'My';
 // Render a narrow set of grammatical, evidence-backed statements without a model call.
 let text='';const value=f.quote.match(new RegExp(f.object.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'i'))?.[0]||f.object;
 if(f.predicate==='first concert place'&&f.polarity)text=`${poss} first concert was in ${cap(value)}.`;
 if(f.predicate==='travel to'&&f.polarity)text=`${who} went to ${cap(value)} ${f.qualifier}.`;
 if(f.predicate==='introduce hobby'&&f.polarity)text=`${poss} father introduced ${poss==='Your'?'you':'me'} to ${value}.`;
 if(f.predicate==='previous owner'&&f.polarity){const owner=f.quote.match(/(?:belonged|belong) to (.+?)[.!?]*$/i)?.[1]||value;text=`${poss} violin belonged to ${owner}.`;}
 if(f.predicate==='like')text=`${who} ${f.polarity?'like':"don't like"} ${value}.`;
 return text?{text,source:f.source}:null;
}
export function conversationFacts(turns,input=''){const list=turns.map((t,i)=>({id:t.id??i+1,...t}));if(input)list.push({id:(list.at(-1)?.id||0)+1,user:input,alex:''});return ledger(list);}
export function guardReply(candidate,facts,{spec=null,recall=false,strictLearner=false}={}){const g=check(candidate,facts,{recall:recall||!!spec,expectedActor:spec?.actor,expectedPredicate:spec?.predicate,referenceActor:spec?.predicate==='previous owner'?spec.actor:null});
 for(const sentence of String(candidate).split(/(?<=[.!?])\s+|\n+/)){if(!/\b(?:too|either)[.!]?$/i.test(sentence))continue;const claim=extract(sentence.replace(/[, ]+\b(?:too|either)[.!]?$/i,'.'),'alex','candidate')[0];if(claim?.actor==='alex'&&claim.predicate==='like'){const source=facts.find(f=>f.actor==='learner'&&f.predicate==='like'&&f.object===claim.object&&f.polarity!==claim.polarity);if(source)g.conflicts.push({type:'false-agreement',claim,source});}}
 if(strictLearner&&g.route!=='repair')for(const claim of g.claims){if((claim.actor==='learner'||claim.actor.startsWith('learner:')||claim.recipient==='learner')&&!g.matches.some(m=>m.claim===claim))g.conflicts.push({type:'unsupported-learner-claim',claim});}
 if(g.conflicts.length)g.route='repair';return g;}
export function alexRecall(input,turns,level){const s=tidy(input);const match=s.match(/^(?:do you remember )?what (?:did you say|you said) (?:about|regarding) (.+)$/);if(!match)return null;const terms=match[1].split(/[^a-z0-9]+/).filter(w=>w.length>2&&!['the','and','about','your','that','this'].includes(w));if(!terms.length)return null;const hit=turns.slice().reverse().find(t=>!['recall','semantic-recall','expression','correction','vocabulary','help','repeat','slower','simpler'].includes(t.intent)&&terms.every(w=>t.alex.toLowerCase().split(/[^a-z0-9]+/).includes(w)));if(!hit)return {text:'Sorry, I do not remember that.',source:null};const sentence=hit.alex.split(/(?<=[.!?])\s+|\n+/).find(t=>terms.every(w=>t.toLowerCase().split(/[^a-z0-9]+/).includes(w))&&!t.endsWith('?'));if(!sentence||sentence.split(/\s+/).length>(level==='A1'?11:35))return {text:'Sorry, I do not remember that.',source:null};return {text:`I said, "${sentence.replace(/["\n]/g,' ')}"`,source:'A'+hit.id};}

// Only measurable acts; UNKNOWN is explicit, not a negative judgment. Multiple acts may coexist.
export function observeActs(text){const out=[];for(const s of String(text).split(/(?<=[.!?])\s+|\n+/).filter(Boolean)){if(/\?\s*$/.test(s))out.push('Q');else if(/^(?:you can say|try saying|it means)\b/i.test(s))out.push('H');else if(/^(?:nice|great|ok(?:ay)?|i see(?: what you mean)?|right|thanks|all right)[.!]?$/i.test(s.trim()))out.push('A');else if(/^(?:i|my|we|our)\b/i.test(s)&&extract(s,'alex','act').length)out.push('D');else out.push('U');}return out;}
