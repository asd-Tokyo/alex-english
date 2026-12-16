// Conservative, compositional reactions. No inference of learner facts from Alex's own words.
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[’‘]/g,"'").trim();
export function normalizeDetail(s){return String(s).replace(/\bspicyy\b/gi,'spicy').replace(/\bcorns\b/gi,'corn').replace(/\bespecilaaly\b/gi,'especially').replace(/\braman\b/gi,'ramen');}
const neg=/\b(?:not|never|hate|dislike|don't|do not|can't|cannot|no)\b/i;
const rules=[
 [/\binstant (?:ramen|noodles?)\b/i,'Instant ramen is easy to make.','Instant noodles are so convenient after a busy day.'],
 [/\b(?:spicy|chili|chilli|hot sauce|pepper|seasoning)\b/i,'Spicy soup has a kick.','A little spice can make the soup much more interesting.'],
 [/\bcorn\b/i,'Corn adds a sweet taste.','Corn adds a nice sweet taste to the soup.'],
 [/\bgarlic\b/i,'Garlic smells so good.','Garlic adds a lot of flavor.'],
 [/\b(?:eggs?)\b/i,'Eggs go well with ramen.','Eggs make a bowl of ramen more filling.'],
 [/\b(?:butter)\b/i,'Butter makes soup rich.','Butter gives the soup a richer taste.'],
 [/\b(?:broth|soup|rich taste|flavou?r)\b/i,'Good soup makes a difference.','A rich soup can make even simple noodles delicious.'],
 [/\b(?:miso)\b/i,'Miso soup has a rich taste.','I enjoy the rich taste of miso soup.'],
 [/\b(?:soft noodles|noodles are soft)\b/i,'Soft noodles feel nice.','The texture of noodles really changes a bowl of ramen.'],
 [/\b(?:at home|make it at home)\b/i,'Home is a nice place to eat.','Eating at home can be much more relaxing.'],
 [/\b(?:winter|cold day)\b/i,'Warm soup is nice in winter.','A warm bowl of soup is great on a cold day.'],
 [/\b(?:sushi|salmon|tuna)\b/i,'I enjoy sushi too.','I enjoy the contrast between the fish and the rice.'],
 [/\b(?:pizza|cheese)\b/i,'Pizza smells so good.','I enjoy the smell of a pizza coming out of the oven.'],
 [/\b(?:science fiction|sci-fi)\b/i,'Space stories are fun.','I enjoy stories that imagine a different world.'],
 [/\b(?:action movies?|action films?)\b/i,'Action movies are exciting.','A good action scene can really pull me into a film.'],
 [/\b(?:j-pop|k-pop|karaoke)\b/i,'Music is fun to sing.','Singing along makes music more enjoyable for me.'],
 [/\b(?:chess|minecraft|video games?)\b/i,'Games can be a fun challenge.','I enjoy the feeling of working out a new strategy.'],
 [/\b(?:old (?:digital )?camera|old cameras?)\b/i,'Old cameras have their own style.','Older cameras can give photos a distinctive look.'],
 [/\b(?:telescope|planets?|stars?)\b/i,'The night sky is amazing.','Looking at the night sky makes me curious about space.'],
 [/\b(?:homework|studying|study)\b/i,'Practice takes time.','Finding a study routine that works can be rewarding.']
];
export function specificFeedback(input,theme,level,previous=''){const s=norm(normalizeDetail(input));if(neg.test(s)||/\b(?:if|unless|might|maybe|would|used to|but|although)\b/.test(s)||/\b(?:my friend|my brother|my sister|he|she|they)\b/.test(s)&&/\b(?:likes?|loves?|hates?|prefers?)\b/.test(s))return null;
 const food=theme?.domain==='food';const list=rules.filter((r,i)=>i<13?food:i===13||i===14?theme?.domain==='movies':i===15?theme?.domain==='music':i===16?theme?.domain==='games':i===17?theme?.domain==='camera':i===18?theme?.domain==='astronomy':theme?.domain==='school');const hit=list.find(([r])=>r.test(s));if(theme?.domain==='games'&&/\bchess\b/.test(s))return {text:level==='A1'?'Chess makes me think ahead.':'I enjoy how chess makes you plan several moves ahead.',anchor:'chess',policy:'detail-reaction'};let result=hit?{text:hit[level==='A1'?1:2],anchor:hit[0].exec(s)?.[0]||'',policy:'detail-reaction'}:null;
 if(result?.text===previous){const alternates=[[/\b(?:spicy|chili|chilli|seasoning|pepper)\b/i,'Spicy food wakes me up.','I like how the heat stays in your mouth.'],[/\bcorn\b/i,'Sweet corn goes well with soup.','I like the sweet contrast of corn in a salty soup.'],[/\b(?:miso|soup|broth|rich taste)\b/i,'Soup makes ramen special.','The soup is what gives each bowl its own character.']];const alt=alternates.find(([r])=>r.test(s));result=alt?{...result,text:alt[level==='A1'?1:2],policy:'detail-reaction-variation'}:null;}
 if(result)return result;
 // Cross-topic reactions to a concrete aspect, not an invented learner fact.
 const dimensions=[[/\b(?:with (?:my )?friends|together)\b/i,'Doing things with friends is fun.','Sharing an experience with friends can make it more memorable.'],[/\b(?:color|colour)\b/i,'Color can make a big difference.','A small difference in color can change how something feels.'],[/\b(?:smell|scent)\b/i,'A good smell can be nice.','A smell can bring back a memory in a surprising way.'],[/\b(?:price|cheap|expensive|cost)\b/i,'Price can make a difference.','I think a good experience does not always need to cost much.'],[/\b(?:every day|everyday|practice|takes time|effort)\b/i,'Practice can help a lot.','Doing something regularly can make it feel much more natural.'],[/\b(?:design|shape)\b/i,'Design makes a difference.','I enjoy how small design choices can change the experience.'],[/\b(?:hard|difficult|challenge)\b/i,'That can take a lot of work.','A challenge can be satisfying, even when it takes time.']];
 const dim=dimensions.find(([r])=>r.test(s));if(dim&&dim[level==='A1'?1:2]!==previous)return {text:dim[level==='A1'?1:2],anchor:dim[0].exec(s)[0],policy:'aspect-reaction'};
 const collecting=s.match(/^i collect ([a-z][a-z -]{1,32})[.!]?$/);if(collecting&&!/\b(?:people|children|names?|addresses|passwords?|information|data)\b/.test(collecting[1]))return {text:level==='A1'?`Finding ${collecting[1]} sounds fun.`:`Finding something new for a collection of ${collecting[1]} sounds exciting.`,anchor:collecting[1],policy:'activity-reaction'};
 return null;}
