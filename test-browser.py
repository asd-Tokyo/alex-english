# Test UI/adapter only with fake model, not actual inference.
from pathlib import Path
from playwright.sync_api import sync_playwright
import re,json
p=Path(__file__).parent
html=re.sub(r'<script type="module"[^>]*></script>','',(p/'act-lab.html').read_text())
mods={n:(p/n).read_text() for n in ['act-core.mjs','act-cases.mjs','act-history.mjs','act-lab.mjs']}
mods['act-lab.mjs']=mods['act-lab.mjs'].replace("await import(CDN+'index.js')","window.mockLib")
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage']);page=b.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_content(html)
 page.evaluate('''()=>{Object.defineProperty(window,'isSecureContext',{value:true,configurable:true});window.calls=[];window.mockLib={ModelManager:class{async getModels(){return [{url:'https://huggingface.co/bartowski/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/Qwen2.5-0.5B-Instruct-Q4_K_M.gguf'}]}},Wllama:class{async loadModel(s,c){window.cfg=c}getNumThreads(){return 1}async exit(){}async createChatCompletion(o){window.calls.push(o);let text='A';if(o.messages[0].content.startsWith('You are Alex. Reply naturally'))text='[A] Nice! [D] I like ramen.';if(o.messages[0].content.includes('ONLY the earlier conversation'))text='Lisbon';return {choices:[{message:{content:text},finish_reason:'stop'}],usage:{prompt_tokens:99,completion_tokens:5}};}}};}''')
 page.evaluate('''async mods=>{const urls={};for(const [name,raw] of Object.entries(mods)){const code=raw.replace(/from ['"]\\.\\/([^'"\\s]+)['"]/g,(_,n)=>'from '+JSON.stringify(urls[n]));urls[name]=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));}await import(urls['act-lab.mjs']);}''',mods)
 page.click('#cached');page.wait_for_function("document.querySelector('#status').textContent.startsWith('起動完了')")
 assert page.evaluate('cfg.n_ctx')==4096
 page.click('#quick');page.wait_for_function("document.querySelector('#status').textContent==='分類8ケース 完了'")
 assert page.evaluate('calls.length')==8
 page.click('#memory');page.wait_for_function("document.querySelector('#status').textContent==='記憶比較 完了'")
 assert page.evaluate('calls.length')==24
 counts=page.evaluate('calls.slice(8).map(o=>o.messages.length)');assert counts==[14,42]*8,counts
 page.click('#self');page.wait_for_function("document.querySelector('#status').textContent==='自己分類比較 完了'")
 assert page.evaluate('calls.length')==32
 with page.expect_download() as dl:page.click('#save')
 data=json.loads(Path(dl.value.path()).read_text());assert len(data['records'])==32
 assert all(x.get('promptTokens')==99 for x in data['records'])
 page.click('#unload');page.wait_for_function("document.querySelector('#status').textContent==='解放しました'")
 assert not errors,errors
 print('PASS: Chromium UI / mocked Wllama cache loading, 8 classification calls, 16 memory calls (6 and 20 original pairs), 8 self-label/reclassification calls, token recording, JSON export, unload. No actual LLM inference.')
 b.close()
