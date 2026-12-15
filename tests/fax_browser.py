"""Synthetic organization defaults, archive and fax print workflow."""
import json
import subprocess
from urllib.parse import parse_qs,urlparse
from playwright.sync_api import sync_playwright
from browser_helpers import check_mobile_view,prepare_test_page,unlock_test_drive

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    context=browser.new_context(viewport={'width':1440,'height':1000},service_workers='block');page=context.new_page()
    prepare_test_page(page)
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    organization={'version':1,'name':'Synthetic Infirmary','address':'1 Synthetic Lane\nSuite 200','phone':'555 0100','extension':'42','fax':'555 0101','email':'fax@example.test','updatedAt':'2026-12-09T12:00:00.000Z','updatedById':'synthetic','updatedByName':'Synthetic'}
    seed={'version':1,'people':[],'organization':organization}
    page.add_init_script("localStorage.setItem('infirmary.directory.v1',"+json.dumps(json.dumps(seed))+");")
    page.route('https://www.googleapis.com/drive/v3/files?*',lambda route:route.fulfill(json={'files':[]}))
    page.goto('http://127.0.0.1:8000')
    unlock_test_drive(page,open_records=False)
    files={}
    def drive(route):
        request=route.request
        url=urlparse(request.url)
        params=parse_qs(url.query)
        if url.path.endswith('/files') and request.method=='GET':
            route.fulfill(json={'files':[item[0] for item in files.values()] if 'bhrFaxCover' in params.get('q',[''])[0] else []})
        elif 'uploadType' in params and 'bhrFaxCover' in (request.post_data or ''):
            boundary=request.headers['content-type'].split('boundary=')[1]
            parts=request.post_data.split('--'+boundary)
            metadata=json.loads(parts[1].split('\r\n\r\n',1)[1])
            fax=json.loads(parts[2].split('\r\n\r\n',1)[1])
            id='fax-test-'+str(len(files)+1)
            file={**metadata,'id':id,'modifiedTime':'2026-12-09T12:00:00Z'}
            assert file['parents']==['root']
            files[id]=(file,fax)
            route.fulfill(json=file)
        elif (id:=url.path.rsplit('/',1)[-1]) in files:
            if request.method=='PATCH':
                assert request.post_data_json=={'trashed':True}
                file,_=files.pop(id)
                route.fulfill(json={**file,'trashed':True})
                return
            route.fulfill(json=files[id][1 if params.get('alt')==['media'] else 0])
        else:
            route.fallback()
    page.route('https://www.googleapis.com/**',drive)
    page.locator('#app-menu-toggle').click()
    page.locator('#about-open').click()
    assert 'Synthetic Infirmary' in page.locator('#about-organization').inner_text()
    assert '555 0100 (ext. 42)' in page.locator('#about-organization').inner_text()
    page.locator('#about-dialog [data-close]').click()
    page.locator('#app-menu-toggle').click()
    page.locator('#preferences-open').click();page.locator('[data-preference="organization"]').click()
    for key in ['address','phone','extension','fax','email']:
        assert page.locator('#organization-'+key).input_value()==organization[key]
    assert page.locator('textarea#organization-address').input_value()==organization['address']
    page.locator('#alert-preferences-dialog [data-close]').last.click()
    assert page.locator('#fax-icon').bounding_box()['y']>page.locator('#icd-lookup-icon').bounding_box()['y']
    page.locator('#fax-icon').dblclick()
    page.locator('#fax-new').click()
    form=page.locator('#fax-form')
    sender=form.locator('section').nth(1)
    assert sender.locator('[name="sender.organization"]').input_value()==organization['name']
    assert sender.locator('[name="sender.email"]').input_value()==organization['email']
    assert sender.locator('[name="sender.phone"]').input_value()=='555 0100 (ext. 42)'
    form.locator('[name="recipient.name"]').fill('Synthetic recipient')
    form.locator('[name=dateTime]').fill('2026-12-08T19:04')
    assert page.locator('#fax-date-preview').inner_text()=='Tuesday, 08 December 2026, 19:04 PM'
    form.locator('[name=pages]').fill('3')
    form.locator('[name=message]').fill('Synthetic instructions')
    original=page.viewport_size
    page.set_viewport_size({'width':360,'height':740})
    check_mobile_view(page,'#fax-dialog','.fax-paper')
    assert sender.bounding_box()['y']>form.locator('section').first.bounding_box()['y']
    page.locator('#fax-switch-pane').click()
    assert form.is_hidden()
    page.locator('#fax-switch-pane').click()
    assert form.locator('[name=message]').input_value()=='Synthetic instructions'
    assert page.locator('.fax-paper').evaluate('el=>el.scrollWidth<=el.clientWidth')
    page.locator('#fax-save').click()
    page.get_by_text('Cover sheet saved.',exact=True).wait_for()
    assert len(files)==1
    boxes=page.locator('#fax-reader section')
    assert boxes.nth(1).bounding_box()['y']>boxes.first.bounding_box()['y']
    page.locator('#fax-switch-pane').click()
    page.locator('#fax-archive button').first.click()
    page.set_viewport_size(original)
    page.wait_for_function("!document.querySelector('#fax-refresh').disabled")
    assert 'Synthetic instructions' in page.locator('#fax-reader').inner_text()
    assert 'Fax #' not in page.locator('#fax-reader section').first.inner_text()
    boxes=page.locator('#fax-reader section')
    assert boxes.nth(0).bounding_box()['height']==boxes.nth(1).bounding_box()['height']
    assert all(boxes.nth(i).evaluate("el=>getComputedStyle(el).borderTopWidth")== '1px' for i in range(4))
    assert page.locator('#desktop-icons').evaluate("el=>getComputedStyle(el).overflowX")=='visible'
    page.evaluate("""()=>{
      window.faxPrintCalls=0;
      const getter=Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype,'contentWindow').get;
      Object.defineProperty(HTMLIFrameElement.prototype,'contentWindow',{get(){
        const frameWindow=getter.call(this);
        if(this.id==='bhr-print-frame'&&frameWindow)frameWindow.print=()=>window.faxPrintCalls++;
        return frameWindow;
      }});
    }""")
    page.locator('#fax-print').click()
    page.wait_for_function("window.faxPrintCalls===1 || document.querySelector('#fax-status').textContent")
    assert page.evaluate('window.faxPrintCalls')==1,page.locator('#fax-status').inner_text()
    assert page.frame_locator("#bhr-print-frame").locator(".fax-label-end").first.inner_text()=="Department:"
    preview=page.context.new_page()
    preview.set_content(page.locator('#bhr-print-frame').evaluate('frame=>frame.contentDocument.documentElement.outerHTML'))
    preview.pdf(path='/tmp/bhr-fax-browser.pdf',format='Letter')
    assert 'Pages:           1' in subprocess.check_output(['pdfinfo','/tmp/bhr-fax-browser.pdf'],text=True)
    preview.close()
    page.evaluate("document.querySelector('#bhr-print-frame').contentWindow.dispatchEvent(new Event('afterprint'))")
    page.locator('#fax-copy').click()
    assert form.locator('[name="recipient.name"]').input_value()=='Synthetic recipient'
    assert form.locator('[name=message]').input_value()=='' and form.locator('[name=pages]').input_value()==''
    page.locator('#fax-discard').click()
    page.locator('#fax-delete').click()
    assert page.locator('#fax-delete-subject').inner_text().endswith('Synthetic recipient')
    page.locator('#fax-delete-dialog').get_by_role('button',name='Cancel').click()
    assert len(files)==1
    page.locator('#fax-delete').click()
    page.locator('#fax-delete-confirm').click()
    page.get_by_text('Fax cover sheet moved to Google Drive Trash.',exact=True).wait_for()
    assert not files and page.locator('#fax-delete').is_hidden()
    assert not errors,errors
    browser.close()
print('PASS: organization defaults and About, fax editor, Drive archive, one-page print, start from previous')
