"""Synthetic image edits, including local export and simulated Drive writes."""
from playwright.sync_api import sync_playwright
from browser_helpers import prepare_test_page,unlock_test_drive
from urllib.parse import urlparse,parse_qs
import struct

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1280,'height':850},has_touch=True,service_workers='block')
    prepare_test_page(page)
    page.set_default_timeout(10000)
    page.goto('http://127.0.0.1:8000')
    unlock_test_drive(page,open_records=False)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    source={'id':'scan','name':'Scan.png','parents':['folder'],'mimeType':'image/png'}
    files=[source]
    uploads=[]
    folder=['folder']
    writable=[True]
    def drive(route):
        req=route.request
        url=urlparse(req.url)
        params=parse_qs(url.query)
        id=url.path.split('/')[-1]
        if id=='files' and 'q' in params and "'folder' in parents" in params['q'][0]:
            route.fulfill(json={'files':files})
        elif id=='scan':
            assert req.method=='GET'
            if 'alt' in params:route.fulfill(path='icons/unsorted.png',content_type='image/png')
            else:route.fulfill(json={**source,'parents':folder})
        elif id=='folder':
            route.fulfill(json={'id':'folder','mimeType':'application/vnd.google-apps.folder','capabilities':{'canAddChildren':writable[0]}})
        elif params.get('uploadType')==['resumable']:
            assert req.method=='POST'
            uploads.append(req.post_data_json)
            route.fulfill(headers={'Location':'https://www.googleapis.com/upload/drive/v3/files/test-copy','Access-Control-Expose-Headers':'Location'},json={})
        elif id=='test-copy':
            assert req.method=='PUT' and req.post_data_buffer.startswith(b'\x89PNG')
            files.append({'id':'copy',**uploads[0]})
            route.fulfill(json={'id':'copy'})
        else:route.fallback()
    page.route('https://www.googleapis.com/**',drive)
    page.evaluate("async()=>{const v=await import('./viewer.js?v=0.31.60');await v.browseFolder([{id:'folder',name:'Test folder'}])}")
    page.locator('#drive-list').get_by_text('Scan.png').click()
    assert not page.evaluate("performance.getEntriesByType('resource').some(e=>e.name.includes('image-editor.js'))")
    page.locator('#viewer-edit').click()
    editor=page.locator('#image-editor')
    def click(attr):editor.locator('[data-'+attr+']').click()
    editor.screenshot(path='/tmp/desk56.png')
    click('op=right')
    click('op=horizontal')
    click('undo')
    click('redo')
    editor.locator('[name=gray]').check()
    editor.locator('[name=tilt]').press('ArrowRight')
    click('reset')
    assert not editor.locator('[name=gray]').is_checked()
    click('area=Crop')
    corner=editor.locator('.editor-corner').first
    corner.press('Shift+ArrowRight')
    click('apply')
    with page.expect_download() as result:click('download')
    assert result.value.suggested_filename=='Scan - edited.png'
    assert struct.unpack('>II',result.value.path().read_bytes()[16:24])==(46,48)
    click('cancel')
    assert not uploads
    page.set_viewport_size({'width':375,'height':812})
    page.locator('#viewer-edit').tap()
    click('area=Perspective')
    assert editor.evaluate('el=>el.scrollWidth<=el.clientWidth')
    assert editor.locator('svg').is_visible()
    editor.screenshot(path='/tmp/mobile56.png')
    rect=corner.bounding_box()
    touch=page.context.new_cdp_session(page)
    for kind,delta in [('touchStart',0),('touchMove',32),('touchEnd',0)]:
        touch.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[] if kind=='touchEnd' else [{'x':rect['x']+22+delta,'y':rect['y']+22+delta}]})
    assert corner.bounding_box()['x']>rect['x']+20
    click('apply')
    click('save')
    editor.locator('form input').fill('Corrected')
    submit=editor.get_by_text('Save copy',exact=True)
    folder[0]='different'
    submit.click()
    editor.get_by_text('unavailable or changed',exact=False).wait_for()
    folder[0]='folder'
    writable[0]=False
    submit.click()
    editor.get_by_text('not writable',exact=False).wait_for()
    assert not uploads
    writable[0]=True
    submit.click()
    page.locator('#drive-list').get_by_text('Corrected.png').wait_for()
    assert uploads==[{'name':'Corrected.png','mimeType':'image/png','parents':['folder']}]
    assert not errors,errors
    # A full-size export must not inherit the 1024px preview limit.
    page.evaluate('''async()=>{
        const {editImage}=await import('./image-editor.js?v=0.31.56');
        const canvas=document.createElement('canvas');
        canvas.width=1800;canvas.height=1200;
        const ctx=canvas.getContext('2d');
        ctx.fillStyle='red';ctx.fillRect(0,0,1800,1200);
        const image=new Image();
        image.src=canvas.toDataURL();await image.decode();
        editImage({image,angle:0,name:'test.png',finish(){},async download({blob}){
            const bitmap=await createImageBitmap(blob);
            ctx.drawImage(bitmap,0,0);
            window.exportResult=[bitmap.width,bitmap.height,...ctx.getImageData(10,10,1,1).data];
        }});
    }''')
    click('op=left')
    editor.locator('[name=gray]').check()
    click('download')
    page.wait_for_function('window.exportResult')
    assert page.evaluate('window.exportResult')==[1200,1800,54,54,54,255]
    click('cancel')
    assert not errors,errors
    browser.close()
print('PASS: local editing, PNG size, touch corners, cancel, moved file, permissions, copy and refresh')
