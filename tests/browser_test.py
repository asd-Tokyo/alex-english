from playwright.sync_api import sync_playwright
from pathlib import Path
import re,os,shutil
from datetime import datetime, timezone
p=Path(__file__).resolve().parents[1]; f=p/'tests'/'fixtures'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN') or shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage'],headless=True)
 page=b.new_page(viewport={'width':390,'height':844},timezone_id='Asia/Tokyo'); errors=[]; page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
 html=re.sub(r'<script type="module"[^>]*></script>','',(p/'index.html').read_text());page.set_content(html.replace('<link rel="stylesheet" href="style.css?v=0.3.9">','<style>'+ (p/'style.css').read_text()+'</style>'))
 assert page.locator('#message').get_attribute('placeholder')=='I like ramen.'
 assert page.locator('label[for=message]').text_content()=='英語で入力'
 assert page.locator('#help').count()==0
 print('PASS student UI does not advertise Japanese input or Japanese-help button')
 page.evaluate('''()=>{window.ttsCalls=[];window.ttsCancelled=0;window.SpeechSynthesisUtterance=class{constructor(text){this.text=text}};Object.defineProperty(window,'speechSynthesis',{value:{getVoices:()=>[{voiceURI:'en',localService:true,lang:'en-US',name:'English test'},{voiceURI:'ja',localService:true,lang:'ja-JP',name:'Japanese test'}],addEventListener(){},cancel(){window.ttsCancelled++},speak(u){window.ttsCalls.push(u)}}});}''')
 mods={n:(p/n).read_text() for n in ['performance.js','conversation.js','semantic-guard.js','context-window.js','advanced-dialogue.js','conversation-memory.js','topic-continuity.js','dialogue-engine.js','rag-core.js','source-reader.js','sources.js','diagnostics.js','app.js']}
 mods['app.js']+='''\nwindow.installFake=key=>{ready=true;current=key;activeConfig={profile:resolveProfile('low'),threads:1,requestedThreads:'auto',backend:'cpu'};engine={exit:async()=>{},createChatCompletion:async opts=>{window.calls.push(opts);return {choices:[{message:{content:window.nextAnswer}}],usage:{completion_tokens:8}}}};controls();};window.calls=[];window.nextAnswer='Nice! I love ramen.';window.runSend=send;window.getState=()=>({history,transcriptEntries,busy,tts,dialogueState});window.resetTest=resetChat;window.testSpeak=speak;window.testLoad=load;window.getConfig=()=>activeConfig;window.getModels=()=>models;window.getCurrent=()=>current;window.testLookup=lookup;window.mockLoader=()=>{Object.defineProperty(window,'isSecureContext',{value:true,configurable:true});window.loaderEvents=[];window.mockSaved=[];manager={getModels:async()=>window.mockSaved,downloadModel:async(url)=>{window.loaderEvents.push(['download',url]);const entry={url,remove:async()=>{window.mockSaved=window.mockSaved.filter(x=>x.url!==url)}};window.mockSaved.push(entry);return entry}};lib={Wllama:class{async loadModel(source,opts){window.loaderEvents.push(['load',Array.isArray(source)?source[0].name:source.url]);window.loadedOptions=opts}getNumThreads(){return window.loadedOptions.n_threads}async exit(){window.loaderEvents.push(['exit'])}async createChatCompletion(opts){window.calls.push(opts);await new Promise(r=>setTimeout(r,15));return {choices:[{message:{content:window.nextAnswer}}],usage:{completion_tokens:8}}}}};};'''
 page.evaluate('''async mods=>{const urls={};for(const [name,raw] of Object.entries(mods)){const code=raw.replace(/from ['"]\\.\\/([^?'"\\s]+)(?:\\?[^'"]*)?['"]/g,(_,n)=>'from '+JSON.stringify(urls[n]));urls[name]=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));}await import(urls['app.js']);}''',mods)
 page.evaluate("installFake('lite');document.querySelector('#chatMode').value='text';document.querySelector('#chatMode').onchange()")
 def send(text,answer,mode='normal'):
  page.evaluate('''async ([text,answer,mode])=>{window.nextAnswer=answer;await runSend(text,mode)}''',[text,answer,mode]);return page.locator('#chat .assistant .content').last.text_content()
 for key in ['lite','mini','llama','standard']:
  page.evaluate('key=>{resetTest();installFake(key)}',key)
  ans=send('昨日、友達とカラオケに行った。','いいね！\nI went to karaoke with my friend yesterday.' if key!='mini' else '<think>hidden</think>いいね！\nI went to karaoke with my friend yesterday.')
  assert ans.endswith('I went to karaoke with my friend yesterday.'),ans
  opts=page.evaluate('calls.at(-1)');assert 'ONE accurate simple English expression' in opts['messages'][0]['content'];assert 'hidden' not in ans
  assert opts['messages'][0]['role']=='system' and 'chat_template_kwargs' not in opts
 print('PASS four model message adapter routes (mock LLM; actual GGUF templates not tested)')
 page.evaluate("resetTest();installFake('lite');document.querySelector('#topic').value='Food';window.calls=[]")
 assert send('hi','Hello! How can I assist you today?')=="Hi! I'm Alex. I love ramen. What food do you like?"
 assert page.evaluate('calls.length')==0
 assert 'What kind of ramen do you like?' in send('ramen','That sounds delightful!')
 assert 'vocabulary' in page.locator('#dialogueTrace').text_content()
 assert 'すてき' in send('delightful?','not used')
 assert 'restaurant' not in send('I like seven eleven ramen','Seven Eleven is a popular Japanese restaurant.')
 assert send('you speek very difficurt','not used')=="Sorry! I'll use easy English."
 ans=send('I like sushi.','I like sushi.');assert len(ans.split())<=12
 assert '英語上限: 12' in page.locator('#dialogueTrace').text_content()
 assert page.evaluate('calls.length')==3
 assert send('Could you speak more slowly?','not used')=="OK. I'll speak more slowly."
 assert float(page.locator('#rate').input_value())==.8
 assert page.evaluate('calls.length')==3
 print('PASS actual send: selected topic, 0-call routes, failure rejection, persistent A1 cap, slower TTS')
 page.evaluate("document.querySelector('#rate').value='0.9';document.querySelector('#rate').oninput();resetTest();document.querySelector('#level').value='A2'")
 send('I like ramen.','Nice! I love ramen. Do you like miso ramen?');send('Yes.','Great! I like miso ramen. Do you eat it at home?')
 ans=send('Yes.','Nice! I eat ramen at home.');assert 'No follow-up question' in page.evaluate('calls.at(-1).messages.at(-1).content');assert '?' not in ans and len(ans.split())>4
 print('PASS A2 question streak and dynamic prompt')
 page.evaluate("resetTest();document.querySelector('#topic').value='Food';document.querySelector('#level').value='A1'")
 rows=[('hellp','Oh, I see. What food do you like?'),('ramne','Oh, I see. Do you like ramen?'),('yes, spicy','Oh, I see. Do you like miso ramen?'),('yes','Oh, I see. Do you eat it at home?'),('yes','Sorry, I am not sure.'),('Yes, i ike rame',"That's great! I'm glad you enjoy it. Do you have a favorite type of ramen?"),('I like miso type',"That's interesting! Do you have any other favorite types of ramen?")]
 results=[]
 for i,(inp,raw) in enumerate(rows):
  if i==5:page.select_option('#level','B1')
  answer=send(inp,raw);results.append(answer);assert ' / open / ' in page.locator('#dialogueTrace').text_content();assert '?' in answer and 'Sorry, I am not sure' not in answer
 assert "I'm Alex" in results[0] and 'spicy' in results[2].lower() and 'soup' in results[-1]
 assert 'B1: reception + new angle' in page.locator('#dialogueTrace').text_content()
 print('PASS new seven-turn fault injection and live A1 to B1 switch with open question frames')
 # Actual browser adapter: independent B2/C1 control with mocked generated content.
 page.evaluate("resetTest();document.querySelector('#topic').value='Free talk';document.querySelector('#level').value='B2'")
 for j,text in enumerate(['I like cheap ramen.','The atmosphere matters more to me.','Coffee shops give me time to relax.','I value a memorable experience.','Price also matters to some people.']):
  answer=send(text,'Nice!');opts=page.evaluate('calls.at(-1)');assert opts['max_tokens']==128
  assert len(answer.split())<=45 and answer.count('?')<=1
  if j==4:assert 'I like cheap ramen' in ' '.join(m['content'] for m in opts['messages']);assert '"retained":4' in page.locator('#dialogueTrace').text_content()
 page.evaluate("resetTest();document.querySelector('#level').value='C1'")
 for j,text in enumerate(['I still use an old digital camera.','New cameras are not always better.','Limitations make creative choices interesting.','Learning English takes effort.','The process matters as much as the result.']):
  answer=send(text,'Nice!');assert f'"phase":{j+1}' in page.locator('#dialogueTrace').text_content();assert len(answer.split())<=60
 assert 'camera' in answer and 'process' in answer and '?' not in answer
 print('PASS actual B2 four-turn context and C1 five-stage callback; low profile 128 cap (mock LLM)')
 # Test model accepted by the upper-level adapter, not only deterministic fallback.
 page.evaluate("resetTest();document.querySelector('#level').value='C1'")
 ans=send('I still use an old digital camera.','Using a camera with fewer options can make taking a photo feel more deliberate.');assert 'deliberate' in ans and '一文の出所: model' in page.locator('#dialogueTrace').text_content()
 print('PASS upper-level accepted contribution via real app adapter (mock candidate)')

 page.evaluate("resetTest();document.querySelector('#level').value='A1'")
 page.locator('#sourceFiles').set_input_files([str(f/n) for n in ['island.txt','mountain.md','food.csv','library.docx']]);page.wait_for_function("document.querySelector('#sourceCount').textContent.startsWith('4/')")
 page.evaluate("document.querySelector('#ragMode').value='grounded';document.querySelector('#ragMode').onchange()")
 ans=send('When does the library open?','It opens at eight.');assert ans=='It opens at eight.';opts=page.evaluate('calls.at(-1)');assert 'Use reference facts only' in opts['messages'][0]['content'];assert '<reference>' in opts['messages'][-1]['content'];assert 'Alex facts:' not in opts['messages'][0]['content']
 ans=send('直前の英語をやさしい日本語で説明して。','図書館は8時に開きます。\nIt opens at eight.','help');assert ans.endswith('It opens at eight.');assert 'Previous reply' in page.evaluate('calls.at(-1).messages.at(-1).content')
 assert 'Sorry!' in send('Your English is difficult.','not used')
 ans=send('quantum chromodynamics','not used');assert ans.endswith("Let's check the material.");print('PASS actual file import, RAG prompt, follow-up help, no-hit fallback, meta-request bypass')
 # Regression: an uploaded file is not an exact-keyword requirement for a greeting.
 page.evaluate("resetTest();document.querySelector('#level').value='A1';document.querySelector('#ragMode').value='grounded';document.querySelector('#ragMode').onchange();document.querySelector('#sourceScope').value=[...document.querySelector('#sourceScope').options].find(o=>o.text==='island.txt').value;document.querySelector('#sourceScope').onchange()")
 count=page.evaluate('calls.length');ans=send('hi','Hi! What language do people speak?');assert ans=='Hi! What language do people speak?',ans
 assert page.evaluate('calls.length')==count+1;assert 'RAG: opening' in page.locator('#dialogueTrace').text_content();assert 'The Maldives' in page.evaluate('calls.at(-1).messages.at(-1).content');assert 'library opens' not in page.evaluate('calls.at(-1).messages.at(-1).content')
 assert page.locator('#chat .assistant .answer-sources').last.text_content().find('island.txt')>=0
 ans=send('What language do the locals speak?','They speak Dhivehi.');assert ans=='They speak Dhivehi.';assert 'RAG: match' in page.locator('#dialogueTrace').text_content()
 ans=send('Why?','The text does not say why.');assert ans=='The text does not say why.';assert 'RAG: followup' in page.locator('#dialogueTrace').text_content();assert 'Dhivehi' in page.evaluate('calls.at(-1).messages.at(-1).content')
 ans=send('What is the text about?','It is about coral islands.');assert ans=='It is about coral islands.';assert 'RAG: overview' in page.locator('#dialogueTrace').text_content()
 count=page.evaluate('calls.length');ans=send('Why is Saturn so large?','not used');assert '検索できませんでした' in ans;assert page.evaluate('calls.length')==count;assert 'RAG: no-match' in page.locator('#dialogueTrace').text_content()
 print('PASS grounded greeting, actual selected excerpt, inflected query, follow-up, overview and unrelated no-match (mock LLM)')
 page.evaluate("resetTest();document.querySelector('#ragMode').value='lesson';document.querySelector('#ragMode').onchange()")
 ans=send('Hello','Hi! What language do people speak?');assert ans=='Hi! What language do people speak?'
 ans=send('It sounds peaceful.','Nice! What do visitors enjoy?');assert ans=='Nice! What do visitors enjoy?';assert 'RAG: lesson-continuation' in page.locator('#dialogueTrace').text_content();assert 'Maldives' in page.evaluate('calls.at(-1).messages.at(-1).content')
 page.evaluate("window.nextAnswer='Hi! What do visitors enjoy?';document.querySelector('#start').click()")
 page.wait_for_function("!document.querySelector('#start').disabled && document.querySelector('#dialogueTrace').textContent.includes('RAG: opening')")
 assert page.locator('#chat .assistant .content').last.text_content()=='Hi! What do visitors enjoy?'
 print('PASS lesson greeting, answer with no matching word, and actual start button (mock LLM)')
 # Reproduce the reported user commands and model candidate on a fresh reading source.
 page.evaluate("resetTest();document.querySelector('#ragMode').value='grounded';document.querySelector('#ragMode').onchange()")
 page.locator('#sourceFiles').set_input_files({'name':'reading-regression.txt','mimeType':'text/plain','buffer':b'The Maldives is a series of islands. Many visitors enjoy swimming. The local people speak Dhivehi. Some people work at resorts. Fishers catch fish in the ocean. Students go to school on local islands.'})
 page.wait_for_function("document.querySelector('#sourceCount').textContent.startsWith('5/')")
 page.evaluate("document.querySelector('#sourceScope').value=[...document.querySelector('#sourceScope').options].find(o=>o.text==='reading-regression.txt').value;document.querySelector('#sourceScope').onchange()")
 for rag in ['grounded','lesson']:
  page.evaluate("rag=>{resetTest();document.querySelector('#ragMode').value=rag;document.querySelector('#ragMode').onchange()}",rag)
  count=page.evaluate('calls.length');ans=send('give me some questions','not used');assert '1. What is the Maldives?' in ans and '3. What do the local people speak?' in ans,ans
  assert page.evaluate('calls.length')==count
  ans=send('It is a series of islands.','not used');assert ans=='Good!\nWhat do many visitors enjoy?',ans;assert page.evaluate('calls.length')==count
  ans=send('give me the summary','not used');assert 'extractive summary' in ans and 'Maldives' in ans,ans;assert page.evaluate('calls.length')==count
  assert 'RAG: summary' in page.locator('#dialogueTrace').text_content()
  assert '資料会話の確定ターン数' in page.locator('#dialogueTrace').text_content()
  page.evaluate('resetTest()')
  ans=send('hi','Hi! What is the Maldives?');assert ans=='Hi! What is the Maldives?',ans
  count=page.evaluate('calls.length');ans=send('It is a series of islands.','not used');assert ans=='Good! What do many visitors enjoy?',ans
  assert page.evaluate('calls.length')==count
  page.evaluate('resetTest()')
  ans=send('hi','Hi! What can you tell me about the Maldives?');assert ans=='Hi! What can you tell me about the Maldives?',ans
  count=page.evaluate('calls.length');ans=send('It is a series of islands.','The Maldives is a small country located in the Indian Ocean, consisting of islands, with a population of around 550,000 people.');assert ans.startswith('Thanks!') and ans.endswith('?'),ans
  assert page.evaluate('calls.length')==count+1;assert 'Previous reply' in page.evaluate('calls.at(-1).messages.at(-1).content')
  assert '550,000' not in ans
 print('PASS exact reported commands, three-question quiz, feedback, extractive summary, previous question and one-call grounded fallback in both RAG modes')
 # Source scope changes cannot inherit pending quiz questions.
 page.evaluate("document.querySelector('#ragMode').value='grounded';document.querySelector('#ragMode').onchange()")
 send('give me some questions','not used');page.evaluate("document.querySelector('#sourceScope').value=[...document.querySelector('#sourceScope').options].find(o=>o.text==='library.docx').value;document.querySelector('#sourceScope').onchange()")
 ans=send('When does the library open?','It opens at eight.');assert ans=='It opens at eight.',ans
 print('PASS pending reading quiz cleared on source scope change')

 page.evaluate("resetTest();document.querySelector('#ragMode').value='grounded';document.querySelector('#ragMode').onchange();document.querySelector('#sourceScope').value='all';document.querySelector('#sourceScope').onchange()")
 page.evaluate("document.querySelector('#chatMode').value='voice';document.querySelector('#chatMode').onchange();testSpeak('いいね！\\nI like ramen.');")
 assert page.evaluate('ttsCalls.at(-1).lang')=='ja-JP';assert page.evaluate('ttsCalls.at(-1).rate')==.9
 page.evaluate('ttsCalls.at(-1).onend()');assert page.evaluate('ttsCalls.at(-1).lang')=='en-US'
 page.evaluate('document.querySelector("#stop").click()');assert not page.evaluate('getState().tts');page.evaluate('ttsCalls.at(-1).onend()');assert not page.evaluate('getState().tts');print('PASS sequential bilingual TTS, default rate, stop invalidates callback (mock speech synthesis)')
 page.evaluate("document.querySelector('#chatMode').value='text';document.querySelector('#chatMode').onchange();window.nextAnswer='Nice! I like books.';window.before=JSON.stringify(getState().transcriptEntries);document.querySelector('#diagConversation').click()")
 page.wait_for_function("!document.querySelector('#diagConversation').disabled && document.querySelector('#diagReport').value.includes('8 意味確認（任意入力）')")
 report=page.locator('#diagReport').input_value();assert report.count('[REVIEW]')==16,report;assert page.evaluate('before===JSON.stringify(getState().transcriptEntries)');print('PASS 16 paired comparison calls, raw and guarded results, transcript unchanged (mock LLM)')
 page.evaluate("document.querySelector('#diagLocal').click()")
 page.wait_for_function("document.querySelector('#diagReport').value.includes('RAG・検索')");assert page.locator('#diagReport').input_value().count('[PASS]')==4;print('PASS previous local self-tests')
 page.evaluate("window.before=JSON.stringify(getState().transcriptEntries);window.nextAnswer='I like ramen.';document.querySelector('#diagDynamic').click()")
 page.wait_for_function("!document.querySelector('#diagDynamic').disabled && document.querySelector('#diagReport').value.includes('動的フレーム')")
 report=page.locator('#diagReport').input_value();assert report.count('動的フレーム /')==42,report;assert page.evaluate('before===JSON.stringify(getState().transcriptEntries)');print('PASS dynamic frame diagnostic 42 inputs through same adapter, no transcript change (mock LLM)')
 # Verify lineup, consent, URL-based caching, local-file validation, and switching lifecycle.
 assert page.locator('input[name=model]').evaluate_all('(els)=>els.map(e=>e.value)')==['lite','mini','llama','standard']
 assert page.locator('input[name=model]:checked').input_value()=='lite'
 page.evaluate("mockLoader();document.querySelector('#ragMode').value='free';document.querySelector('#ragMode').onchange()")
 models=page.evaluate('getModels()')
 expected={'lite':('Qwen2.5-0.5B-Instruct',400),'mini':('SmolLM2-135M-Instruct',105),'llama':('Llama-3.2-1B-Instruct',808),'standard':('Qwen2.5-1.5B-Instruct',986)}
 for key,(stem,size) in expected.items():
  assert models[key]['size']==size and models[key]['url']==f'https://huggingface.co/bartowski/{stem}-GGUF/resolve/main/{stem}-Q4_K_M.gguf'
 assert page.locator('#llamaConsent').is_hidden()
 page.locator('input[value=llama]').check();assert page.locator('#llamaConsent').is_visible() and page.locator('#cached').is_disabled() and page.locator('#download').is_disabled() and page.locator('#local').is_disabled()
 page.evaluate("testLoad('download')");assert '同意が必要' in page.locator('#status').text_content() and page.evaluate('loaderEvents.length')==0
 page.locator('#acceptLlama').check();assert page.locator('#download').is_enabled()
 page.locator('input[value=mini]').check();assert page.locator('#llamaConsent').is_hidden()
 page.locator('#file').set_input_files({'name':'wrong.gguf','mimeType':'application/octet-stream','buffer':b'test'})
 page.evaluate("testLoad('local')");assert 'SmolLM2-135M-Instruct-Q4_K_M.gguf' in page.locator('#status').text_content()
 for key in expected:
  page.locator(f'input[value={key}]').check()
  page.locator('#file').set_input_files({'name':models[key]['name'],'mimeType':'application/octet-stream','buffer':b'test'})
  page.evaluate("testLoad('local')");assert page.evaluate('getCurrent()')==key
  assert page.evaluate('loaderEvents.at(-1)')==['load',models[key]['name']]
  assert page.evaluate('loaderEvents.at(-2)')==['exit'] or key=='lite'
  assert page.locator('#chat .bubble').count()==0
 page.locator('input[value=mini]').check();page.evaluate("testLoad('download')")
 assert page.evaluate('loaderEvents.filter(e=>e[0]==="download")')==[['download',models['mini']['url']]]
 assert '保存済み' in page.locator('#miniCache').text_content() and '未保存' in page.locator('#liteCache').text_content()
 page.evaluate("testLoad('cached')");assert page.evaluate('getCurrent()')=='mini' and page.evaluate('loaderEvents.filter(e=>e[0]==="download").length')==1
 print('PASS lineup URLs, Llama consent, local filename check, all four loads, exit-before-load, selected download and cache reuse (mock wllama)')
 # Exercise actual application loader with mocked model engine and tiny file of expected name.
 page.evaluate("mockLoader();document.querySelector('#ragMode').value='free';document.querySelector('#ragMode').onchange();document.querySelector('input[value=lite]').checked=true")
 page.locator('#file').set_input_files({'name':'Qwen2.5-0.5B-Instruct-Q4_K_M.gguf','mimeType':'application/octet-stream','buffer':b'test'})
 for profile,ctx,batch,normal,support in [('low',1024,32,88,112),('standard',4096,64,128,192),('high',4096,128,128,192)]:
  page.evaluate('''async profile=>{document.querySelector('#profile').value=profile;document.querySelector('#profile').onchange();await testLoad('local')}''',profile)
  o=page.evaluate('loadedOptions');assert (o['n_ctx'],o['n_batch'],o['n_threads'],o['n_gpu_layers'])==(ctx,batch,1,0),o
  assert page.evaluate('getConfig().profile.context')==ctx
  send('I like ramen.','I like ramen.');assert page.evaluate('calls.at(-1).max_tokens')==24
  send('昨日映画を見た。','I watched a movie yesterday.');assert page.evaluate('calls.at(-1).max_tokens')==min(support,92)
  page.select_option('#level','B2');send('I like ramen.','Nice!');assert page.evaluate('calls.at(-1).max_tokens')==(128 if profile=='low' else 160)
  page.select_option('#level','C1');send('I like cameras.','Nice!');assert page.evaluate('calls.at(-1).max_tokens')==(128 if profile=='low' else 192)
  page.select_option('#level','A1')
 print('PASS three profiles reach loadModel and generation caps (mock wllama)')
 page.evaluate("document.querySelector('#profile').value='low';document.querySelector('#profile').onchange()")
 assert '次回起動時' in page.locator('#activeProfile').text_content();page.evaluate("document.querySelector('#level').value='B1'");send('I like ramen.','I like ramen.');assert page.evaluate('calls.at(-1).max_tokens')==80
 print('PASS pending profile cannot alter active model settings')
 page.evaluate("window.before=JSON.stringify(getState().transcriptEntries);document.querySelector('#bench').click()")
 page.wait_for_function("document.querySelector('#benchResult').textContent.includes('設定は自動変更しません')")
 assert page.evaluate('before===JSON.stringify(getState().transcriptEntries)');assert 'tokens/s' in page.locator('#benchResult').text_content()
 print('PASS two actual benchmark calls to mock engine, no transcript change')
 page.evaluate("document.querySelector('#bench').click();document.querySelector('#stop').click()")
 page.wait_for_function("document.querySelector('#benchResult').textContent.includes('中止しました')")
 print('PASS benchmark cancellation')
 page.locator('#performancePanel').evaluate('(el)=>el.open=true')
 for width in [390,768,1366]:
  page.set_viewport_size({'width':width,'height':844})
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
  assert page.locator('#send').evaluate('(el)=>getComputedStyle(el).fontSize')=='14px'
  assert page.locator('.model strong').first.evaluate('(el)=>getComputedStyle(el).fontSize')=='11px'
  assert page.locator('#env').evaluate('(el)=>getComputedStyle(el).fontSize')=='7px'
  assert page.locator('#message').evaluate('(el)=>getComputedStyle(el).fontSize')=='17px'
 print('PASS compact CSS at 390/768/1366px, no horizontal overflow')
 # Timestamp tests use a fixed browser clock in Tokyo, while performance.now remains real.
 page.evaluate("resetTest();installFake('lite');document.querySelector('#level').value='A1';document.querySelector('#topic').value='Food'")
 page.clock.set_fixed_time(datetime(2026,12,13,10,20,30,tzinfo=timezone.utc))
 send('hi','not used')
 page.clock.set_fixed_time(datetime(2026,12,13,10,20,42,tzinfo=timezone.utc))
 send('I like ramen.','I like ramen.')
 stamps=page.locator('#chat .chat-timestamp');assert stamps.count()==4
 assert stamps.all_text_contents()==['19:20:30','19:20:30','19:20:42','19:20:42']
 assert page.locator('#chat .user .chat-timestamp').count()==2 and page.locator('#chat .assistant .chat-timestamp').count()==2
 assert stamps.first.get_attribute('datetime')=='2026-12-13T10:20:30.000Z'
 assert stamps.first.get_attribute('title')=='2026-12-13 19:20:30'
 assert stamps.first.get_attribute('aria-label')==stamps.first.get_attribute('title')
 for width in [390,768,1366]:
  page.set_viewport_size({'width':width,'height':844})
  assert stamps.first.evaluate('(el)=>getComputedStyle(el).fontSize')=='6px'
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 assert page.evaluate("getState().history.every(x=>!('timestamp' in x)&&!x.content.includes('19:20:'))")
 assert '19:20:' not in str(page.evaluate('calls.at(-1).messages'))
 print('PASS both roles: local timestamps, ISO metadata, 6px at 3 widths, no LLM history pollution')
 page.evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{window.copied=t}}})")
 page.locator('#copyChat').click();page.wait_for_function("window.copied?.includes('19:20:42')")
 copied=page.evaluate('copied');assert 'UTC' not in copied;assert '[2026-12-13 19:20:30] You: hi' in copied and '[2026-12-13 19:20:42] Alex:' in copied
 page.evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('blocked')}}})")
 page.locator('#copyChat').click();page.wait_for_function("!document.querySelector('#copyFallback').hidden")
 assert page.locator('#copyText').input_value()==copied
 page.evaluate("document.querySelector('#chatMode').value='voice';document.querySelector('#chatMode').onchange()")
 page.locator('#chat .assistant button').last.click();assert stamps.count()==4 and stamps.last.text_content()=='19:20:42';assert '19:20:' not in page.evaluate('ttsCalls.at(-1).text')
 page.locator('#stop').click();page.evaluate('resetTest()');assert stamps.count()==0 and page.locator('#copyChat').is_disabled()
 print('PASS timestamped copy success/fallback, replay unchanged, timestamp reset (mock clipboard/TTS)')
 page.evaluate("resetTest();document.querySelector('#chatMode').value='text';document.querySelector('#chatMode').onchange();document.querySelector('#topic').value='Food';document.querySelector('#level').value='A1';installFake('lite');window.calls=[]")
 for u in ['hi','misoramen','ramen','Eggs','At home','Rice']:
  send(u,'Sorry, I am not sure.')
 mem=page.evaluate('getState().dialogueState.memory');assert len(mem['turns'])>=6 and mem['facts']['ramen-type']['value']=='miso ramen',mem
 n=page.evaluate('calls.length');page.evaluate("document.querySelector('#level').value='B1'")
 ans=send('What did I say about ramen?','not used');assert 'miso ramen' in ans and page.evaluate('calls.length')==n,ans
 page.evaluate("document.querySelector('#level').value='C1'");assert 'miso ramen' in send('What did I say about ramen?','not used')
 assert page.evaluate('getState().dialogueState.memory.turns.length')>=6
 assert '/最大40往復' in page.locator('#dialogueTrace').text_content()
 page.evaluate('resetTest()');assert page.evaluate('getState().dialogueState.memory.turns.length')==0
 print('PASS extended shared memory, normalized misoramen, B1/C1 recall with zero calls, reset (mock LLM)')
 # 30-turn real app adapter diagnostic, mocked inference. Verify automatic save and state isolation.
 page.evaluate("installFake('lite');activeBefore=JSON.stringify(getState().dialogueState);before=JSON.stringify(getState().transcriptEntries);window.nextAnswer='Books are interesting.'")
 page.evaluate("Object.defineProperty(window,'localStorage',{configurable:true,value:{getItem:()=>null,setItem:(k,v)=>{window.checkpoint=JSON.parse(v)}}})")
 with page.expect_download(timeout=30000) as download:
  page.evaluate("document.querySelector('#diagLongAuto').click()")
 d=download.value
 import json
 data=json.loads(Path(d.path()).read_text());assert data['status']=='complete' and len(data['records'])==30 and not data['errors'],data.get('errors')
 assert data['records'][24]['reply']=='Your first concert was in Osaka.'
 assert data['records'][25]['reply']=='You went to Lisbon last spring.'
 assert data['records'][26]['reply']=="You don't like coffee."
 assert data['records'][27]['reply']=='Your violin belonged to a retired teacher.'
 assert all(data['records'][i]['trace']['calls']==0 for i in [24,25,26,27])
 assert page.evaluate("JSON.stringify(getState().dialogueState)===activeBefore && JSON.stringify(getState().transcriptEntries)===before")
 assert page.evaluate('checkpoint.records.length')==30
 assert page.evaluate('calls.some(c=>c.cache_prompt===true)')
 print('PASS one-click 30-turn diagnostic, checkpoint and automatic JSON, 4 correct recall/0 calls, ordinary conversation unchanged (mock LLM)')
 # New diagnostic: 5 independent level runs, 10 same-theme exchanges each, user switch, automatic save.
 with page.expect_download(timeout=30000) as download:
  page.evaluate("document.querySelector('#diagThemeAuto').click()")
 data=json.loads(Path(download.value.path()).read_text());assert data['status']=='complete' and data['kind']=='theme' and len(data['records'])==60 and not data['errors'],data.get('errors')
 assert all(r['themeStateMatch'] for r in data['records']),[(r['level'],r['input'],r['trace']['theme']) for r in data['records'] if not r['themeStateMatch']]
 assert all('What do you do for fun?' not in r['reply'] for r in data['records'] if r['expectedTheme']=='ramen')
 assert page.evaluate("JSON.stringify(getState().dialogueState)===activeBefore && JSON.stringify(getState().transcriptEntries)===before")
 assert page.evaluate('checkpoint.records.length')==60
 print('PASS one-click theme diagnostic 60 inputs across 5 levels, automatic save, topic-state checks, ordinary conversation unchanged (mock LLM)')
 assert not errors,errors;print('PASS no page errors');b.close()
