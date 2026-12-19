"""Synthetic archive, no patient or live Drive data."""
import json
from datetime import datetime, timedelta
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_helpers import prepare_test_page, unlock_test_drive

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(has_touch=True,viewport={'width':1360,'height':900},service_workers='block',timezone_id='UTC')
    page.set_default_timeout(8000)
    prepare_test_page(page)
    errors=[];downloads=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    notes=[dict(id=str(i),text='Observation '+str(i),createdAt=(datetime(2025,1,1,12)+timedelta(days=i)).isoformat()+'Z') for i in range(300)]
    notes[0].update(text='Original '+'detail '*80+'needle',attachments=[
        dict(id='archivephoto',name='Hidden.png',mimeType='image/png'),
        dict(id='archivetext',name='Hidden.txt',mimeType='text/plain')])
    notes[-1].update(authorName='Synthetic Staff',authorId='synthetic-staff')
    people=[dict(id='p'+str(n),name='Resident '+str(n),info='',updatedAt='2026-01-01T00:00:00Z',notes=notes[-n:] if n else []) for n in [0,10,11,300]]
    seed=json.dumps(dict(version=1,people=people))
    page.add_init_script("if(window===top)localStorage.setItem('infirmary.directory.v1',"+json.dumps(seed)+");")
    page.goto('http://127.0.0.1:8000')
    unlock_test_drive(page)
    page.route('https://www.googleapis.com/drive/v3/files/*?fields=*',lambda route:route.fulfill(json={'id':'root','name':'Infirmary-BHR','appProperties':{'bhrWorkspace':'1'},'mimeType':'application/vnd.google-apps.folder','capabilities':{'canAddChildren':True}}))
    page.route('https://www.googleapis.com/drive/v3/files?*',lambda route:route.fulfill(json={'files':[] if 'BHR_event_log.txt' in route.request.url or 'staff_profile_' in route.request.url else [{'id':'__test-bootstrap'}]}))
    page.route('https://www.googleapis.com/drive/v3/files/__test-bootstrap?*',lambda route:route.fulfill(json=json.loads(seed)))
    page.route('https://www.googleapis.com/upload/drive/v3/files/__test-bootstrap?*',lambda route:route.fulfill(json={'id':'__test-bootstrap'}))
    def photo(route):
        downloads.append(route.request.url)
        route.fulfill(content_type='image/png',body=Path('icons/icon-192.png').read_bytes())
    page.route('**/files/archive*',photo)
    loc=page.locator
    for n in [0,10,11,300]:
        loc(f'#people [data-person-id=p{n}]').click()
        assert loc('.notes .note').count()==min(n,10)
        expected='Go to archive…' if n<10 else 'View more quick notes…'
        assert loc('.quick-more').inner_text().startswith(expected)
        if n<=10:
            loc('.quick-more button').click()
            assert loc('.archive-row').count()==n
            loc('#quick-archive [data-close]').click()
        if n>10:assert loc('.quick-more').inner_text().endswith(f'({n-10})')
    loc('.quick-more button').click()
    rows=loc('.archive-row')
    assert rows.count()==300 and 'Observation 299' in rows.first.inner_text()
    assert 'Synthetic Staff' in rows.first.inner_text() and 'Not recorded' in rows.last.inner_text()
    assert rows.last.evaluate('''row=>{
        const headers=[...document.querySelectorAll('.archive-head > *')];
        const cells=[...row.querySelector('.archive-grid').children].slice(2);
        const center=el=>el.getBoundingClientRect().left+el.offsetWidth/2;
        return headers.every((h,i)=>getComputedStyle(h).textAlign==='center' &&
            Math.abs(center(h)-center(cells[i]))<1 && h.scrollWidth<=h.clientWidth)
            && getComputedStyle(cells[1]).textAlign==='center'
            && cells[1].offsetWidth<=72 && cells[2].offsetWidth>cells[1].offsetWidth;
    }''')
    rows.first.locator('input').check()
    rows.first.locator('button').click()
    rows.first.locator('.note-pencil').click()
    loc('#note-edit-text').fill('Corrected observation')
    loc('#note-edit-form button[type=submit]').click()
    loc('#note-dialog').wait_for(state='hidden')
    assert 'Corrected observation' in rows.first.inner_text() and 'Corrected observation' in loc('.notes').inner_text()
    loc('#archive-search').fill('NEEDLE')
    loc('#archive-from').fill('2025-01-01')
    loc('#archive-to').fill('2025-01-01')
    assert loc('.archive-row:visible').count()==1 and '1 hidden' in loc('#archive-status').inner_text()
    assert not downloads and not loc('#archive-list .attachment-thumb').count()
    rows.last.locator('input').check()
    rows.last.locator('button').click()
    loc('#archive-list canvas').wait_for()
    assert len(downloads)==1 and 'archivephoto' in downloads[0]
    loc('#archive-clear').click()
    loc('#archive-sort').click()
    assert loc('#archive-list .note').count()==2 and rows.first.locator('input').is_checked()
    loc('#archive-collapse').click()
    assert not loc('#archive-list .note').count()
    page.evaluate("""()=>{const add=Element.prototype.append;window.printed=0;Element.prototype.append=function(...nodes){
        add.apply(this,nodes);for(const n of nodes)if(n.id==='bhr-print-frame')n.contentWindow.print=()=>window.printed++;
    }}""")
    paper=page.frame_locator('#bhr-print-frame')
    for i in (1,2):
        if i==2:loc('#archive-include').uncheck()
        loc('#archive-print').click()
        page.wait_for_function(f'window.printed==={i}')
        text=paper.locator('body').inner_text()
        assert 'needle' in text and 'Corrected observation' in text and 'Hidden.png' not in text
        assert paper.locator('canvas').count()==2-i
    loc('#quick-archive .window-control').click()
    loc('#people [data-person-id=p0]').click()
    loc('#window-dock [data-window=quick-archive]').click()
    assert 'Resident 300' in loc('#archive-title').inner_text()
    page.set_viewport_size({'width':375,'height':812})
    rows.first.locator('button').tap()
    loc('#archive-list canvas').wait_for()
    assert loc('#quick-archive').evaluate('el=>el.scrollWidth<=el.clientWidth && el.scrollHeight<=el.clientHeight')
    assert loc('#archive-list').evaluate('el=>el.scrollWidth<=el.clientWidth && el.scrollHeight>el.clientHeight')
    loc('#archive-collapse').tap()
    for width,height in [(320,640),(740,360)]:
        page.set_viewport_size(dict(width=width,height=height))
        for selector in ['#quick-archive','#archive-list']:
            size=loc(selector).evaluate('el=>[el.clientWidth,el.scrollWidth,el.clientHeight]')
            assert size[0]>=size[1]-1 and size[2]>=100,(width,selector,size)
    page.set_viewport_size(dict(width=375,height=812))
    loc('#logout-power').tap()
    loc('#confirm-logout').tap()
    loc('body.drive-locked').wait_for()
    assert not rows.count() and not errors,errors
    browser.close()
print('PASS: Quick Note Archive on desktop and mobile')
