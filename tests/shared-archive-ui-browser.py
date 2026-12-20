"""Actual HTML + shared renderer + Claude controller with delayed synthetic API.
No real account, filesystem, or provider network access."""
from pathlib import Path
import re
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
html=(root/'panel.html').read_text()
scripts=re.findall(r'<script\s+src="([^"]+)"',html)
html=re.sub(r'<script\b[^>]*>.*?</script>|<link\b[^>]*>','',html,flags=re.S)
mock=r'''(()=>{const event=()=>({ls:[],addListener(f){this.ls.push(f)},fire(...args){this.ls.forEach(f=>f(...args));}});const id='aaaaaaaa-1111-4222-8333-000000000001',org='aaaaaaaa-1111-4222-8333-000000000002',cid='aaaaaaaa-1111-4222-8333-000000000003',pid='aaaaaaaa-1111-4222-8333-000000000004',fid='aaaaaaaa-1111-4222-8333-000000000005';const scope={providerId:'claude',observed:true,accountId:id+'_'+org,organizationId:org,userName:'Fixture User',display:'Fixture Organization',currentId:cid,title:'Current fixture'};const tab={id:1,windowId:1,active:true,url:'https://claude.ai/chat/'+cid};const projects=[{id:pid,name:'Fixture Project',instructions:'Project instructions'}],cached={id:cid,title:'Saved conversation',projectId:pid,project:'Fixture Project',updated:'2026-12-05',archived:false},file={id:'file:'+fid,fileId:fid,name:'Saved.jpg',kind:'Chat file',representation:'original',requestable:true,size:5,mime:'image/jpeg',origin:'uploaded',placements:[{chatId:cid,messageId:cid}],archiveStatus:'indexed'};const configuration={account:[['User','Fixture User']],projects,skills:[],complete:false,savedAt:Date.now()};window.mock={scope,projects,cached,file,configuration,pending:{},calls:[]};let prefs={};window.chrome={runtime:{getManifest:()=>({version:'0.2.2.6'}),sendMessage:async m=>{mock.calls.push(m);if((m.type==='CAE_ARCHIVE_JOB'&&m.kind==='manual'&&m.action==='catalog'))return {ok:true,result:{registered:true,inventory:{items:[cached],projects},configuration,projects,items:[file],chats:{[cid]:{title:cached.title,projectId:pid,updated:cached.updated,archived:false,integrity:'verified'}}}};if((m.type==='CAE_ARCHIVE_JOB'&&m.kind==='manual'&&m.action==='inspect'))return {ok:true,result:null};if(m.type==='CAE_ARCHIVE_JOB'&&m.kind==='export'){if(m.action==='submit'){mock.job={id:m.options.requestId,provider:'claude',accountId:m.options.account,destination:'download',status:'running',active:true,phase:'chats',totalChats:m.options.items.length,chatsDone:0,updatedAt:new Date().toISOString()};return {ok:true,result:mock.job};}if(m.action==='inspect')return {ok:true,result:mock.job||null};}if(m.type==='CAE_ARCHIVE_JOB'&&m.kind==='library'&&m.action==='inspect')return {ok:true,result:{enabled:false,baseline_at:null,job:null,events:[]}};return {ok:true,result:{}};}},tabs:{query:async()=>[tab],get:async()=>tab,onActivated:event(),onUpdated:event(),connect:()=>{const p={onMessage:event(),onDisconnect:event(),disconnect(){},postMessage(m){mock.calls.push(m);const reply=v=>p.onMessage.fire({id:m.id,result:v});if(m.type==='CAE_STATUS')queueMicrotask(()=>reply(scope));else if(m.type==='CAE_LIST'||m.type==='CAE_LIBRARY_INVENTORY'||m.type==='CAE_CONTEXT')mock.pending[m.type]=reply;else if((m.type==='CAE_GET_CHAT'||m.type==='CAE_GET_CURRENT_CHAT'))queueMicrotask(()=>reply({id:cid,title:'Current fixture',branchNode:cid,messages:[{id:'q',role:'user',content:'Question'},{id:'a',role:'assistant',content:'Answer'}],warnings:[],resources:[]}));else queueMicrotask(()=>reply({}));}};return p;}},storage:{local:{get:async k=>({[k]:prefs[k]}),set:async x=>Object.assign(prefs,x)},session:{get:async()=>({}),set:async()=>{}},onChanged:event()},sidePanel:{open:async()=>{}}};})();'''
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':390,'height':900},accept_downloads=True)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content(html);page.evaluate("()=>{let i=0;if(!crypto.randomUUID)crypto.randomUUID=()=> '11111111-1111-4111-8111-'+String(++i).padStart(12,'0')}");page.add_style_tag(content=(root/'styles.css').read_text());page.add_script_tag(content=mock)
    for f in scripts:
        if f=='panel.js':continue
        page.add_script_tag(content=(root/f).read_text())
    page.evaluate("""()=>{const original=CAEProviderStorageProfiles.claude,h={name:'Fixture Vault'};CAEProviderStorageProfiles.claude={...original,writer:()=>({restoreWorkspaceDirectory:async()=>h,restoreDirectory:async()=>h,permissionState:async()=>({state:'granted'})})};ChatArchiveVaultDiagnostics.appendFor=async()=>{};CAEProviderShell.start(()=>{throw Error('Unexpected legacy controller')});}""")
    page.wait_for_function("document.querySelector('#scope').textContent.includes('Fixture User')",timeout=5000)
    page.locator('#modeAll').click();page.wait_for_function("document.querySelector('#groupList').textContent.includes('Saved conversation')",timeout=5000)
    assert page.locator('#modeAll').get_attribute('class').find('selected')>=0
    assert page.locator('#allSection .group-config-action').count()==1
    assert page.locator('#allSection #folderSection').count()==1
    page.evaluate("mock.pending.CAE_LIST({items:[{...mock.cached,title:'Live conversation'}],projects:mock.projects,complete:false})")
    page.wait_for_function("document.querySelector('#groupList').textContent.includes('Live conversation')",timeout=5000)
    page.locator('#allSection .group-config-action').click();page.wait_for_function("document.querySelector('#configurationContent').textContent.includes('Project instructions')",timeout=5000)
    assert page.locator('#configurationProjectPicker').is_visible();assert page.locator('#configurationProject').input_value()==page.evaluate('mock.projects[0].id')
    assert not page.evaluate("mock.calls.some(m=>m.type==='CAE_CONTEXT')")
    page.locator('#modeLibrary').click();page.wait_for_function("document.querySelector('#libraryGroups').textContent.includes('Saved.jpg')",timeout=5000)
    assert page.locator('#librarySection #refreshLibrary').count()==1
    page.evaluate('mock.pending.CAE_LIBRARY_INVENTORY({items:[],complete:false})')
    page.wait_for_function("document.querySelector('#librarySummary').textContent.includes('partial inventory')",timeout=5000)
    assert 'Saved.jpg' in page.locator('#libraryGroups').inner_text()
    assert page.locator('#libraryGroups .item-badge[data-status=saved][data-tone=success]').count()==1
    page.locator('#modeCurrent').click();assert page.locator('#currentSection').is_visible();assert not page.locator('#librarySection').is_visible()
    page.evaluate("document.querySelector('#keepPanelOpen').checked=true")
    reads=page.evaluate("mock.calls.filter(m=>m.type==='CAE_GET_CHAT').length")
    page.locator('#exportCurrent').click()
    page.wait_for_function("mock.calls.some(m=>m.type==='CAE_ARCHIVE_JOB'&&m.kind==='export'&&m.action==='submit')",timeout=5000)
    assert page.evaluate("mock.calls.filter(m=>m.type==='CAE_GET_CHAT').length")==reads
    intent=page.evaluate("mock.calls.find(m=>m.type==='CAE_ARCHIVE_JOB'&&m.kind==='export'&&m.action==='submit').options")
    assert intent['provider']=='claude' and intent['destination']=='download' and intent['mode']=='current' and intent['exportSelection']['completeConversation'] is True
    assert not errors,errors
    browser.close();print('PASS: actual Claude side panel, cached Chats and Files before delayed API, shared project Configuration action and picker, preserved local resource, shared layout, common durable export intent and Files status')