export function isRepairRequest(input){const s=norm(input).replace(/[.!?。！？]+$/,'');return /^(?:what do you mean(?: by (?:that|this|it))?|what does (?:that|this|it) mean|what is your intention|what are you (?:asking(?: me)?|trying to say)|what did you mean|i (?:don't|do not|cannot|can't) understand (?:you|that|what you (?:said|mean))|what (?:don't|do not) you understand|何が(?:わからない|分からない|解らない)(?:のですか|の|ですか)?|(?:それ|どう)いう意味(?:ですか|なの)?|何を聞いているの(?:ですか)?|何が言いたいの(?:ですか)?)$/i.test(s);}
const bad=s=>/please try again|not sure|missed (?:that|your question)|may have misunderstood|i'll use easy english|うまく英語に/i.test(s||'');
export function clarification(state,input){if(!isRepairRequest(input)||!state.turn)return null;
 const turns=state.memory?.turns||[];const prev=state.handoff;if(prev?.status==='unresolved'&&['answer','repair'].includes(prev.kind))return null;const prior=prev?.kind==='clarification'?prev.target:null;
 const anchor=prior||[...turns].reverse().find(t=>!bad(t.alex)&&!isRepairRequest(t.user)&&t.intent!=='opening')?.alex||state.last||'';
 const q=(anchor.match(/[^.!?\n]*\?/g)||[]).at(-1)?.trim()||'';const all=norm(q+' '+anchor+' '+state.theme?.label+' '+turns.slice(-5).map(t=>t.user).join(' '));let reply='';
 if(/^(?:what (?:don't|do not) you understand|何が(?:わからない|分からない|解らない))/i.test(norm(input))&&/\b(?:ramen|soup|spicy|seasoning)\b/.test(all))reply='I understand you like spicy ramen. I was asking about its taste.';
 else if(/^what is your intention/i.test(norm(input))&&/\b(?:ramen|soup|spicy|seasoning)\b/.test(all))reply='I just want to know how you enjoy ramen.';
 else if(/\b(?:example|what else|another detail|what makes|what do you like about)\b/i.test(q)&&/\b(?:spicy|spicyy|seasoning|chili)\b/.test(all))reply='I mean, what do you add to make ramen spicy?';
 else if(/\b(?:put|add)\b/.test(q)&&/\b(?:ramen|soup)\b/.test(all))reply='I mean, what food do you add to your soup?';
 else if(/\bwhat kind of ramen\b/i.test(q))reply='I mean, miso or another kind of ramen?';
 else if(/\bwhere do you eat ramen\b/i.test(q))reply='I mean, at home or at a ramen shop?';
 else if(/\bwhat (?:movies|music|games|food) do you like\b/i.test(q)){const subject=q.match(/what (movies|music|games|food)/i)[1];reply=`I mean, which ${subject} do you enjoy?`;}
 else if(/\b(?:example|what else|another detail|what do you like about)\b/i.test(q)&&state.theme?.label&&/^[a-z][a-z -]{1,35}$/i.test(state.theme.label))reply=`I mean, what do you enjoy about ${state.theme.label}?`;
 else if(q&&/\b(?:spicy|seasoning)\b/.test(all))reply='I mean, what spice do you use in ramen?';
 else if(!q&&/\b(?:spicy|spice|seasoning|heat|hot soup)\b/.test(norm(anchor))){reply='I mean, a little spice makes the soup taste hot.';}
 else if(!q&&/\b(?:corn|sweet taste)\b/.test(norm(anchor)))reply='I mean, corn makes the soup a little sweet.';
 else if(!q&&/\binstant (?:ramen|noodles?)\b/.test(norm(anchor)))reply='I mean, instant noodles are quick and easy to cook.';
 // Do not pretend that a verbatim repetition is a paraphrase. Unknown remarks go to the model.
 if(reply&&norm(reply)===norm(state.last)){reply=/\b(?:spicy|spice|seasoning|ramen)\b/.test(all)?'Sorry, I mean the taste of ramen. What do you add?':'';}

 return {kind:'clarification',question:prev?.status==='unresolved'?prev.question:String(input),target:anchor,previousQuestion:q,priorStatus:prev?.status||null,reply,policy:'contextual-clarification'};
}
// A complete first sentence can be salvaged only in narrow, directly answerable situations.
// Reject any possible subsequent contradiction/correction; never salvage prompt echoes or learner claims.
export function salvageAnswer(raw,question){const s=String(raw||'').trim();if(/\b(?:but|however|actually|instead|rather|except|although|not|never|don't|no|incorrect|sorry|correction|mean|only|unless)\b/i.test(s)||/\b(?:level [abc][12]|max \d+|learner|output|role labels|fictional)\b/i.test(s))return '';
 const first=s.match(/^[^.!?\n]{3,130}[.!](?=\s|$)/)?.[0]||'';if(!first||!/^(?:yes[,.! ]+)?I\b/i.test(first))return '';
 const q=norm(question);if(/^do you speak japanese\??$/.test(q)&&/^I speak (?:a little )?Japanese\.$/i.test(first))return first;
 if(/^where do you (?:eat|watch|play|listen)\b/.test(q)&&/^I (?:usually |often )?(?:eat|watch|play|listen)\b.*\b(?:at|in|near)\b/i.test(first)&&q.split(/\W+/).filter(x=>x.length>3).some(w=>new RegExp('\\b'+w+'\\b','i').test(first)))return first;
 if(/^why do you like\b/.test(q)&&/^I like\b.*\bbecause\b/i.test(first)&&q.replace(/^why do you like\s+/, '').split(/\W+/).filter(w=>w.length>3).some(w=>new RegExp('\\b'+w+'\\b','i').test(first)))return first;
 return '';
}
