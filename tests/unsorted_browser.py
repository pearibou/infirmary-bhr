"""Exercise the UNSORTED inbox with synthetic Drive files."""
import json
from urllib.parse import parse_qs,urlparse
from playwright.sync_api import sync_playwright
from browser_helpers import prepare_test_page,unlock_test_drive

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1440,'height':900},service_workers='block')
    prepare_test_page(page)
    person={'id':'resident','name':'Synthetic Resident','notes':[],'info':'','updatedAt':'2026-01-01T00:00:00Z'}
    page.add_init_script('localStorage.setItem("infirmary.directory.v1",'+json.dumps(json.dumps({'version':1,'people':[person]}))+');')
    page.goto('http://127.0.0.1:8000')
    unlock_test_drive(page,open_records=False)
    files={id:{'id':id,'name':id+'.bin','size':'1024','mimeType':'application/octet-stream','createdTime':'2026-12-12T14:00:00Z','parents':['inbox']} for id in ['first','second','third']}
    folders=[]
    def drive(route):
        req=route.request
        url=urlparse(req.url)
        params=parse_qs(url.query)
        id=url.path.rsplit('/',1)[-1]
        if id=='files' and req.method=='GET':
            query=params.get('q',[''])[0]
            if "name = 'UNSORTED'" in query:route.fulfill(json={'files':folders});return
            if "'inbox' in parents" in query:route.fulfill(json={'files':[f for f in files.values() if 'inbox' in f['parents'] and not f.get('trashed')]});return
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
        if id=='inbox':
            route.fulfill(json={'id':'inbox','mimeType':'application/vnd.google-apps.folder','capabilities':{'canAddChildren':True}});return
        if id=='synthetic-upload':
            files['uploaded']={'id':'uploaded','name':'uploaded.custom','parents':['inbox'],'size':'3'}
            route.fulfill(json={'id':'uploaded'});return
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
    rows.nth(0).locator('td').nth(2).drag_to(rows.nth(1).locator('td').nth(2))
    assert page.locator('#unsorted-list input:checked').count()==2
    page.locator('#unsorted-attach').click()
    page.locator('#unsorted-person').select_option('resident')
    page.locator('#unsorted-confirm').click()
    page.get_by_text('Files attached to the person’s record.',exact=True).wait_for()
    assert files['first']['parents']==files['second']['parents']==['resident-folder']
    rows.first.locator('a').click(button='right')
    page.locator('#unsorted-menu-delete').click()
    page.locator('#unsorted-action [data-close]').click()
    assert not files['third'].get('trashed')
    rows.first.locator('td[draggable=true]').drag_to(page.locator('#desktop-trash'))
    page.locator('#unsorted-confirm').click()
    page.get_by_text('Files moved to Google Drive Trash.',exact=True).wait_for()
    assert files['third']['trashed'] and not files['uploaded'].get('trashed')
    browser.close()
print('PASS: UNSORTED folder, upload, drag selection, bulk attachment, context menu, and desktop Trash')
