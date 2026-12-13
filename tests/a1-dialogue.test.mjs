import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {newState,runTurn,isOpenQuestion} from '../dialogue-engine.js';
import {questionCount,englishWords} from '../conversation.js';

let passed=0,failed=0;
async function test(name,fn){try{await fn();passed++;console.log('PASS',name);}catch(e){failed++;console.error('FAIL',name,e.stack||e);}}
const turn=(state,input,raw='That sounds good.',extra={})=>runTurn(state,{input,topic:'Food',level:'A1',...extra},async()=>raw);

await test('A1 opening asks one WH-question',async()=>{
 const r=await turn(newState(),'hi','');
 assert.equal(r.trace.intent,'opening');assert.ok(isOpenQuestion(r.trace.question));assert.equal(questionCount(r.text),1);
});

await test('A1 ramen conversation keeps one theme for 12 exchanges and asks a related WH-question',async()=>{
 let state=newState(),last='';
 const inputs=['hi','I like miso ramen.','its deep broth. it has great impression','I like its rich taste.','The noodles are soft.','I put eggs on it.','At home.','I like garlic.','Because it is warm.','It reminds me of winter.','I like the smell.','Its color is nice.','My mother makes it.'];
 const questions=[];const replies=[];
 for(const input of inputs){const r=await turn(state,input,'That sounds good.',{last});state=r.state;last=r.text;replies.push(r.text);if(input!=='hi'){assert.equal(r.trace.theme.label,'ramen',input);assert.ok(r.trace.theme.turns>=1);assert.ok(isOpenQuestion(r.trace.question),`${input}: ${r.trace.question}`);assert.equal(questionCount(r.text),1,`${input}: ${r.text}`);assert.ok(englishWords(r.text)<=18);questions.push(r.trace.question);}}
 assert.equal(state.theme.turns,12);assert.ok(new Set(questions).size>=8,questions.join(' | '));
 assert.match(replies[1],/miso ramen/i);assert.match(replies[2],/soup/i);assert.match(replies[5],/ramen|it/i);
 assert.ok(!replies.some(x=>/what do you do for fun|what movies|what games/i.test(x)));
});

await test('A1 uses varied natural fillers without consecutive repetition',async()=>{
 let state=newState(),last='';const fillers=[];
 for(const input of ['hi','I like ramen.','The soup is good.','I like spicy ramen.','At home.','I like garlic.','It is warm.','I like the smell.','I like ramen.','The soup is hot.','I eat ramen in winter.','I make ramen at home.','I like miso ramen.']){
  const r=await turn(state,input,'That sounds good.',{last});state=r.state;last=r.text;
  if(input!=='hi'){const m=r.text.match(/^(Wow!|Oh,[^.!?]*[.!]|Hmm,[^.!?]*[.!]|Ah,[^.!?]*[.!]|Uh,[^.!?]*[.!]|That sounds [^.!?]*[.!])/);assert.ok(m,r.text);fillers.push(m[0]);}
 }
 assert.ok(fillers.some(x=>x==='Wow!'),fillers.join(' / '));
 assert.ok(fillers.some(x=>/^Uh,/.test(x)),fillers.join(' / '));
 assert.ok(new Set(fillers).size>=4,fillers.join(' / '));
 for(let i=1;i<fillers.length;i++)assert.notEqual(fillers[i],fillers[i-1]);
});

await test('A1 short yes reply is repaired with an example and a WH-question, without another model call',async()=>{
 const a=await turn(newState(),'I like ramen.','I like ramen.');
 assert.equal(a.trace.question,'What kind of ramen do you like?');
 const b=await turn(a.state,'Yes.','');
 assert.equal(b.trace.calls,0);assert.match(b.text,/for example/i);assert.ok(isOpenQuestion(b.trace.question));assert.notEqual(b.trace.question,a.trace.question);
});

await test('A1 negative preference asks what the learner likes instead',async()=>{
 const r=await turn(newState(),"I don't like ramen.",'');
 assert.match(r.text,/What food do you like\?/);assert.doesNotMatch(r.text,/I like ramen, too/i);assert.ok(isOpenQuestion(r.trace.question));
});

await test('A1 opening retry does not append two questions',async()=>{
 const a=await turn(newState(),'hi','');const b=await turn(a.state,'lets speak','');
 assert.equal(questionCount(b.text),1);assert.ok(isOpenQuestion(b.trace.question));
});

await test('student UI no longer invites Japanese input or displays Japanese-help button',async()=>{
 const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
 assert.match(html,/<label for="message" class="sr">英語で入力<\/label>/);
 assert.match(html,/<textarea id="message"[^>]*placeholder="I like ramen\."/);
 assert.doesNotMatch(html,/日本語でも質問できます|英語または日本語で入力|id="help"/);
});

console.log(`${passed} passed, ${failed} failed`);if(failed)process.exitCode=1;
