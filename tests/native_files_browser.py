"""Exercise native apps and read-only copies through a synthetic linked folder."""
import json
from urllib.parse import urlparse,parse_qs
from playwright.sync_api import sync_playwright
from browser_helpers import prepare_test_page,unlock_test_drive

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(service_workers='block')
    page.set_default_timeout(6000)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    prepare_test_page(page)
    stamp='2026-01-01T00:00:00Z'
    seed=dict(version=1,people=[dict(id='test',name='Synthetic',info='',notes=[],updatedAt=stamp,driveFolders=[dict(id='root',name='Test folder')])])
    page.add_init_script("if(window===top)localStorage.setItem('infirmary.directory.v1',"+json.dumps(json.dumps(seed))+");")
    page.goto('http://127.0.0.1:8000')
    unlock_test_drive(page)
    loc=page.locator
    loc('#app-menu-toggle').click()
    loc('#about-open').click()
    assert loc('.about-brand img').evaluate("""e=>{
        const b=e.getBoundingClientRect(),p=e.parentElement.getBoundingClientRect();
        return Math.abs(b.left+b.width*14/32-p.left-p.width/2)<1;
    }""")
    loc('#about-dialog [data-close]').click()
    payload=page.evaluate("""async()=>{
      const user={name:'Synthetic Staff',id:'test-staff'};
      const calendar=(await import('./calendar-model.js?v=0.31.12')).newCalendar(user);
      const rundown=(await import('./rundown-model.js?v=0.31.1')).newRundown(user);
      return {calendar:{...calendar,title:'Test calendar'},rundown:{...rundown,title:'Test rundown'}};
    }""")
    payload['note']=dict(kind='bhr-rich-note',version=1,authorId='test-staff',authorName='Synthetic Staff',noteAt=stamp,createdAt=stamp,updatedAt=stamp,html='<b>Test note</b><script>window.bad=true</script>')
    payload['fax']=dict(kind='bhr-fax-cover',version=1,id='fax',sender={},recipient={},dateTime='2026-01-01T12:00',pages='2',subject='Test fax',message='Hello')
    marks=dict(note=dict(bhrDesktop='1',kind='note',authorId='test-staff'),calendar=dict(bhrCalendar='1',calendarId=payload['calendar']['id']),rundown=dict(bhrRundown='1',rundownId=payload['rundown']['id']),fax=dict(bhrFaxCover='1',faxId='fax'))
    for key in marks:payload[key+'-copy']=payload[key]
    payload['other']=dict(kind='bhr-rich-note',html='<img src=x onerror=alert(1)>')
    files={key:dict(id=key,name=key if key=='note' else key+'.json',mimeType='application/json',parents=['root'],appProperties=marks.get(key,{}),modifiedTime=stamp) for key in payload}
    def drive(route):
        u=urlparse(route.request.url)
        key=u.path.split('/')[-1]
        params=parse_qs(u.query)
        if key=='files' and 'webViewLink' in params.get('fields',[''])[0]:
            assert 'appProperties' in params['fields'][0]
            route.fulfill(json=dict(files=list(files.values())))
        elif key in files:route.fulfill(json=payload[key] if 'alt' in params else files[key])
        elif key=='files':route.fulfill(json=dict(files=[]))
        else:route.fulfill(status=404)
    page.route('https://www.googleapis.com/drive/v3/files**',drive)
    loc('.folder-link').click()
    def choose(key):
        loc('#drive-list').get_by_text(files[key]['name'],exact=True).click()
    for key,app,area in [('note','rich-note','#rich-note-body'),('calendar','calendar','#calendar-reading'),('rundown','rundown','#rundown-reader'),('fax','fax','#fax-reader')]:
        choose(key)
        loc(area).get_by_text('Test '+key,exact=True).first.wait_for()
        assert loc('#viewer').is_hidden()
        loc('#'+app+'-dialog [data-close]').last.click()
        choose(key+'-copy')
        preview=page.frame_locator('#viewer iframe')
        preview.locator('article').get_by_text('Test '+key,exact=True).first.wait_for()
        assert preview.locator('script').count()==0
        loc('#viewer [data-close]').click()
    choose('other')
    assert 'onerror' in preview.locator('pre').inner_text() and not preview.locator('img').count()
    assert not errors,errors
    browser.close()
print('PASS: About alignment, native readers, formatted copies and literal fallback')
