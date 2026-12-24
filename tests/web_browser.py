"""Web trial. All destinations and Drive responses are synthetic."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_helpers import prepare_test_page,unlock_test_drive

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(has_touch=True,viewport={'width':1350,'height':940})
    page.set_default_timeout(12000)
    page.set_default_navigation_timeout(30000)
    # Playwright's service_workers='block' injects a script into opaque frames.
    page.add_init_script('if(window===top)navigator.serviceWorker.register=async()=>{}')
    prepare_test_page(page)
    errors=[];visits=[];writes=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    def site(route):
        visits.append(route.request.url)
        assert 'referer' not in route.request.headers
        route.fulfill(content_type='text/html',body='<input id="sample"><p>Sample</p>')
    page.route('https://*.example.test/**',site)
    page.route('https://blocked.example.test/**',lambda route:route.fulfill(content_type='text/html',headers={'Content-Security-Policy':"frame-ancestors 'none'"},body='<p>Blocked</p>'))
    page.route('**/app.js?v=*',lambda r:r.fulfill(content_type='application/javascript',body=Path('app.js').read_text().replace('const webEnabled=false;', 'const webEnabled=true;')))
    page.goto('http://127.0.0.1:8000')
    unlock_test_drive(page,open_records=False)
    loc=page.locator
    def drive(route):
        req=route.request
        if 'bhrWebBookmarks' in req.url and req.method=='GET':return route.fulfill(json={'files':[]})
        if 'uploadType' in req.url and 'bhrWebBookmarks' in (req.post_data or ''):
            writes.append(req.post_data)
            return route.fulfill(json={'id':'bookmarks'})
        route.fallback()
    page.route('https://www.googleapis.com/**',drive)
    assert not visits
    assert loc('#web-icon').bounding_box()['y']>loc('#unsorted-icon').bounding_box()['y']
    loc('#web-icon').dblclick()
    win=loc('.web-window').first
    def click(label):win.get_by_role('button',name=label,exact=True).click()
    def go(url):
        win.locator('input').fill(url)
        win.locator('input').press('Enter')
    go('javascript:alert(1)')
    assert not win.locator('iframe').count()
    go('one.example.test')
    frame=win.frame_locator('iframe:visible')
    frame.locator('input').fill('kept')
    assert 'allow-same-origin' not in win.locator('iframe').get_attribute('sandbox')
    click('Bookmark launch address for this session')
    click('New tab');go('two.example.test')
    frame.locator('input').wait_for()
    win.get_by_role('tab').first.click()
    assert frame.locator('input').input_value()=='kept' and len(visits)==2
    win.locator('.web-tab').first.drag_to(win.locator('.web-tab').last)
    assert win.get_by_role('tab').last.inner_text()=='one.example.test'
    win.locator('.web-tab').last.click(button='right')
    click('Duplicate starting address')
    assert win.locator('.web-tab').count()==3
    win.locator('.web-tab').last.click(button='right');click('Close other tabs')
    assert win.locator('iframe').count()==1
    go('two.example.test');click('Previous launch')
    assert win.locator('input').input_value()=='https://one.example.test/'
    click('Next launch');click('Home')
    assert not win.locator('iframe').count()
    go('blocked.example.test')
    assert win.locator('a').get_attribute('href')=='https://blocked.example.test/'
    assert win.locator('a').is_visible() and len(page.context.pages)==1
    click('Home')
    click('Window ▾');click('Snap right')
    assert win.get_attribute('data-snap')=='right'
    assert abs(win.bounding_box()['x']+win.bounding_box()['width']-1350)<4
    loc('#bhr-icon').dblclick()
    loc('#maximize-main').click()
    chart=loc('#records-window').bounding_box()
    assert chart['x']+chart['width']<=win.bounding_box()['x']+1
    loc('#close-main').click()
    click('Window ▾');click('New window')
    assert loc('.web-window').count()==2
    loc('.web-window').last.get_by_role('button',name='Close',exact=True).click()
    click('Close');win.wait_for(state='detached')
    assert not writes
    loc('#app-menu-toggle').click();loc('#preferences-open').click();loc('#web-preferences').click()
    prefs=loc('.web-prefs')
    prefs.get_by_label('Bookmark name').fill('Shared')
    prefs.get_by_label('Public address').fill('three.example.test?private=1')
    prefs.get_by_text('Save',exact=True).click()
    assert not writes
    prefs.get_by_label('Public address').fill('three.example.test')
    prefs.get_by_text('Save',exact=True).click();prefs.wait_for(state='hidden')
    assert len(writes)==1 and 'three.example.test' in writes[0] and 'one.example.test' not in writes[0]
    page.set_viewport_size({'width':360,'height':800})
    loc('#web-icon').tap()
    win.locator('.web-link button').first.tap()
    frame.locator('input').wait_for()
    assert win.evaluate('e=>e.scrollWidth<=e.clientWidth')
    win.locator('.window-control').tap()
    assert win.locator('iframe').count()==1
    page.evaluate("async()=>{(await import('./drive.js?v=0.31.58')).disconnect()}")
    loc('body.drive-locked').wait_for()
    assert not loc('.web-window,.web-prefs,[data-window^=web-window]').count() and not errors,errors
    page.unroute('**/app.js?v=*')
    page.reload()
    loc('#drive-dialog').wait_for()
    assert not loc('#web-icon,#web-preferences').count() and not errors,errors
    browser.close()
print('PASS: toolbar, sandbox, tabs, drag, bookmarks, windows, snap, mobile, lock')
