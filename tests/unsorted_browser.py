"""Exercise the UNSORTED inbox with synthetic Drive files."""
import json
from urllib.parse import parse_qs,urlparse
from playwright.sync_api import sync_playwright
from browser_helpers import check_mobile_view,prepare_test_page,unlock_test_drive

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1440,'height':900},has_touch=True,service_workers='block')
    page.set_content('<p>Synthetic document</p><p style="break-before:page">Second page</p>')
    pdf=page.pdf()
    prepare_test_page(page)
    person={'id':'resident','name':'Synthetic Resident','notes':[],'info':'','updatedAt':'2026-01-01T00:00:00Z'}
    person['demographics']={'policies':[{'documents':[{'fileId':'card','name':'card.png'}]}]}
    page.add_init_script('if(window===top)localStorage.setItem("infirmary.directory.v1",'+json.dumps(json.dumps({'version':1,'people':[person]}))+');')
    page.goto('http://127.0.0.1:8000')
    unlock_test_drive(page,open_records=False)
    files={id:{'id':id,'name':id+'.bin','size':'1024','mimeType':'application/octet-stream','createdTime':'2026-12-12T14:00:00Z','parents':['inbox']} for id in ['first','second','third']}
    files['first'].update(name='first.txt',mimeType='text/plain')
    files['second'].update(name='second.png',mimeType='image/png')
    files['card']={'id':'card','name':'card.png','parents':['resident-folder']}
    files['extra']={'id':'extra','name':'extra.txt','parents':['resident-folder']}
    folders=[]
    def drive(route):
        req=route.request
        url=urlparse(req.url)
        params=parse_qs(url.query)
        id=url.path.rsplit('/',1)[-1]
        if id=='files' and req.method=='GET':
            query=params.get('q',[''])[0]
            if 'bhrNoteLinks' in query:route.fulfill(json={'files':[]});return
            if "name = 'UNSORTED'" in query:route.fulfill(json={'files':folders});return
            if "'inbox' in parents" in query:route.fulfill(json={'files':[f for f in files.values() if 'inbox' in f['parents'] and not f.get('trashed')]});return
            if "'resident-folder' in parents" in query:
                route.fulfill(json={'files':[files['first'],files['second'],files['card'],files['extra'],{'id':'pdf','name':'Screenshot 2026-12-14 154022.pdf','mimeType':'application/pdf'}]});return
            if 'bhrResidentFolder' in query:route.fulfill(json={'files':[]});return
        if id=='files' and req.method=='POST':
            data=req.post_data_json
            if params.get('uploadType')==['resumable']:
                assert data['parents']==['inbox']
                route.fulfill(headers={'Location':'https://www.googleapis.com/upload/drive/v3/files/synthetic-upload','Access-Control-Expose-Headers':'Location'},json={});return
            if data.get('name')=='UNSORTED':
                assert data['parents']==['root']
                folders.append({'id':'inbox',**data})
                route.fulfill(json=folders[0]);return
            if data.get('appProperties',{}).get('bhrResidentFolder')=='1':
                route.fulfill(json={'id':'resident-folder',**data});return
        if id=='pdf' and 'alt' not in params:
            route.fulfill(json={'id':'pdf','parents':['moved-elsewhere']});return
        if id=='pdf':
            route.fulfill(body=pdf,content_type='application/pdf');return
        if id=='inbox':
            route.fulfill(json={'id':'inbox','mimeType':'application/vnd.google-apps.folder','capabilities':{'canAddChildren':True}});return
        if id=='synthetic-upload':
            files['uploaded']={'id':'uploaded','name':'uploaded.custom','parents':['inbox'],'size':'3'}
            route.fulfill(json={'id':'uploaded'});return
        if id in files and 'alt' in params:
            if id=='second':
                route.fulfill(path='icons/unsorted.png',content_type='image/png');return
            route.fulfill(body='<b>plain text</b>',content_type='text/plain');return
        if id in files:
            if req.method=='PATCH':
                files[id].update(req.post_data_json)
                if 'addParents' in params:files[id]['parents']=params['addParents']
            route.fulfill(json=files[id]);return
        route.fallback()
    page.route('https://www.googleapis.com/**',drive)
    assert page.locator('#unsorted-icon').bounding_box()['y']>page.locator('#fax-icon').bounding_box()['y']
    page.locator('#unsorted-icon').dblclick()
    page.get_by_text('3 files',exact=True).wait_for()
    page.locator('#unsorted-upload-input').set_input_files({'name':'uploaded.custom','mimeType':'application/octet-stream','buffer':b'abc'})
    page.get_by_text('4 files',exact=True).wait_for()
    rows=page.locator('#unsorted-list tr')
    page.set_default_timeout(4500)
    page.set_viewport_size({'width':390,'height':844})
    page.wait_for_selector('html[data-interface=mobile]')
    touch=page.context.new_cdp_session(page)
    def finger(kind,x=0,y=0):
        touch.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[] if kind=='touchEnd' else [{'x':x,'y':y}]})
    rows.first.locator('input').check()
    check_mobile_view(page,'#unsorted-dialog','#unsorted-dialog .unsorted-table')
    assert page.locator('#unsorted-count').inner_text()=='1 selected'
    page.locator('#unsorted-clear').tap()
    assert not page.locator('#unsorted-list input:checked').count()
    link=rows.first.locator('a')
    link.scroll_into_view_if_needed()
    box=link.bounding_box()
    x,y=box['x']+12,box['y']+12
    finger('touchStart',x,y)
    page.wait_for_timeout(620)
    finger('touchEnd')
    page.locator('#unsorted-menu').wait_for()
    assert not page.locator('#viewer').is_visible()
    page.keyboard.press('Escape')
    rows.first.locator('input').uncheck()
    finger('touchStart',x,y)
    finger('touchMove',x,y-35)
    page.wait_for_timeout(600)
    finger('touchEnd')
    assert not page.locator('#unsorted-menu').is_visible()
    assert not page.locator('#unsorted-list input:checked').count()
    rows.first.locator('.more-actions').tap()
    page.locator('#unsorted-menu').wait_for()
    page.locator('#unsorted-menu-delete').tap()
    picker=page.locator('#unsorted-person')
    assert picker.is_hidden() and picker.is_disabled() and picker.locator('option').count()==0
    assert page.locator('#unsorted-action label').is_hidden()
    page.locator('#unsorted-action [data-close]').tap()
    page.locator('#unsorted-attach').tap()
    assert picker.is_visible() and picker.is_enabled()
    picker.select_option('resident')
    page.locator('#unsorted-action [data-close]').tap()
    rows.first.locator('input').uncheck()
    page.set_viewport_size({'width':1440,'height':900})
    page.wait_for_selector('html[data-interface=desktop]')
    rows.first.locator('a').click()
    page.frame_locator('#viewer-stage iframe').get_by_text('<b>plain text</b>').wait_for()
    with page.expect_download() as download:
        page.locator('#viewer-download').click()
    assert download.value.suggested_filename=='first.txt'
    assert download.value.path().read_text()=='<b>plain text</b>'
    page.locator('#viewer [data-close]').click()
    rows.nth(1).locator('a').click()
    page.locator('#viewer-rotate').click()
    assert '90deg' in page.locator('#viewer-stage img').get_attribute('style')
    page.locator('#viewer [data-close]').click()
    rows.nth(0).locator('td').nth(2).drag_to(rows.nth(1).locator('td').nth(2))
    assert page.locator('#unsorted-list input:checked').count()==2
    downloads=[]
    page.on('download',lambda d:downloads.append(d.suggested_filename))
    rows.first.click(button='right')
    page.locator('#unsorted-menu-download').click()
    page.get_by_text('2 download(s) requested.',exact=False).wait_for()
    page.wait_for_timeout(300)
    assert downloads==['first.txt','second.png'],downloads
    page.locator('#unsorted-attach').click()
    page.locator('#unsorted-person').select_option('resident')
    page.locator('#unsorted-confirm').click()
    page.get_by_text('Files attached to the person’s record.',exact=True).wait_for()
    assert files['first']['parents']==files['second']['parents']==['resident-folder']
    rows.first.locator('a').click(button='right')
    page.locator('#unsorted-menu-delete').click()
    assert picker.is_hidden() and picker.locator('option').count()==0
    page.locator('#unsorted-action [data-close]').click()
    assert not files['third'].get('trashed')
    rows.first.locator('td[draggable=true]').drag_to(page.locator('#desktop-trash'))
    page.locator('#unsorted-confirm').click()
    page.get_by_text('Files moved to Google Drive Trash.',exact=True).wait_for()
    assert files['third']['trashed'] and not files['uploaded'].get('trashed')
    page.locator('#unsorted-dialog [data-close]').click()
    page.locator('#bhr-icon').dblclick()
    page.locator('.folder-link').click()
    assert page.locator('#drive-details th').all_text_contents()==['','File name','Uploaded','Type','Size']
    row=page.locator('#drive-list tr').last
    row.wait_for()
    for width in (620,360,780):
        page.locator('#drive-browser').evaluate('(el,w)=>el.style.width=w+"px"',width)
        assert row.locator('input').bounding_box()['width']<30
        assert row.locator('td:nth-child(2) button').bounding_box()['width']>150
        assert row.bounding_box()['height']<85
    assert page.locator('#drive-list tr').first.locator('td').all_text_contents()[3:]==['TXT','1.0 KB']
    assert row.locator('td').nth(3).inner_text()=='PDF'
    page.locator('#drive-list td:nth-child(2) button',has_text='Screenshot 2026-12-14 154022.pdf').click()
    page.locator('#viewer-stage iframe[src^="blob:"]').wait_for()
    with page.expect_download() as report:
        page.locator('#viewer-download').click()
    assert report.value.path().read_bytes()==pdf
    page.locator('#viewer [data-close]').click()
    page.set_viewport_size({'width':390,'height':844})
    page.wait_for_selector('html[data-interface=mobile]')
    page.locator('#drive-list td:nth-child(2) button',has_text='Screenshot 2026-12-14 154022.pdf').tap()
    page.locator('#viewer-stage canvas[aria-label="PDF page 1 of 2"]').wait_for(timeout=15000)
    assert not page.locator('#viewer-stage iframe').count()
    page.locator('#viewer-feedback [aria-label="Next page"]').tap()
    page.locator('#viewer-stage canvas[aria-label="PDF page 2 of 2"]').wait_for()
    page.locator('#viewer-feedback [aria-label="Zoom in"]').tap()
    assert page.locator('#viewer-stage').evaluate('el=>el.scrollWidth>el.clientWidth')
    page.locator('#viewer-feedback [aria-label="Fit to width"]').tap()
    page.locator('#viewer-feedback [aria-label="Previous page"]').tap()
    page.locator('#viewer-stage canvas[aria-label="PDF page 1 of 2"]').wait_for()
    page.locator('#viewer [data-close]').click()
    page.set_viewport_size({'width':1440,'height':900})
    page.wait_for_selector('html[data-interface=desktop]')
    page.locator('#drive-list input').first.check()
    page.locator('#drive-list input').nth(1).check()
    page.locator('#drive-list td:nth-child(2) button').first.click(button='right')
    page.locator('#drive-menu-download').click()
    page.locator('#drive-feedback',has_text='2 download(s) requested').wait_for()
    group=page.locator('#drive-list tr')
    page.set_viewport_size({'width':390,'height':844})
    page.wait_for_selector('html[data-interface=mobile]')
    group.first.locator('.more-actions').tap()
    assert page.locator('#drive-list input:checked').count()==2
    page.locator('#drive-menu-delete').tap()
    assert page.locator('#drive-trash-files li').count()==2
    page.locator('#drive-trash-confirm [data-close]').tap()
    page.set_viewport_size({'width':1440,'height':900})
    page.wait_for_selector('html[data-interface=desktop]')
    group.first.click(button='right')
    page.locator('#drive-menu-delete').click()
    assert page.locator('#drive-trash-files li').all_text_contents()==['first.txt','second.png']
    page.locator('#drive-trash-confirm [data-close]').click()
    assert not files['first'].get('trashed')
    group.first.locator('td:nth-child(2) button').drag_to(page.locator('#desktop-trash'))
    assert page.locator('#drive-trash-files li').all_text_contents()==['first.txt']
    page.locator('#drive-trash-confirm [data-close]').click()
    group.first.click(button='right')
    page.locator('#drive-menu-delete').click()
    page.locator('#drive-trash-accept').click()
    page.locator('#drive-feedback',has_text='2 moved').wait_for()
    assert files['first']['trashed'] and files['second']['trashed'] and group.count()==3
    group.first.click(button='right')
    page.locator('#drive-menu-delete').click()
    page.locator('#drive-trash-accept').click()
    page.locator('#drive-feedback',has_text='Still linked').wait_for()
    assert not files['card'].get('trashed')
    group.nth(1).drag_to(page.locator('#desktop-trash'))
    page.locator('#drive-trash-accept').click()
    page.locator('#drive-feedback',has_text='1 moved').wait_for()
    assert files['extra']['trashed'] and group.count()==2
    group.last.drag_to(page.locator('#desktop-trash'))
    page.locator('#drive-trash-accept').click()
    page.locator('#drive-feedback',has_text='no longer').wait_for()
    assert group.count()==2
    assert len(page.context.pages)==1
    browser.close()
print('PASS: UNSORTED folder, upload, drag selection, bulk attachment, context menu, folder bulk deletion, chart protection and desktop Trash')
