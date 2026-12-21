"""Synthetic appointment rundowns only; no imported PDF contents or real Google data."""
import copy,json,re,subprocess,urllib.parse,xml.etree.ElementTree as ET
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_helpers import check_mobile_view,prepare_test_page,unlock_test_drive,ignore_event_log_projection
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    context=browser.new_context(viewport={'width':1440,'height':1100},service_workers='block');page=context.new_page();prepare_test_page(page)
    page.add_init_script("""(()=>{const append=Element.prototype.append;Element.prototype.append=function(...nodes){const result=append.apply(this,nodes);for(const node of nodes)if(node instanceof HTMLIFrameElement&&node.id==='bhr-print-frame')node.contentWindow.print=()=>{window.rundownPrintCalls=(window.rundownPrintCalls||0)+1};return result;};})()""")
    errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
    files={};contents={};serial=[0];directory=[{'version':1,'people':[{'id':'synthetic-person','name':'Brother Synthetic','preferredName':'Brother Synthetic','firstName':'John','lastName':'Example','birthDate':{'month':'1','day':'2','year':'1940'},'info':'','notes':[],'updatedAt':'2026-01-01T00:00:00Z'}]}];lost=[False];fail=[False];rundown_requests=[]
    def drive(route):
        request=route.request;url=urllib.parse.urlparse(request.url);params=urllib.parse.parse_qs(url.query);method=request.method
        if '/userinfo' in url.path:route.fulfill(json={'sub':'synthetic-rundown-author','name':'Synthetic Rundown Staff'});return
        if url.path.endswith('/root'):route.fulfill(json={'id':'root','name':'Infirmary-BHR','mimeType':'application/vnd.google-apps.folder','appProperties':{'bhrWorkspace':'1'},'capabilities':{'canAddChildren':True}});return
        if url.path.endswith('/files') and method=='GET':
            q=params.get('q',[''])[0]
            if 'bhrRundown' in q:
                found=[file for file in files.values() if not file.get('trashed')];match=re.search(r"key='rundownId' and value='([^']+)'",q)
                if match:found=[file for file in found if file['appProperties']['rundownId']==match[1]]
                route.fulfill(json={'files':found});return
            route.fulfill(json={'files':[{'id':'directory'}] if 'people_directory.json' in q else []});return
        if url.path.endswith('/directory'):
            if method=='GET':route.fulfill(json=directory[0])
            else:directory[0]=request.post_data_json;route.fulfill(json={'id':'directory'})
            return
        if 'uploadType' in params and 'bhrRundown' in (request.post_data or ''):
            rundown_requests.append(request.post_data)
            if fail[0]:route.fulfill(status=503,json={'error':{'message':'Synthetic rundown failure'}});return
            boundary=request.headers['content-type'].split('boundary=')[1];parts=request.post_data.split('--'+boundary);meta=json.loads(parts[1].split('\r\n\r\n')[1]);value=json.loads(parts[2].split('\r\n\r\n')[1])
            id=url.path.split('/')[-1]
            if method=='POST':serial[0]+=1;id='rundown-'+str(serial[0])
            previous=files.get(id,{})
            files[id]={**previous,**meta,'id':id,'parents':['root'],'modifiedTime':f'2026-11-09T12:00:{len(rundown_requests):02d}Z'};contents[id]=value
            if lost[0]:lost[0]=False;route.fulfill(status=503,json={'error':{'message':'Synthetic lost save reply'}});return
            route.fulfill(json=files[id]);return
        id=url.path.split('/')[-1]
        if id in files and method=='PATCH' and request.post_data_json.get('trashed'):
            if fail[0]:route.fulfill(status=503,json={'error':{'message':'Synthetic trash failure'}});return
            files[id]['trashed']=True;route.fulfill(json=files[id]);return
        if id in files:route.fulfill(json=contents[id] if params.get('alt')==['media'] else files[id]);return
        route.fulfill(status=404,json={'error':{'message':'Unknown synthetic route'}})
    page.route('https://www.googleapis.com/**',drive);ignore_event_log_projection(page)
    page.add_init_script("if(!localStorage.getItem('infirmary.directory.v1'))localStorage.setItem('infirmary.directory.v1',"+json.dumps(json.dumps(directory[0]))+");")
    page.goto('http://127.0.0.1:8000');unlock_test_drive(page,open_records=False)
    initial_scroll=page.evaluate('scrollY')
    page.locator('#rundown-icon').dblclick()
    def assert_window_fits():
        assert page.locator('#rundown-dialog').evaluate("el=>{const r=el.getBoundingClientRect(),m=document.querySelector('.menubar').getBoundingClientRect();return getComputedStyle(el).position==='fixed'&&r.top>=m.bottom&&r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight;}")
        assert page.locator('#rundown-dialog .button-row').last.evaluate('el=>el.getBoundingClientRect().bottom<=innerHeight')
    assert_window_fits();assert page.evaluate('scrollY')==initial_scroll
    page.locator('#rundown-dialog .window-control').click();page.locator('#window-dock [data-window=rundown-dialog]').click();assert_window_fits()
    page.locator('#rundown-dialog .dialog-title').focus();page.keyboard.press('ArrowDown');assert_window_fits()
    page.locator('#rundown-new').click();page.locator('#rundown-date').fill('11/10/2026')
    page.locator('#rundown-person').fill('Brother Synthetic');page.locator('#rundown-person').press('Enter')
    assert page.locator('#rundown-add-person').inner_text()=='+'
    assert page.locator('#rundown-person-names option').count()==1
    page.locator('#rundown-person').fill('Synthetic visiting guest');page.locator('#rundown-add-person').click()
    assert page.locator('.rundown-section').last.get_attribute('data-kind')=='custom'
    assert page.locator('.rundown-section').last.locator('input').input_value()=='Synthetic visiting guest'
    body=page.locator('.rundown-text').first;body.fill('Synthetic ongoing issue')
    body.evaluate("el=>{el.focus();const range=document.createRange();range.selectNodeContents(el);const selection=getSelection();selection.removeAllRanges();selection.addRange(range);}")
    page.locator('#rundown-format [data-command=bold]').click();page.locator('#rundown-format [data-command=highlight]').click()
    highlight=page.locator('#rundown-format [data-command=highlight]')
    assert highlight.get_attribute('aria-pressed')=='true'
    highlight.click();assert highlight.get_attribute('aria-pressed')=='false'
    assert body.locator('[style*="background-color"]').count()==0 and body.locator('b').count()==1
    highlight.click();assert highlight.get_attribute('aria-pressed')=='true'
    # A caret on a new highlighted line can turn highlighting off for subsequent typing.
    custom=page.locator('.rundown-text').last;custom.fill('Synthetic highlighted line')
    custom.evaluate("el=>{el.focus();const r=document.createRange();r.selectNodeContents(el);getSelection().removeAllRanges();getSelection().addRange(r);}")
    highlight.click();assert highlight.get_attribute('aria-pressed')=='true'
    custom.evaluate("()=>getSelection().collapseToEnd()")
    custom.press('Enter');highlight.click();assert highlight.get_attribute('aria-pressed')=='false'
    page.keyboard.type('Synthetic plain next line');custom.press('Enter');page.keyboard.type('Synthetic still plain')
    states=custom.evaluate("""el=>{const w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT),out=[];let n;while(n=w.nextNode()){let yellow=false;for(let p=n.parentElement;p&&p!==el;p=p.parentElement)if(getComputedStyle(p).backgroundColor==='rgb(255, 255, 179)')yellow=true;out.push([n.textContent,yellow]);}return out;}""")
    assert any('Synthetic highlighted line' in text and yellow for text,yellow in states)
    assert all(not yellow for text,yellow in states if 'Synthetic plain' in text or 'Synthetic still plain' in text)

    # Toggling off at the end of highlighted text also affects the next characters.
    page.locator('#rundown-person').fill('Synthetic caret test');page.locator('#rundown-add-person').click()
    caret_body=page.locator('.rundown-text').last;caret_body.fill('Synthetic caret text')
    caret_body.evaluate("el=>{el.focus();const r=document.createRange();r.selectNodeContents(el);getSelection().removeAllRanges();getSelection().addRange(r);}")
    highlight.click();caret_body.evaluate("()=>getSelection().collapseToEnd()")
    highlight.click();assert highlight.get_attribute('aria-pressed')=='false'
    page.keyboard.type(' plain suffix')
    assert caret_body.evaluate("el=>{const w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode())if(n.textContent.includes('plain suffix')){for(let p=n.parentElement;p&&p!==el;p=p.parentElement)if(getComputedStyle(p).backgroundColor==='rgb(255, 255, 179)')return false;return true;}return false;}")
    page.locator('.rundown-section').last.get_by_role('button',name='Remove section',exact=True).click()
    page.locator('#rundown-add-general').click();page.locator('.rundown-text').last.fill('Synthetic general concern')
    def section_ids():return page.locator('.rundown-section').evaluate_all('els=>els.map(el=>el.dataset.id)')
    check_mobile_view(page,'#rundown-dialog','.rundown-workspace>section')
    page.set_viewport_size({'width':390,'height':844})
    initial_order=section_ids()
    page.locator('.rundown-section').first.get_by_role('button',name='Move section up',exact=True).click()
    page.locator('.rundown-section').last.get_by_role('button',name='Move section down',exact=True).click()
    assert section_ids()==initial_order
    page.locator('.rundown-section').first.get_by_role('button',name='Move section down',exact=True).click()
    assert section_ids()==[initial_order[1],initial_order[0],initial_order[2]]
    page.locator('.rundown-section').nth(1).get_by_role('button',name='Move section up',exact=True).click()
    assert section_ids()==initial_order
    page.locator('.rundown-section').nth(1).get_by_role('button',name='Move section down',exact=True).click()
    expected_order=[initial_order[0],initial_order[2],initial_order[1]]
    assert section_ids()==expected_order
    page.set_viewport_size({'width':1440,'height':1100})
    expected_headings=page.locator('.rundown-section-heading input').evaluate_all('els=>els.map(el=>el.value)')
    lost[0]=True;page.locator('#rundown-save').click();page.wait_for_function("document.querySelector('#rundown-status').textContent.includes('kept')")
    assert len(files)==1 and page.locator('#rundown-editor').is_visible()
    page.locator('#rundown-save').click();page.wait_for_function("!document.querySelector('#rundown-reader').hidden && !document.querySelector('#rundown-new').disabled")
    assert len(files)==1;original_id=next(iter(files));original=copy.deepcopy(contents[original_id])
    assert [section['id'] for section in original['sections']]==expected_order
    assert page.locator('#rundown-reader h3').all_text_contents()==expected_headings
    assert 'Tuesday, 10 November 2026' in page.locator('#rundown-reader').inner_text()
    assert 'Brother Synthetic (01/02/1940)' in page.locator('#rundown-reader').inner_text()
    assert 'Synthetic visiting guest' in page.locator('#rundown-reader').inner_text()
    saved_custom=next(section for section in next(iter(contents.values()))['sections'] if section['kind']=='custom')
    assert saved_custom['heading']=='Synthetic visiting guest' and 'personId' not in saved_custom
    assert page.locator('#rundown-reader [style]').count()==2 and page.locator('#rundown-reader b').count()==1
    assert 'Synthetic ongoing issue' not in page.evaluate("localStorage.getItem('infirmary.directory.v1')")
    # Long archives and long reader content scroll independently on desktop and mobile.
    page.evaluate("""()=>{const list=document.querySelector('#rundown-archive');for(let i=0;i<50;i++){const button=list.querySelector('button').cloneNode(true);button.dataset.scrollFixture='true';list.append(button);}const filler=document.createElement('p');filler.dataset.scrollFixture='true';filler.style.height='1600px';filler.textContent='Synthetic scrolling content';document.querySelector('#rundown-reader').append(filler);}""")
    for viewport in [{'width':1440,'height':1100},{'width':390,'height':844}]:
        page.set_viewport_size(viewport)
        assert_window_fits()
        page.evaluate("document.querySelector('#rundown-archive').scrollTop=0;document.querySelector('.rundown-workspace>section').scrollTop=0")
        if viewport['width']==390:
            assert page.locator('#rundown-archive').is_hidden()
            page.locator('#rundown-switch-pane').click()
            assert page.locator('#rundown-reader').is_hidden()
        page.locator('#rundown-archive').hover();page.mouse.wheel(0,400)
        page.wait_for_function("document.querySelector('#rundown-archive').scrollTop>0")
        assert page.locator('.rundown-workspace>section').evaluate('el=>el.scrollTop')==0
        archive_scroll=page.locator('#rundown-archive').evaluate('el=>el.scrollTop')
        if viewport['width']==390:
            page.locator('#rundown-switch-pane').click()
        page.locator('#rundown-reader').hover();page.mouse.wheel(0,400)
        page.wait_for_function("document.querySelector('.rundown-workspace>section').scrollTop>0")
        if viewport['width']==390:page.locator('#rundown-switch-pane').click()
        assert page.locator('#rundown-archive').evaluate('el=>el.scrollTop')==archive_scroll
        if viewport['width']==390:page.locator('#rundown-switch-pane').click()
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    page.evaluate("document.querySelectorAll('[data-scroll-fixture]').forEach(el=>el.remove());document.querySelector('#rundown-archive').scrollTop=0;document.querySelector('.rundown-workspace>section').scrollTop=0")
    page.set_viewport_size({'width':1440,'height':1100})
    page.locator('#rundown-print').click();page.wait_for_function("window.rundownPrintCalls===1")
    frame=page.frame_locator('#bhr-print-frame');assert 'Tuesday, 10 November 2026' in frame.locator('body').inner_text()
    assert frame.locator('.sections section h2').all_text_contents()==expected_headings
    assert frame.locator('header img').evaluate('e=>parseFloat(getComputedStyle(e).width)')==36
    assert frame.locator('.clinical-print-text [style]').count()==2
    preview=browser.new_page();preview.set_content(page.locator('#bhr-print-frame').evaluate('f=>f.contentDocument.documentElement.outerHTML'));preview.pdf(path='/tmp/bhr-rundown.pdf',format='Letter');preview.close()
    assert 'Pages:           1' in subprocess.check_output(['pdfinfo','/tmp/bhr-rundown.pdf'],text=True)
    page.evaluate("document.querySelector('#bhr-print-frame').contentWindow.dispatchEvent(new Event('afterprint'))")
    page.locator('#rundown-dialog').screenshot(path='/tmp/bhr-rundown.png')
    page.locator('#rundown-copy').click();assert page.locator('.rundown-text').count()==3
    page.locator('#rundown-date').fill('11/11/2026');page.locator('.rundown-text').first.fill('Synthetic new snapshot');page.locator('#rundown-save').click();page.wait_for_function("!document.querySelector('#rundown-reader').hidden && !document.querySelector('#rundown-new').disabled")
    assert len(files)==2 and contents[original_id]==original
    # Unsaved archive switches offer cancel/save/discard, keeping drafts intact.
    page.locator('#rundown-edit').click();page.locator('.rundown-text').first.fill('Synthetic unsaved draft')
    page.locator('#rundown-archive button').last.click();page.locator('#rundown-switch-dialog [data-close]').click();assert page.locator('.rundown-text').first.inner_text()=='Synthetic unsaved draft'
    page.locator('#rundown-archive button').last.click();page.locator('#rundown-switch-discard').click();page.wait_for_function("!document.querySelector('#rundown-reader').hidden")
    assert 'Synthetic ongoing issue' in page.locator('#rundown-reader').inner_text()
    assert page.locator('#rundown-reader h3').all_text_contents()==expected_headings
    # Stale saved document writes fail and preserve the working text.
    page.locator('#rundown-edit').click();page.locator('.rundown-text').first.fill('Synthetic conflict draft');files[original_id]['modifiedTime']='2099-01-01T00:00:00Z'
    page.locator('#rundown-save').click();page.wait_for_function("document.querySelector('#rundown-status').textContent.includes('changed in Drive')")
    assert page.locator('.rundown-text').first.inner_text()=='Synthetic conflict draft' and contents[original_id]==original
    assert page.locator('#rundown-recover-copy').is_visible()
    # Sanitizer keeps controlled highlights but drops executable markup and arbitrary styles.
    safe=page.evaluate("async()=>{const {cleanNoteHtml}=await import('./documents-model.js?v=0.31.1');return cleanNoteHtml('<script>bad()</script><span style=background-color:yellow onclick=bad()>Safe</span><img src=x onerror=bad()>',{highlight:true})}")
    assert 'onclick' not in safe and 'script' not in safe and 'img' not in safe and 'background-color' in safe
    # Deleting a saved rundown confirms first and preserves cancelled/failed entries.
    assert page.locator('#rundown-delete').is_hidden()
    page.locator('#rundown-archive button').last.click();page.locator('#rundown-switch-discard').click()
    page.wait_for_function("!document.querySelector('#rundown-reader').hidden && !document.querySelector('#rundown-new').disabled")
    assert page.locator('#rundown-delete svg').count()==1
    assert page.locator('#rundown-print').evaluate("el=>el.nextElementSibling.id")== 'rundown-delete'
    page.locator('#rundown-delete').click();page.locator('#rundown-delete-dialog [data-close]').click()
    assert not files[original_id].get('trashed')
    files[original_id]['modifiedTime']='2100-01-01T00:00:00Z'
    page.locator('#rundown-delete').click();page.locator('#rundown-delete-confirm').click()
    page.wait_for_function("document.querySelector('#rundown-delete-error').textContent.includes('changed in Drive')")
    assert not files[original_id].get('trashed')
    page.locator('#rundown-delete-dialog [data-close]').click();page.locator('#rundown-archive button').last.click()
    page.wait_for_function("!document.querySelector('#rundown-new').disabled")
    page.locator('#rundown-delete').click();fail[0]=True;page.locator('#rundown-delete-confirm').click()
    page.wait_for_function("document.querySelector('#rundown-delete-error').textContent.length>0")
    assert not files[original_id].get('trashed') and page.locator('#rundown-reader').is_visible()
    fail[0]=False;page.locator('#rundown-delete-confirm').click()
    page.wait_for_function("!document.querySelector('#rundown-delete-dialog').open && !document.querySelector('#rundown-new').disabled")
    assert files[original_id]['trashed'] and page.locator('#rundown-archive button').count()==1
    assert page.locator('#rundown-reader').text_content()=='' and page.locator('#rundown-delete').is_hidden()
    page.locator('#rundown-archive button').drag_to(page.locator('#desktop-trash'))
    page.locator('#rundown-delete-dialog').wait_for(state='visible');page.locator('#rundown-delete-dialog [data-close]').click()
    assert page.locator('#rundown-archive button').count()==1
    page.locator('#rundown-archive button').drag_to(page.locator('#desktop-trash'))
    page.locator('#rundown-delete-confirm').click()
    page.wait_for_function("!document.querySelector('#rundown-delete-dialog').open && !document.querySelector('#rundown-new').disabled")
    assert page.locator('#rundown-archive button').count()==0 and all(file.get('trashed') for file in files.values())
    assert contents[original_id]==original
    page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    page.locator('#rundown-dialog .window-control').click();page.locator('#logout-power').click();page.locator('#confirm-logout').click();page.wait_for_function("document.body.classList.contains('drive-locked')")
    assert page.locator('#rundown-reader').text_content()=='' and page.locator('#rundown-sections').text_content()=='' and page.locator('#rundown-archive').text_content()==''
    assert not errors,errors;browser.close()
print('PASS: private rundown editor/archive, exact dates, formatting/highlighting, compact Letter print, copy isolation, lost-save retry, stale edits, draft guards, mobile and logout cleanup')
