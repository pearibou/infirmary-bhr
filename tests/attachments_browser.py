"""Synthetic Drive and local-only files. No real users or data."""
import json
from pathlib import Path
from urllib.parse import urlparse,parse_qs
from playwright.sync_api import sync_playwright
from browser_helpers import prepare_test_page,unlock_test_drive

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(has_touch=True,viewport={'width':1360,'height':940},service_workers='block')
    page.set_content('<p>Synthetic PDF page</p>')
    pdf=page.pdf()
    prepare_test_page(page)
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.set_default_timeout(8000)
    seed={'version':1,'people':[{'id':'p','name':'Test Person','updatedAt':'2026-01-01T00:00:00Z','info':'','notes':[],
          'residentFolderId':'home','driveFolders':[{'id':'home','name':'Default'},{'id':'extra','name':'Other'}]}]}
    page.add_init_script('if(window===top)localStorage.setItem("infirmary.directory.v1",'+json.dumps(json.dumps(seed))+');')
    page.goto('http://127.0.0.1:8000')
    unlock_test_drive(page)
    rows={};contents={};uploads=[];fail=[True];moves=[];directory=[seed];fail_link=[True]
    def file(id,name,parent,mime,**extra):
        rows[id]=dict(id=id,name=name,parents=[parent],mimeType=mime,modifiedTime='2026-01-01T00:00:00Z',**extra)
    for id in ['home','inbox','extra']:
        file(id,'UNSORTED' if id=='inbox' else id,'root','application/vnd.google-apps.folder',capabilities={'canAddChildren':True})
    rows['home']['appProperties']={'bhrResidentFolder':'1','personId':'p'}
    file('pdf','Hidden-name.pdf','inbox','application/pdf')
    file('other','Other.txt','extra','text/plain')
    contents.update(pdf=pdf,other=b'Example')
    def drive(route):
        req=route.request;url=urlparse(req.url);params=parse_qs(url.query)
        id=url.path.split('/')[-1];q=params.get('q',[''])[0]
        if q:
            files=[]
            if 'bhrNoteLinks' in q:files=[f for f in rows.values() if f.get('appProperties',{}).get('bhrNoteLinks')]
            elif 'people_directory.json' in q:files=[{'id':'directory','name':'people_directory.json'}]
            elif 'bhrResidentFolder' in q:files=[rows['home']]
            elif "name = 'UNSORTED'" in q:files=[rows['inbox']]
            elif ' in parents' in q:files=[f for f in rows.values() if "'"+f['parents'][0]+"' in parents" in q]
            elif "key='personId'" in q:files=[f for f in rows.values() if f.get('appProperties',{}).get('personId')=='p']
            route.fulfill(json={'files':files});return
        if id=='directory':
            if req.method=='PATCH':directory[0]=req.post_data_json
            route.fulfill(json=directory[0]);return
        if params.get('uploadType')==['resumable']:
            uploads.append(req.post_data_json)
            route.fulfill(json={},headers={'Location':'https://www.googleapis.com/upload/drive/v3/files/upload'+str(len(uploads)),'Access-Control-Expose-Headers':'Location'});return
        if req.method=='PUT':
            if fail[0] and len(uploads)==2:
                fail[0]=False;route.fulfill(status=503,json={});return
            rows[id]={'id':id,'modifiedTime':'2026-01-01T00:00:00Z',**uploads[-1]}
            contents[id]=req.post_data_buffer;route.fulfill(json={'id':id});return
        if params.get('uploadType')==['multipart']:
            parts=req.post_data.split('--'+req.headers['content-type'].split('boundary=')[1])
            meta,body=[json.loads(part.split('\r\n\r\n',1)[1]) for part in parts[1:3]]
            if meta.get('appProperties',{}).get('kind')=='note':
                if req.method=='POST':id='formal'
                rows[id]={**rows.get(id,{}),'id':id,'modifiedTime':'2026-01-01T00:00:00Z',**meta}
                contents[id]=json.dumps(body).encode()
                route.fulfill(json=rows[id]);return
            route.fulfill(json={'id':'log'});return
        if id in rows:
            if 'alt' in params:route.fulfill(body=contents[id],content_type=rows[id]['mimeType']);return
            if req.method=='PATCH':
                if id=='formal' and fail_link[0]:
                    fail_link[0]=False
                    route.fulfill(status=503,json={'error':{'message':'Synthetic link failed'}});return
                rows[id].update(req.post_data_json)
                if 'addParents' in params:rows[id]['parents']=params['addParents'];moves.append(id)
            route.fulfill(json=rows[id]);return
        if id=='root':
            route.fulfill(json={'id':'root','name':'Infirmary-BHR','mimeType':'application/vnd.google-apps.folder','capabilities':{'canAddChildren':True},'appProperties':{'bhrWorkspace':'1'}});return
        route.fulfill(json={})
    page.route('https://www.googleapis.com/**',drive)
    loc=page.locator
    popup=loc('.attachment-popup:visible')
    png={'name':'Photo.png','mimeType':'image/png','buffer':Path('icons/icon-192.png').read_bytes()}
    txt={'name':'File.txt','mimeType':'text/plain','buffer':b'Synthetic text'}
    def choose(selector,files):
        loc(selector+' .attachment-add').click()
        popup.locator('input[type=file]').set_input_files(files)
    # Long filenames must not expand the rows or scroll horizontally.
    for i in range(20):
        file('long'+str(i),'Synthetic-'+'0123456789'*10+str(i)+'.txt','home','text/plain')
        contents['long'+str(i)]=b'Preview without selection'
    field=loc('.note-form input')
    field.fill('Quick observation')
    choose('.quick-links',[png,txt])
    assert not uploads
    loc('.quick-links .attachment-thumb').first.click()
    loc('#viewer-stage img').wait_for();loc('#viewer [data-close]').click()
    loc('.quick-links .attachment-add').click()
    popup.locator('[data-drive]').click()
    popup.locator('select option').first.wait_for(state='attached')
    assert popup.locator('select option').all_text_contents()==['Default','Other','UNSORTED']
    listing=popup.locator('.attachment-list')
    preview=listing.locator('.attachment-preview').last
    preview.wait_for()
    for width in [1360,375]:
        page.set_viewport_size({'width':width,'height':812})
        preview.scroll_into_view_if_needed()
        scroll=listing.evaluate('el=>el.scrollTop')
        assert scroll>0 and listing.evaluate('el=>el.scrollWidth<=el.clientWidth')
        assert preview.bounding_box()['height']<=44
        if width==375:preview.tap()
        else:preview.click()
        page.frame_locator('#viewer-stage iframe').get_by_text('Preview without selection').wait_for()
        assert len(page.context.pages)==1
        loc('#viewer [data-close]').click()
        assert listing.evaluate('el=>el.scrollTop')==scroll
        assert not listing.locator('input:checked').count() and popup.locator('[data-attach]').is_disabled()
    page.set_viewport_size({'width':1360,'height':940})
    for folder in ['extra','inbox']:
        popup.locator('select').select_option(folder)
        popup.locator('input[type=checkbox]').check()
    popup.locator('.attachment-preview').click()
    loc('#viewer-stage iframe').wait_for()
    loc('#viewer [data-close]').click()
    assert popup.locator('input[type=checkbox]').is_checked()
    assert '2 selected' in popup.inner_text()
    popup.locator('[data-attach]').click()
    field.press('Enter')
    loc('#toast').filter(has_text='upload failed').wait_for()
    assert field.input_value()=='Quick observation' and not moves
    field.press('Enter')
    loc('.note .attachment-thumb').first.wait_for()
    assert len(uploads)==3 and all(u['parents']==['home'] for u in uploads)
    assert moves==['pdf'] and rows['other']['parents']==['extra']
    assert loc('.note .attachment-thumb').count()==4
    loc('.note-pencil').click()
    choose('#quick-edit-links',[txt])
    loc('#note-dialog [data-close]').click()
    assert len(uploads)==3 and loc('.note .attachment-thumb').count()==4
    loc('.note-pencil').click()
    loc('#quick-edit-links .attachment-thumb').last.click()
    loc('#viewer-stage iframe').wait_for();loc('#viewer [data-close]').click()
    page.evaluate("""()=>{const add=Element.prototype.append;window.printed=0;Element.prototype.append=function(...nodes){
        add.apply(this,nodes);for(const n of nodes)if(n.id==='bhr-print-frame')n.contentWindow.print=()=>window.printed++;
    };}""")
    loc('#note-print').click()
    page.wait_for_function('window.printed===1')
    paper=page.frame_locator('#bhr-print-frame')
    assert paper.locator('canvas').count()==2 and 'Hidden-name' not in paper.locator('body').inner_text()
    loc('#quick-include').uncheck();loc('#note-print').click()
    page.wait_for_function('window.printed===2')
    assert not paper.locator('canvas').count()
    loc('#quick-edit-links .attachment-remove').first.click()
    loc('#note-edit-form button[type=submit]').click()
    loc('#note-dialog').wait_for(state='hidden')
    assert loc('.note .attachment-thumb').count()==3 and not rows['upload1'].get('trashed')
    def guard(name,text):
        loc('.chart-documents-link').click()
        loc('#drive-list tr').filter(has_text=name).locator('input').check()
        loc('#drive-delete').click();loc('#drive-trash-accept').click()
        popup.get_by_text('View note').first.click()
        assert text in popup.inner_text()
        popup.get_by_text('Close',exact=True).click()
        loc('#drive-browser [data-close]').click()
    guard('Hidden-name.pdf','Quick observation')
    assert not rows['pdf'].get('trashed')
    page.locator('.desktop').click(button='right',position={'x':20,'y':210})
    loc('#new-rich-note').click()
    loc('#rich-note-name').fill('Formal test')
    choose('#rich-links',[{**png,'name':'Formal.png'}])
    loc('#rich-note-save').click()
    assert 'Enter note text' in loc('#rich-note-error').inner_text() and len(uploads)==3
    loc('#rich-note-body').fill('Formal observation')
    loc('#rich-note-save').click();loc('#rich-note-edit').wait_for()
    assert uploads[-1]['parents']==['inbox'] and json.loads(contents['formal'])['attachments'][0]['id']=='upload4'
    loc('#rich-note-edit').click()
    choose('#rich-links',[txt])
    loc('#rich-note-cancel').click()
    loc('#rich-note-edit').wait_for()
    assert len(uploads)==4 and loc('#rich-links .attachment-thumb').count()==1
    loc('#rich-note-print').click()
    page.wait_for_function('window.printed===3')
    assert paper.locator('canvas').count()==1 and 'Formal.png' not in paper.locator('body').inner_text()
    loc('#rich-links .attachment-thumb').click()
    loc('#viewer-stage img').wait_for();loc('#viewer [data-close]').click()
    loc('#rich-note-dialog [data-close]').click()
    loc('#desktop-icons [data-file-id=formal]').click(button='right')
    loc('[data-file-action=attach]').click()
    loc('#file-patient').select_option('p');loc('#file-action-confirm').click()
    loc('#file-action-error').filter(has_text='Synthetic link failed').wait_for()
    assert rows['upload4']['parents']==['inbox'] and not rows['formal']['appProperties'].get('personId')
    loc('#file-action-confirm').click()
    loc('#file-action-dialog').wait_for(state='hidden')
    assert rows['upload4']['parents']==['home'] and rows['formal']['appProperties']['personId']=='p'
    guard('Formal.png','Formal observation')
    assert not rows['upload4'].get('trashed')
    page.set_viewport_size({'width':375,'height':812})
    if loc('#people').is_visible():loc('#people [data-person-id=p]').tap()
    loc('.chart-documents button').filter(has_text='Formal test').first.tap()
    loc('#rich-note-edit').tap();loc('#rich-links .attachment-remove').tap()
    loc('#rich-note-save').tap();loc('#rich-note-edit').wait_for()
    assert not json.loads(contents['formal']).get('attachments') and not rows['upload4'].get('trashed')
    loc('#rich-note-dialog [data-close]').tap()
    loc('.chart-documents-link').tap()
    loc('#drive-list tr').filter(has_text='Formal.png').locator('input').check()
    loc('#drive-delete').tap();loc('#drive-trash-accept').tap()
    loc('#drive-feedback').filter(has_text='1 moved').wait_for()
    assert rows['upload4']['trashed'] and not rows['formal'].get('trashed')
    loc('#drive-browser [data-close]').tap()
    page.set_viewport_size({'width':1360,'height':940})
    file('order','Order.pdf','inbox','application/pdf',size=str(len(pdf)))
    contents['order']=pdf
    loc('#detail .record-pencil').click()
    loc('#person-additional-tab').click()
    loc('#code-status-attach').click()
    popup.locator('[data-drive]').click()
    popup.locator('select').select_option('extra')
    other=listing.locator('.attachment-entry').filter(has_text='Other.txt')
    assert other.locator('input').is_disabled()
    popup.locator('select').select_option('inbox')
    order=listing.locator('.attachment-entry').filter(has_text='Order.pdf')
    order.locator('.attachment-preview').click()
    loc('#viewer-stage iframe').wait_for()
    loc('#viewer [data-close]').click()
    assert not order.locator('input').is_checked()
    order.locator('input').check()
    popup.locator('[data-attach]').click()
    loc('#dem-add-policies').click()
    loc('#dem-policies').get_by_text('Attach documents…').click()
    popup.locator('[data-drive]').click()
    popup.locator('select').select_option('extra')
    other.locator('input').check()
    popup.locator('[data-attach]').click()
    assert rows['order']['parents']==['inbox']
    loc('#person-submit').click()
    loc('#person-dialog').wait_for(state='hidden')
    saved=page.evaluate("JSON.parse(localStorage.getItem('infirmary.directory.v1')).people[0].demographics")
    assert saved['codeStatusDocument']['fileId']=='order' and rows['order']['parents']==['home']
    assert saved['policies'][0]['documents'][0]['fileId']=='other' and rows['other']['parents']==['extra']
    assert len(uploads)==4
    # Add an illustration to an existing quick note without replacing its links.
    box=loc('.illustration')
    def tool(name):box.get_by_role('button',name=name,exact=True).click()
    def chart_note():return page.evaluate("JSON.parse(localStorage.getItem('infirmary.directory.v1')).people[0].notes[0]")
    prior=chart_note()
    loc('.note-pencil').click()
    loc('#quick-edit-links .clinical-add').click()
    assert box.get_by_label('Template',exact=True).input_value()=='Blank (freehand)'
    # Render every template, including both sides of the paired diagrams.
    assert box.get_by_label('Template',exact=True).evaluate('''s=>{
        for(const opt of s.options){
            s.value=opt.value;s.dispatchEvent(new Event('change'))
        }
        return s.options.length
    }''')>=30
    box.get_by_label('Template',exact=True).select_option('Whole body')
    canvas=box.locator('canvas')
    canvas.click(position={'x':120,'y':110})
    tool('Undo');tool('Redo')
    tool('Marker')
    canvas.click(position={'x':135,'y':175})
    box.get_by_label('Marker 1',exact=True).fill('Synthetic finding')
    tool('Attach illustration')
    box.wait_for(state='hidden')
    assert len(uploads)==4
    loc('#note-edit-form button[type=submit]').click()
    loc('#note-dialog').wait_for(state='hidden')
    note=chart_note()
    assert note['id']==prior['id'] and note['text']==prior['text']
    assert note['edits'][:-1]==prior['edits']
    assert note['edits'][-1]['attachments'][:-1]==prior['edits'][-1]['attachments']
    assert uploads[-1]['parents']==['home'] and b'Synthetic finding' in contents['upload5']
    # Printing uses the normal PNG path, including the legend.
    loc('.note-pencil').click()
    loc('#note-print').click()
    page.wait_for_function('window.printed===4')
    assert paper.locator('canvas').count()>=2
    loc('#note-dialog [data-close]').click()
    assert contents['upload5'].startswith(b'\x89PNG')
    # Copy the original into an existing formal note, editing only the copy.
    formal=json.loads(contents['formal'])
    loc('.chart-documents button').filter(has_text='Formal test').first.click()
    loc('#rich-note-edit').click()
    loc('#rich-links .clinical-add').click()
    tool('Start from previous…')
    loc('.attachment-popup:not(.illustration) input[type=file]').set_input_files(
        {'name':'original.png','mimeType':'image/png','buffer':contents['upload5']})
    assert box.get_by_label('Marker 1',exact=True).input_value()=='Synthetic finding'
    box.get_by_label('Marker 1',exact=True).fill('Changed observation')
    tool('Attach illustration')
    box.wait_for(state='hidden')
    loc('#rich-note-save').click();loc('#rich-note-edit').wait_for()
    edited=json.loads(contents['formal'])
    assert edited['html']==formal['html'] and edited['noteAt']==formal['noteAt']
    assert edited['attachments'][0]['id']=='upload6' and b'Changed observation' in contents['upload6']
    assert b'Changed observation' not in contents['upload5']
    loc('#rich-links .attachment-thumb').click()
    loc('#viewer-stage img').wait_for();loc('#viewer [data-close]').click()
    loc('#rich-note-dialog [data-close]').click()
    page.set_viewport_size({'width':375,'height':812})
    if loc('#people').is_visible():loc('#people [data-person-id=p]').tap()
    field.fill('Mobile test')
    loc('.quick-links .clinical-add').tap()
    assert box.evaluate('e=>e.scrollWidth<=e.clientWidth')
    tool('Start from previous…')
    copy=loc('.attachment-popup:not(.illustration)')
    copy.locator('[data-drive]').click()
    copy.locator('.attachment-entry').filter(has_text='Whole body').first.locator('input').check()
    copy.locator('[data-attach]').click()
    assert box.get_by_label('Marker 1',exact=True).input_value()=='Synthetic finding'
    tool('Clear')
    box.get_by_label('Template',exact=True).select_option('Blank (freehand)')
    canvas.tap()
    tool('Attach illustration')
    box.wait_for(state='hidden')
    assert loc('.quick-links .attachment-thumb').count()==1 and len(uploads)==6
    assert not errors,errors
    browser.close()
print('PASS: pending uploads, retries, selection, rehoming, viewer, both print choices, protection, detaching, illustration copies and legacy edits')
