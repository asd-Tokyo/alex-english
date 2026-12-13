from playwright.sync_api import sync_playwright
from pathlib import Path
import re,os,shutil
p=Path(__file__).resolve().parents[1]; f=p/'tests'/'fixtures'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN') or shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage'],headless=True)
 page=b.new_page(viewport={'width':390,'height':844}); errors=[]; page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
 html=re.sub(r'<script type="module"[^>]*></script>','',(p/'index.html').read_text());page.set_content(html.replace('<link rel="stylesheet" href="style.css?v=0.2.9">','<style>'+ (p/'style.css').read_text()+'</style>'))
 page.evaluate('''()=>{window.ttsCalls=[];window.ttsCancelled=0;window.SpeechSynthesisUtterance=class{constructor(text){this.text=text}};Object.defineProperty(window,'speechSynthesis',{value:{getVoices:()=>[{voiceURI:'en',localService:true,lang:'en-US',name:'English test'},{voiceURI:'ja',localService:true,lang:'ja-JP',name:'Japanese test'}],addEventListener(){},cancel(){window.ttsCancelled++},speak(u){window.ttsCalls.push(u)}}});}''')
 mods={n:(p/n).read_text() for n in ['performance.js','conversation.js','rag-core.js','source-reader.js','sources.js','diagnostics.js','app.js']}
 mods['app.js']+='''\nwindow.installFake=key=>{ready=true;current=key;activeConfig={profile:resolveProfile('low'),threads:1,requestedThreads:'auto',backend:'cpu'};engine={exit:async()=>{},createChatCompletion:async opts=>{window.calls.push(opts);return {choices:[{message:{content:window.nextAnswer}}],usage:{completion_tokens:8}}}};controls();};window.calls=[];window.nextAnswer='Nice! I love ramen.';window.runSend=send;window.getState=()=>({history,transcriptEntries,busy,tts});window.resetTest=resetChat;window.testSpeak=speak;window.testLoad=load;window.getConfig=()=>activeConfig;window.mockLoader=()=>{Object.defineProperty(window,'isSecureContext',{value:true,configurable:true});manager={getModels:async()=>[]};lib={Wllama:class{async loadModel(source,opts){window.loadedOptions=opts}getNumThreads(){return window.loadedOptions.n_threads}async exit(){}async createChatCompletion(opts){window.calls.push(opts);await new Promise(r=>setTimeout(r,15));return {choices:[{message:{content:window.nextAnswer}}],usage:{completion_tokens:8}}}}};};'''
 page.evaluate('''async mods=>{const urls={};for(const [name,raw] of Object.entries(mods)){const code=raw.replace(/from ['"]\\.\\/([^?'"\\s]+)(?:\\?[^'"]*)?['"]/g,(_,n)=>'from '+JSON.stringify(urls[n]));urls[name]=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));}await import(urls['app.js']);}''',mods)
 page.evaluate("installFake('lite');document.querySelector('#chatMode').value='text';document.querySelector('#chatMode').onchange()")
 def send(text,answer,mode='normal'):
  page.evaluate('''async ([text,answer,mode])=>{window.nextAnswer=answer;await runSend(text,mode)}''',[text,answer,mode]);return page.locator('#chat .assistant .content').last.text_content()
 for key in ['lite','litePlus','standardCompact','standard']:
  page.evaluate('''key=>{resetTest();installFake(key)}''',key)
  ans=send('昨日、友達とカラオケに行った。','いいね。昨日のことだね。' if key!='litePlus' else '<think>hidden</think>いいね。昨日のことだね。')
  assert ans.endswith("Let's practice in English.")
  opts=page.evaluate('calls.at(-1)');assert '(1) Acknowledge' in opts['messages'][0]['content'];assert 'hidden' not in ans
  if key=='litePlus':assert opts['chat_template_kwargs']['enable_thinking']==False
  if key=='standardCompact':assert opts['messages'][0]['role']=='user'
 print('PASS four model template routes, JP-to-EN postprocess (mock LLM)')
 page.evaluate("resetTest();installFake('lite')")
 assert send('Hi','Do you like ramen?')=='Do you like ramen?';send('Yes','Do you like miso ramen?');assert send('Yes','Nice! What did you eat? I love ramen.')=='Nice! I love ramen.'
 assert 'No conversational questions' in page.evaluate('calls.at(-1).messages[0].content');print('PASS question streak in live send')
 page.locator('#sourceFiles').set_input_files([str(f/n) for n in ['island.txt','mountain.md','food.csv','library.docx']]);page.wait_for_function("document.querySelector('#sourceCount').textContent.startsWith('4/')")
 page.evaluate("document.querySelector('#ragMode').value='grounded';document.querySelector('#ragMode').onchange()")
 ans=send('library','The library has books. Do you like swimming?');assert ans=='The library has books.';opts=page.evaluate('calls.at(-1)');assert 'only reference facts' in opts['messages'][0]['content'];assert '<reference>' in opts['messages'][-1]['content']
 ans=send('直前の英語をやさしい日本語で説明して。','図書館には本があります。\nThe library has books.','help');assert ans.endswith('The library has books.');assert 'Previous reply' in page.evaluate('calls.at(-1).messages.at(-1).content')
 ans=send('quantum chromodynamics','not used');assert ans.endswith("Let's check the material.");print('PASS actual file import, RAG prompt, follow-up help, no-hit fallback')
 page.evaluate("document.querySelector('#chatMode').value='voice';document.querySelector('#chatMode').onchange();testSpeak('いいね！\\nI like ramen.');")
 assert page.evaluate('ttsCalls.at(-1).lang')=='ja-JP';assert page.evaluate('ttsCalls.at(-1).rate')==.9
 page.evaluate('ttsCalls.at(-1).onend()');assert page.evaluate('ttsCalls.at(-1).lang')=='en-US'
 page.evaluate('document.querySelector("#stop").click()');assert not page.evaluate('getState().tts');page.evaluate('ttsCalls.at(-1).onend()');assert not page.evaluate('getState().tts');print('PASS sequential bilingual TTS, default rate, stop invalidates callback (mock speech synthesis)')
 page.evaluate("document.querySelector('#chatMode').value='text';document.querySelector('#chatMode').onchange();window.nextAnswer='Nice! I like books.';window.before=JSON.stringify(getState().transcriptEntries);document.querySelector('#diagConversation').click()")
 page.wait_for_function("!document.querySelector('#diagConversation').disabled && document.querySelector('#diagReport').value.includes('8 日本語支援ボタン')")
 report=page.locator('#diagReport').input_value();assert report.count('[REVIEW]')==16,report;assert page.evaluate('before===JSON.stringify(getState().transcriptEntries)');print('PASS 16 paired comparison calls, raw and guarded results, transcript unchanged (mock LLM)')
 page.evaluate("document.querySelector('#diagLocal').click()")
 page.wait_for_function("document.querySelector('#diagReport').value.includes('RAG・検索')");assert page.locator('#diagReport').input_value().count('[PASS]')==4;print('PASS previous local self-tests')
 # Exercise actual application loader with mocked model engine and tiny file of expected name.
 page.evaluate("mockLoader();document.querySelector('#ragMode').value='free';document.querySelector('#ragMode').onchange();document.querySelector('input[value=lite]').checked=true")
 page.locator('#file').set_input_files({'name':'Qwen2.5-0.5B-Instruct-Q4_K_M.gguf','mimeType':'application/octet-stream','buffer':b'test'})
 for profile,ctx,batch,normal,support in [('low',1024,32,88,112),('standard',2048,64,128,192),('high',4096,128,128,192)]:
  page.evaluate('''async profile=>{document.querySelector('#profile').value=profile;document.querySelector('#profile').onchange();await testLoad('local')}''',profile)
  o=page.evaluate('loadedOptions');assert (o['n_ctx'],o['n_batch'],o['n_threads'],o['n_gpu_layers'])==(ctx,batch,1,0),o
  assert page.evaluate('getConfig().profile.context')==ctx
  send('Hi','Hello!');assert page.evaluate('calls.at(-1).max_tokens')==normal
  send('昨日映画を見た。','I watched a movie yesterday.');assert page.evaluate('calls.at(-1).max_tokens')==support
 print('PASS three profiles reach loadModel and generation caps (mock wllama)')
 page.evaluate("document.querySelector('#profile').value='low';document.querySelector('#profile').onchange()")
 assert '次回起動時' in page.locator('#activeProfile').text_content();send('Hi','Hello!');assert page.evaluate('calls.at(-1).max_tokens')==128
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
 assert not errors,errors;print('PASS no page errors');b.close()
