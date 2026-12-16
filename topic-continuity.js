// Learner-led topic continuity. An unmatched utterance is not evidence of a topic change.
// This is a conservative, lexical policy, not a general semantic classifier.
export const MIN_TOPIC_TURNS=10;
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[’‘]/g,"'").trim();
const defs=[
 ['food','Food',/\b(?:ramen|miso|shio|shoyu|tonkotsu|sushi|pizza|food|rice|curry|noodles?|meal|eat|ate|restaurant|coffee|tea|cooking|cook|broth|soup|toppings?|flavou?r|spicy|seasonings?|chili|chilli|pepper|salty|eggs?|corns?|butter|garlic|onions?|pork|chicken|salmon|tuna|fish|cheese|bread|recipe|ingredients?|dumplings?|seven[ -]?eleven|7[ -]?eleven)\b|ラーメン|味噌|食べ物|寿司|料理/i],
 ['movies','Movies',/\b(?:movies?|films?|cinema|anime|actors?|sci-fi|science fiction)\b|映画|アニメ/i],
 ['music','Music',/\b(?:music|songs?|karaoke|bands?|concerts?|sing|sang|k-pop|j-pop)\b|音楽|カラオケ/i],
 ['games','Games',/\b(?:video games?|games?|gaming|minecraft|chess|pokemon)\b|ゲーム/i],
 ['school','School life',/\b(?:school|education|homework|teacher|students?|classroom|study|english|learning|maths?|mathematics|translation)\b|学校|授業|宿題|英語/i],
 ['camera','Free talk',/\b(?:cameras?|photography|photographs?|photos?|lenses|lens|taking pictures?)\b|カメラ|写真/i],
 ['technology','Free talk',/\b(?:ai|technology|computers?|software|robots?|internet|phones?|automation)\b|コンピュータ|スマホ/i],
 ['sports','Free talk',/\b(?:baseball|basketball|football|soccer|tennis|sports?|swimming|volleyball|kendo)\b|野球|サッカー|剣道/i],
 ['books','Free talk',/\b(?:books?|reading|novels?|literature)\b|読書|小説/i],
 ['astronomy','Free talk',/\b(?:astronomy|stars?|planets?|comets?|telescopes?|galaxies)\b|天文|星|惑星/i],
 ['travel','Free talk',/\b(?:travel|travelling|traveling|trips?|tourism|vacation|holiday)\b|旅行/i],
 ['pets','Free talk',/\b(?:pets?|dogs?|cats?|hamsters?)\b|ペット|犬|猫/i],
 ['art','Free talk',/\b(?:drawing|painting|sketching|art)\b|絵画|絵を/i],
 ['outdoors','Free talk',/\b(?:hiking|camping|mountains?|beach|fishing|birds?|gardening)\b|登山|釣り/i],
 ['instruments','Free talk',/\b(?:violins?|guitars?|pianos?|instruments?)\b|バイオリン|ギター/i],
];
const stop=new Set('i me my you your he she his her we our it its they their this that these those a an the and or but because if to of at in on for from with as is are was were be been do does did can could would should will have has had like likes love enjoy prefer hate dislike really very quite more most much many some something anything thing things good great nice interesting fun hard easy new old yesterday today tomorrow last next time want need think feel know say said talk about tell make made get got go went use used buy bought play playing started interested own collect read watch watched learn learning studying'.split(' '));
export const contentTerms=s=>[...new Set((norm(s).match(/[a-z]+(?:'[a-z]+)?/g)||[]).filter(w=>w.length>2&&!stop.has(w)))];
const overlaps=(a,b)=>contentTerms(a).some(w=>contentTerms(b).includes(w));
const domains=s=>defs.filter(d=>d[2].test(s)).map(d=>d[0]);
const domainFor=id=>defs.find(d=>d[0]===id);
const selectedDomain=topic=>defs.find(d=>d[1]===topic&&topic!=='Free talk')?.[0]||'';
const focus=s=>/\b(?:ramen|miso|shio|shoyu|tonkotsu)\b|ラーメン|味噌/i.test(s)?'ramen':/\bsushi\b|寿司/i.test(s)?'sushi':/\bpizza\b/i.test(s)?'pizza':'';
const explicit=/^(?:(?:anyway|by the way)[,!.\s]+)?(?:let['’]s|let us|can we|could we|shall we|i (?:want|would like) to|please)\s+(?:talk about|discuss|switch to|change (?:the )?topic to)\s+(.+)|^(?:(?:let['’]s|let us|can we|could we|please)\s+)?(?:new topic|changing (?:the )?subject|change (?:the )?(?:topic|subject)|switch topics?)[\s:,.!?]*(.*)$|^(?:話題を変えて|別の話(?:をしよう)?|話題を変えよう)[\s、。:：]*(.*)$|^(.+?)(?:について話(?:そう|したい|して)|の話を(?:しよう|したい|して))[。！？!?\s]*$/i;
const transition=/^(?:anyway|by the way)[,!.\s]+|^ところで[、\s]*/i;
const self=/^(?:(?:actually|also|anyway|by the way)[,\s]+)?(?:i\s+(?:like|love|enjoy|prefer|hate|dislike|don't like|do not like|collect|read|watch|play|bought|started|visited|went to|am interested in|am learning|study|own|have|use|want to)|my\s+(?:hobby|favorite|favourite)\b)\s+(.+)/i;
const referential=/^(?:yes|no|yeah|nope|sure|ok(?:ay)?|right|exactly|maybe|it(?:['’]s|s)?|that(?:['’]s)?|this|these|those|they|because|at|in|with|for|the|its|i (?:like|love|prefer|enjoy) (?:it|that|this|them|the|its)|i (?:agree|disagree|think|feel)|はい|いいえ|うん|そう|それ|その|ところでそれ)(?:[.!?,\s]|$)/i;
const unknownDetail=/\b(?:taste|broth|soup|seasonings?|spicy|flavou?r|smell|texture|atmosphere|price|cost|experience|process|result|convenience|limitations?|creativity|quality|settings?|automatic|memory|memories|reason|style|colour|color|size|sound|feeling|design|speed|effort|challenge|choice|character|story|toppings?|ingredients?)\b/i;
const analogy={food:['food'],camera:['school','technology'],school:['art','instruments','technology'],technology:['school'],movies:['books'],music:['movies','instruments'],games:['sports']};
export const newTheme=()=>({domain:'',topic:'Free talk',label:'',origin:'',turns:0,reason:'unassigned',provisional:true});
function make(id,text,reason,provisional=false){const d=domainFor(id);const f=id==='food'?focus(text):'';const label=f|| (d?id:contentTerms(text).slice(0,4).join(' '));return {domain:id||'',topic:d?.[1]||'Free talk',label,origin:String(text||'').slice(0,160),turns:0,reason,provisional};}
export function selectedTheme(topic){const id=selectedDomain(topic);return {...make(id,topic,'selected',true),topic,label:id||'',origin:id?topic:''};}
export function isTopicRequest(input){return explicit.test(norm(input));}
export function decideTheme(previous,input,{intent='chat',last='',recent=[],advanced=null}={}){
 const old=previous||newTheme(),text=norm(input),em=explicit.exec(text);const target=em?(em[1]||em[2]||em[3]||em[4]||'').trim().replace(/^[.!?,\s]+|[.!?,\s]+$/g,''):text.replace(transition,'');
 const ds=domains(target);const same=ds.includes(old.domain);const f=focus(target);const direct=!!em;const signal=transition.test(text);const linked=overlaps(target,old.origin+' '+old.label+' '+recent.slice(-Math.max(1,Math.min(3,old.turns))).map(t=>t.user).join(' '));
 const change=(id,why)=>({theme:make(id,direct?target:String(input).trim(),why),changed:true,reason:why});const keep=why=>({theme:{...old,reason:why},changed:false,reason:why});
 if(!['chat','answer','correction','expression','opening'].includes(intent))return keep('side');
 if(intent==='opening'&&!direct)return keep('opening');
 if(direct&&(!target||/^(?:something else|another topic|a different (?:topic|subject)|別の話|他の話題)$/i.test(target)))return {theme:{...newTheme(),reason:'learner-request'},changed:true,reason:'learner-request'};
 if(direct)return change(ds[0]||'','learner-explicit');
 // A learner's actual first subject takes precedence over the menu's provisional suggestion.
 if(old.provisional){if(ds.length)return change(ds[0],'learner-first');if(self.test(target)||signal)return change('','learner-first');return keep('continuation');}
 // A reference to an example Alex just introduced is still part of the existing discussion.
 const related=ds.length&&ds.every(d=>d===old.domain||(analogy[old.domain]||[]).includes(d)&&(domainFor(d)?.[2].test(last)||advanced?.level==='C1'&&advanced.phase===3));
 if(signal&&ds.length&&!same&&!related)return change(ds[0],'learner-transition');
 if(same&&old.domain==='food'&&f&&old.label!==f&&(self.test(target)||/^(?:miso|shio|sushi|pizza|ramen)[.!?\s]*$/i.test(target))){if(!['ramen','sushi','pizza'].includes(old.label)||!linked)return change('food','learner-focus');}
 const namedNew=ds.length&&!same&&!related&&self.test(target)&&!linked&&!/\b(?:it|its|here|there|that|this|with|about it)\b/i.test(target);
 if((referential.test(target)&&!namedNew)||related||same||ds.length>1&&linked||/^(?:i (?:like|love|enjoy) (?:playing|doing|making|going|working|watching|reading|eating|spending|listening) (?:with|it|them|that|together|to it|to them)\b)/i.test(target))return keep('continuation');
 // In a narrow, concrete question slot, unknown ingredient names are plausible answers.
 if(!ds.length&&!signal&&old.domain==='food'&&/\b(?:what (?:else )?do you (?:put|add)|which (?:topping|ingredient|seasoning))\b[^?]*\?/i.test(last)&&!/[?]/.test(target)&&contentTerms(target).length<=5)return keep('answer-to-food-detail');
 // A named, unrelated topic is a learner-led change, not a failure to match the current topic.
 if(ds.length&&(self.test(target)||signal||intent==='answer'||target.split(/\s+/).length<=3)&&!linked)return change(ds[0],'learner-subject');
 if(!ds.length&&(self.test(target)||signal)&&!/\b(?:it|its|them|those|that one|this one)\b/i.test(target)&&!linked&&!overlaps(target,last)&&!unknownDetail.test(target)&&contentTerms(target).length)return change('','learner-subject');
 return keep('continuation');
}
export function topicIssues(raw,theme,input,{advanced=false,idea=''}={}){
 if(!theme?.label)return [];
 const text=norm(raw);if(/\b(?:let['’]s (?:change|switch) (?:the )?(?:topic|subject)|let['’]s try a new topic|what (?:else|other things) do you like|what do you do for fun|what do you want to talk about|(?:talk|discuss) (?:about )?something else|another topic|different subject)\b/i.test(text))return ['topic-shift'];
 const source=domains(input),base=theme.domain,planned=advanced?domains(idea):[];
 const allowed=new Set([base,...source,...planned]);
 const clauses=text.split(/(?<=[.!?])\s+|[;\n]+|\b(?:and|but)\s+(?=(?:i|we|you|my|our)\b)/).filter(Boolean);
 for(const clause of clauses){const found=domains(clause);
  if(found.length&&found.some(d=>!allowed.has(d))&&!found.some(d=>d===base||source.includes(d)||planned.includes(d)))return ['topic-unrelated'];
  if(!advanced&&base==='food'&&['ramen','sushi','pizza'].includes(theme.label)){const other=focus(clause);if(other&&other!==theme.label&&focus(input)!==other&&!new RegExp('\\b'+theme.label+'\\b','i').test(clause))return ['topic-focus'];}
 }
 // The learner may mention an analogy; the planned upper-level move is not a topic switch.
 const found=domains(text);
 if(!base&&!found.length&&contentTerms(text).length&&contentTerms(theme.origin).length&&!overlaps(text,input+' '+theme.origin+' '+idea)&&!advanced)return ['topic-anchor'];
 return [];
}
