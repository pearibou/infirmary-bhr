"""Synthetic expense archive and keyboard workflow."""
import json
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
    files={};fail=[True]
    def drive(route):
        request=route.request
        url=urlparse(request.url)
        params=parse_qs(url.query)
        if url.path.endswith('/files') and request.method=='GET':
            route.fulfill(json={'files':[item[0] for item in files.values()] if 'bhrExpense' in params.get('q',[''])[0] else []})
        elif 'uploadType' in params and 'bhrExpense' in (request.post_data or ''):
            boundary=request.headers['content-type'].split('boundary=')[1]
            parts=request.post_data.split('--'+boundary)
            metadata=json.loads(parts[1].split('\r\n\r\n',1)[1])
            report=json.loads(parts[2].split('\r\n\r\n',1)[1])
            id='expense-test-1'
            file={**(files[id][0] if id in files else {}),**metadata,'id':id,'modifiedTime':'2026-12-09T12:00:00Z'}
            assert file['parents']==['root']
            files[id]=(file,report)
            if fail and fail.pop():
                route.fulfill(status=503,body='Synthetic interrupted response')
                return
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
    loc=page.locator
    page.set_default_timeout(7000)
    loc('#app-menu-toggle').click();loc('#advanced-open').click();loc('#expense-open').click()
    loc('#expense-new').click()
    form=loc('#expense-form')
    def field(name):return form.locator('[name='+name+']')
    assert field('submitted').input_value()
    field('author').fill('Synthetic Author');field('department').fill('Testing')
    categories=field('category').evaluate('input=>Array.from(input.list.options,o=>o.value)')
    assert {'Travel','Medical expenses','Medical supplies','Hospitality'}<=set(categories)
    def add(date,amount,category):
        for key,value in zip(['date','business','description','category','amount'],[date,'Example','Paper',category,amount]):
            field(key).fill(value)
        field('amount').press('Enter')
        assert field('date').evaluate('e=>e===document.activeElement')
    add('2026-07-02','10.10','Medical supplies');add('2026-05-01','0.20','Custom category')
    assert loc('#expense-view tbody tr').first.inner_text().startswith('05/01/2026')
    assert '$10.30' in loc('.expense-total').inner_text()
    assert loc('#expense-line').evaluate('el=>getComputedStyle(el).borderTopStyle')=='solid'
    assert loc('#expense-line input').evaluate_all('nodes=>new Set(nodes.map(n=>n.offsetTop)).size===1'),loc('#expense-line input').evaluate_all('nodes=>nodes.map(n=>n.getBoundingClientRect().toJSON())')
    loc('#expense-save').click()
    loc('#expense-status').filter(has_text='draft is still open').wait_for()
    assert '$10.30' in loc('.expense-total').inner_text()
    loc('#expense-save').click()
    loc('#expense-status').filter(has_text='Report saved').wait_for()
    loc('#expense-refresh').click();loc('#expense-archive button').click()
    page.evaluate("""()=>{const add=Element.prototype.append;window.printed=0;Element.prototype.append=function(...nodes){
        add.apply(this,nodes);for(const n of nodes)if(n.id==='bhr-print-frame')n.contentWindow.print=()=>window.printed++;
    }}""")
    loc('#expense-print').click();page.wait_for_function('window.printed===1')
    paper=page.frame_locator('#bhr-print-frame')
    text=paper.locator('body').inner_text()
    assert all(s in text for s in ['Synthetic Infirmary','Synthetic Author','Beginning date','Ending date','05/01/2026','07/02/2026','$10.30']) and 'Notes' not in text,text
    assert 'Medical supplies' in text and 'Custom category' in text
    assert paper.locator('.expense-signature').count()==1
    assert paper.locator('.fields').evaluate('''dl=>{
        const [author,department,submission,start,end]=[...dl.querySelectorAll('dt')].map(d=>d.getBoundingClientRect());
        return start.x>submission.right && start.x===end.x && start.y===author.y && end.y===department.y;
    }''')
    assert paper.locator('tbody tr').last.evaluate('el=>getComputedStyle(el).backgroundColor')=='rgb(238, 238, 238)'
    loc('#expense-edit').click()
    loc('#expense-view button').first.click()
    assert field('category').input_value()=='Custom category'
    field('description').fill('Synthetic long purchase description '*12)
    field('amount').fill('1.21');loc('#expense-add').click()
    loc('#expense-notes').fill('Synthetic note');loc('#expense-save').click()
    loc('#expense-status').filter(has_text='Report saved').wait_for()
    assert '$11.31' in loc('.expense-total').inner_text()
    loc('#expense-signature').uncheck()
    loc('#expense-print').click();page.wait_for_function('window.printed===2')
    assert not paper.locator('.expense-signature').count()
    assert 'Synthetic note' in paper.locator('body').inner_text()
    check_mobile_view(page,'#expense-dialog','#expense-paper')
    loc('#expense-edit').click()
    files['expense-test-1'][0]['modifiedTime']='2026-12-11T00:00:00Z'
    loc('#expense-notes').fill('Conflicting draft')
    loc('#expense-save').click()
    loc('#expense-status').filter(has_text='changed in Drive').wait_for()
    assert files['expense-test-1'][1]['notes']=='Synthetic note'
    loc('#expense-discard').click();loc('#expense-yes').click()
    loc('#expense-archive button').click()
    loc('#expense-delete').click();loc('#expense-yes').click()
    loc('#expense-empty').wait_for()
    assert not files and not errors,errors
    browser.close()
print('PASS: expenses entry, ordering, totals, save, print, edit, mobile and deletion')
