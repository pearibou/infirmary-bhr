"""Synthetic chart, demographics, printable letterhead and logout checks."""
import json,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_helpers import open_bhr,prepare_test_page,unlock_test_drive
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    context=browser.new_context(viewport={'width':1440,'height':1000},service_workers='block');page=context.new_page();prepare_test_page(page)
    errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
    def person(id,last,deceased=False):return {'id':id,'name':'Synthetic '+last,'firstName':'Synthetic','middleName':'M','lastName':last,'preferredName':'Synthetic '+last,'info':'','notes':[],'deceased':deceased,'updatedAt':'2026-01-01T00:00:00Z',**({'photo':{'fileId':'synthetic-portrait','folderId':'root'}} if id=='a' else {})}
    seed={'version':1,'people':[person('z','Zulu'),person('dead','Aardvark',True),person('a','Alpha')]}
    seed['people'][2]['birthDate']={'month':'1','day':'1','year':'1955'}
    page.add_init_script("if(!localStorage.getItem('infirmary.directory.v1'))localStorage.setItem('infirmary.directory.v1',"+json.dumps(json.dumps(seed))+");")
    page.route('https://www.googleapis.com/drive/v3/files/synthetic-portrait?*',lambda route:route.fulfill(content_type='image/png',body=Path('icons/icon-512.png').read_bytes()))
    source=context.new_page()
    source.set_content('<p>Synthetic code status supporting page one</p><p style="break-before:page">Synthetic supporting page two</p>')
    supporting_pdf=source.pdf(format='Letter')
    source.close()
    def folder_list(route):
        if 'bhrResidentFolder' in route.request.url:route.fulfill(json={'files':[]})
        else:route.fallback()
    def folder_create(route):
        if route.request.method=='POST' and 'bhrResidentFolder' in (route.request.post_data or ''):
            route.fulfill(json={'id':'synthetic-resident-folder',**route.request.post_data_json})
        else:route.fallback()
    directory=[seed]
    page.route('https://www.googleapis.com/drive/v3/files/root?*',lambda route:route.fulfill(json={'id':'root','name':'Infirmary-BHR','appProperties':{'bhrWorkspace':'1'},'mimeType':'application/vnd.google-apps.folder','capabilities':{'canAddChildren':True}}))
    page.route('https://www.googleapis.com/drive/v3/files?*',lambda route:route.fulfill(json={'files':[] if 'Medication Lists' in route.request.url or 'BHR_event_log' in route.request.url or 'bhrDesktop' in route.request.url else [{'id':'__test-bootstrap'}]}))
    page.route('https://www.googleapis.com/drive/v3/files/__test-bootstrap?*',lambda route:route.fulfill(json=directory[0]))
    def write(route):
        directory[0]=route.request.post_data_json;route.fulfill(json={'id':'__test-bootstrap'})
    page.route('https://www.googleapis.com/upload/drive/v3/files/__test-bootstrap?*',write)
    page.goto('http://127.0.0.1:8000');unlock_test_drive(page)
    page.route('https://www.googleapis.com/drive/v3/files?*',folder_list)
    page.route('https://www.googleapis.com/drive/v3/files?*',folder_create)
    page.route('https://www.googleapis.com/drive/v3/files/synthetic-resident-folder?*',lambda route:route.fulfill(json={'id':'synthetic-resident-folder','mimeType':'application/vnd.google-apps.folder','capabilities':{'canAddChildren':True}}))
    uploads=[]
    def upload_start(route):
        uploads.append(route.request.post_data_json['name'])
        assert route.request.post_data_json['parents']==['synthetic-resident-folder']
        route.fulfill(status=200,headers={'Location':'https://www.googleapis.com/upload/drive/v3/files/synthetic-status-upload','Access-Control-Expose-Headers':'Location'})
    page.route('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable*',upload_start)
    page.route('https://www.googleapis.com/upload/drive/v3/files/synthetic-status-upload',lambda route:route.fulfill(json={'id':'synthetic-code-status' if uploads[-1]=='synthetic-orders.pdf' else uploads[-1].split('.')[0]}))
    page.route('https://www.googleapis.com/drive/v3/files/synthetic-code-status?*',lambda route:route.fulfill(content_type='application/pdf',body=supporting_pdf))
    open_bhr(page);assert page.locator('.person.selected strong').inner_text()=='Synthetic Alpha'
    page.locator('#detail .record-pencil').click();assert page.locator('#person-basic-fields [name=dem-sex]').is_visible();page.get_by_label('Sex',exact=True).fill('Custom entry');page.locator('#person-additional-tab').click()
    assert page.locator('#person-additional-fields').is_visible() and page.locator('#person-basic-fields').is_hidden()
    page.get_by_label('Primary care provider',exact=True).fill('Synthetic PCP');page.get_by_label('Patient e-mail address',exact=True).fill('synthetic@example.invalid');page.get_by_label('Primary language',exact=True).fill('Synthetic language');page.get_by_label('Religion',exact=True).fill('Synthetic religion');page.get_by_label('Originally from',exact=True).fill('Synthetic origin');page.get_by_label('Patient address',exact=True).fill('Synthetic private address\nSecond line');page.get_by_label('Main Phone',exact=True).fill('555 0100');page.get_by_label('Cell phone number',exact=True).fill('555 0101');page.get_by_label('Preferred pharmacy',exact=True).fill('Synthetic pharmacy');page.get_by_label('Pharmacy address',exact=True).fill('Synthetic pharmacy address\nSecond pharmacy line');page.get_by_label('Pharmacy phone number',exact=True).fill('555 0103');page.get_by_label('Pharmacy fax number',exact=True).fill('555 0104')
    assert page.locator('#dem-sex-options option').evaluate_all('(items)=>items.map(item=>item.value)')==['Male','Female']
    page.get_by_label('Code status',exact=True).fill('Synthetic custom status')
    with page.expect_file_chooser() as attachment:
        page.locator('#code-status-attach').click()
        page.locator('.attachment-popup [data-device]').click()
    attachment.value.set_files([{'name':'synthetic-orders.pdf','mimeType':'application/pdf','buffer':supporting_pdf},
                                {'name':'proxy.png','mimeType':'image/png','buffer':Path('icons/icon-512.png').read_bytes()}])
    page.route('https://www.googleapis.com/drive/v3/files/proxy?*',lambda route:route.fulfill(content_type='image/png',body=Path('icons/icon-512.png').read_bytes()))
    assert page.locator('#code-status-file-name li').count()==2
    page.get_by_label('Secondary Phone',exact=True).fill('555 0199')
    page.get_by_label('Main Phone type',exact=True).fill('cell')
    page.get_by_label('Secondary Phone type',exact=True).fill('office')
    ssn=page.get_by_label('Social Security Number',exact=True)
    ssn.press_sequentially('000000000')
    assert ssn.input_value()=='000-00-0000'
    page.get_by_label('Race/ethnicity',exact=True).fill('Synthetic ethnicity');page.get_by_label('Nationality',exact=True).fill('Synthetic nationality')
    page.locator('#dem-add-contacts').click();contact=page.locator('#dem-contacts fieldset').first;contact.get_by_label('Name',exact=True).fill('Synthetic contact');contact.get_by_label('Relationship to patient').fill('Sibling');contact.get_by_label('Phone number',exact=True).fill('555 0102');contact.get_by_label('Emergency contact',exact=True).check()
    page.locator('#dem-add-contacts').click();page.locator('#dem-contacts fieldset').last.get_by_label('Name',exact=True).fill('Synthetic second contact')
    page.locator('#dem-add-policies').click();policy=page.locator('#dem-policies fieldset');policy.get_by_label('Insurance company',exact=True).fill('Synthetic insurer');policy.get_by_label('Policy / member number',exact=True).fill('Synthetic policy number')
    assert page.locator('[name=dem-pharmacyPhoneType],#dem-policies [name=phoneType]').count()==0
    card={'name':'front.png','mimeType':'image/png','buffer':Path('icons/icon-512.png').read_bytes()}
    with page.expect_file_chooser() as chooser:
        policy.get_by_text('Attach documents…').click()
        page.locator('.attachment-popup [data-device]').click()
    chooser.value.set_files([card,{**card,'name':'back.png'}])
    page.locator('#dem-add-policies').click()
    policy.last.get_by_text('Attach documents…').click()
    page.locator('.attachment-popup input[type=file]').set_input_files({'name':'letter.txt','mimeType':'text/plain','buffer':b'Synthetic'})
    assert policy.first.locator('li').count()==2
    page.locator('#person-submit').click();page.wait_for_function("!document.querySelector('#person-dialog').open || (!document.querySelector('#person-submit').disabled && document.querySelector('#person-error').textContent)")
    assert not page.locator("#person-dialog").is_visible(),page.locator("#person-error").inner_text()
    saved=page.evaluate("JSON.parse(localStorage.getItem('infirmary.directory.v1')).people.find(p=>p.id==='a').demographics")
    assert [d['fileId'] for d in saved['policies'][0]['documents']]==['front','back']
    assert saved['policies'][1]['documents']==[{'fileId':'letter','name':'letter.txt'}]
    assert saved['advanceCareDocuments']==[dict(fileId='proxy',name='proxy.png')]
    assert saved['codeStatus']=='Synthetic custom status' and saved['codeStatusDocument']['fileId']=='synthetic-code-status'
    assert saved['homePhone']=='555 0100' and saved['secondaryPhone']=='555 0199'
    assert saved['sex']=='Custom entry' and saved['ssn']=='000-00-0000'
    assert page.locator('#detail .age').inner_text()=='71 y.o. Custom entry.'
    assert page.locator('#detail .age + .code-status').inner_text()=='Code status: Synthetic custom status'
    assert '000-00-0000' not in page.locator('#detail').inner_text()
    assert '000-00-0000' not in page.evaluate("JSON.stringify(JSON.parse(localStorage.getItem('infirmary.directory.v1')).eventLog)")
    assert saved['raceEthnicity']=='Synthetic ethnicity' and saved['nationality']=='Synthetic nationality'
    assert saved['primaryCareProvider']=='Synthetic PCP' and saved['email']=='synthetic@example.invalid'
    assert saved['pharmacyFax']=='555 0104' and saved['pharmacyAddress']=='Synthetic pharmacy address\nSecond pharmacy line'
    assert saved['contacts'][0]['emergency'] is True and len(saved['contacts'])==2 and saved['policies'][0]['policyNumber']=='Synthetic policy number'
    page.get_by_role('button',name='Demographics',exact=True).click();assert 'Synthetic private address' in page.locator('#demographics-content').inner_text();assert '000-00-0000' in page.locator('#demographics-content').inner_text()
    assert page.locator('.insurance-links').first.locator('button').all_text_contents()==['front.png','back.png']
    assert page.locator('.insurance-links').last.inner_text()=='letter.txt'
    page.route('https://www.googleapis.com/drive/v3/files/front?*',lambda route:route.fulfill(content_type='image/png',body=card['buffer']))
    page.get_by_role('button',name='front.png',exact=True).click()
    page.locator('#viewer-rotate').wait_for()
    page.locator('#viewer [data-close]').click()
    pending=[];page.route('**/icons/icon-512.png',lambda route:pending.append(route));page.locator('#demographics-print').click()
    page.wait_for_function("document.querySelector('#bhr-print-frame')?.contentDocument?.body?.textContent.includes('Synthetic private address')")
    identity=page.frame_locator('#bhr-print-frame').locator('.identity p').all_text_contents()
    dob_index=next(i for i,text in enumerate(identity) if text.startswith('Date of birth:'))
    assert identity[dob_index+1:dob_index+4]==['71 y.o. Custom entry','Code status: Synthetic custom status','Allergies: Not recorded']
    page.evaluate("()=>{window.printCalls=0;document.querySelector('#bhr-print-frame').contentWindow.print=()=>{window.printCalls++};}")
    page.wait_for_timeout(100);assert pending;pending.pop().fulfill(content_type='image/png',body=Path('icons/icon-512.png').read_bytes())
    page.wait_for_function('window.printCalls===1');frame=page.frame_locator('#bhr-print-frame');assert frame.locator('h1').inner_text()=='Brother Health Records';assert 'Synthetic policy number' in frame.locator('body').inner_text()
    assert all(name not in frame.locator('body').inner_text() for name in ['front.png','back.png','letter.txt','Insurance documents'])
    assert frame.locator('.fields').first.locator('dt').all_text_contents()==['Sex:','Social Security Number:','Primary language:','Originally from:','Religion:','Race/ethnicity:','Nationality:','Patient address:','Main Phone:','Secondary Phone:','Cell phone number:','E-mail address:','Primary care provider:','Supporting document:','Supporting document:']
    assert frame.get_by_text('555 0100 (cell)',exact=True).count()==1
    assert frame.get_by_text('555 0199 (office)',exact=True).count()==1
    assert frame.get_by_role('heading',name='Additional information',exact=True).count()==0
    assert frame.get_by_text('Code status: Synthetic custom status',exact=True).count()==1
    assert '000-00-0000' in frame.locator('body').inner_text()
    assert frame.locator('thead tr').count()==1 and frame.locator('.fields dd').filter(has_text='Synthetic private address').count()==1
    assert page.locator('body > img[src*="abbey-letterhead"]').count()==0
    assert frame.locator('.profile-photo').count()==1
    canvases=frame.locator('.code-status-print-page canvas')
    assert canvases.count()==3
    assert canvases.evaluate_all("(pages)=>pages.every(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((value,i)=>i%4===0&&value<64))")
    photo_url=frame.locator('.profile-photo').get_attribute('src')
    page.evaluate("window.revoked=[];const revoke=URL.revokeObjectURL.bind(URL);URL.revokeObjectURL=url=>{window.revoked.push(url);revoke(url)}")
    preview=page.context.new_page();preview.set_viewport_size({'width':816,'height':1056});preview.route('**/print-preview-test',lambda route:route.fulfill(body='<!doctype html><html><body></body></html>',content_type='text/html'));preview.goto('http://127.0.0.1:8000/print-preview-test');preview.set_content(page.locator('#bhr-print-frame').evaluate('frame=>frame.contentDocument.documentElement.outerHTML'));preview.locator('header img').evaluate('image=>image.decode()');preview.locator('.profile-photo').evaluate('image=>image.decode()');preview.screenshot(path='/tmp/bhr-demographics-print.png');preview.pdf(path='/tmp/bhr-demographics-print.pdf',format='Letter',display_header_footer=True);preview.close();assert 'Pages:           4' in subprocess.check_output(['pdfinfo','/tmp/bhr-demographics-print.pdf'],text=True)
    page.evaluate("document.querySelector('#bhr-print-frame').contentWindow.dispatchEvent(new Event('afterprint'))")
    assert page.locator('#bhr-print-frame').count()==0 and photo_url in page.evaluate('window.revoked')
    page.locator('#demographics-dialog [data-close]').click();page.locator('#detail .record-pencil').click();page.locator('#person-additional-tab').click();assert page.get_by_label('Sex',exact=True).input_value()=='Custom entry';assert page.get_by_label('Primary language',exact=True).input_value()=='Synthetic language';assert policy.first.locator('li').count()==2
    page.get_by_role('button',name='Detach proxy.png').click()
    policy.first.get_by_role('button',name='Detach back.png').click()
    page.locator('#person-submit').click()
    page.locator('#person-dialog').wait_for(state='hidden')
    assert uploads==['synthetic-orders.pdf','proxy.png','front.png','back.png','letter.txt']
    assert page.evaluate("JSON.parse(localStorage.getItem('infirmary.directory.v1')).people.find(p=>p.id==='a').demographics.policies[0].documents.length")==1
    page.set_viewport_size({'width':390,'height':844});page.wait_for_selector('html[data-interface=mobile]')
    if page.locator('.directory').is_visible():page.locator('.directory .person.selected').click()
    page.get_by_role('button',name='Demographics',exact=True).click();assert page.locator('#demographics-dialog').evaluate('d=>d.scrollWidth<=d.clientWidth')
    contacts=page.locator('#demographics-content .authorized-person')
    assert contacts.count()==2 and contacts.first.evaluate("c=>getComputedStyle(c).backgroundColor==='rgb(255, 255, 255)'")
    assert contacts.first.locator('span').all_text_contents()==['Name: Synthetic contact','Relationship: Sibling','Phone: 555 0102','Emergency contact: Yes']
    assert contacts.first.evaluate("c=>Array.from(c.children).every((s,i)=>!i||s.offsetTop>=s.previousElementSibling.offsetTop+s.previousElementSibling.offsetHeight)")
    page.locator('#demographics-dialog [data-close]').click()
    page.locator('#directory-back').click()
    page.locator('.person strong').filter(has_text='Synthetic Zulu').click()
    assert page.locator('#detail .code-status').count()==0
    page.get_by_role('button',name='Demographics',exact=True).click()
    text=page.locator('#demographics-content').inner_text()
    assert 'Secondary Phone' not in text and 'Cell phone number' not in text
    assert 'Main Phone' in text and 'Not Recorded' in text
    page.locator('#demographics-dialog [data-close]').click()
    page.locator('#logout-power').click();page.locator('#confirm-logout').click();page.wait_for_function("document.body.classList.contains('drive-locked')")
    assert 'Synthetic private address' not in page.locator('body').text_content();assert page.locator('#dem-contacts').inner_text()=='';assert page.get_by_label('Primary language',exact=True).input_value()=='';assert page.get_by_label('Social Security Number',exact=True).input_value()=='';assert page.locator('#bhr-print-frame').count()==0
    page.route('https://www.googleapis.com/drive/v3/files?*staff_profile_*',lambda route:route.fulfill(json={'files':[{'id':'synthetic-staff-profile'}]}))
    page.route('https://www.googleapis.com/drive/v3/files/synthetic-staff-profile?*',lambda route:route.fulfill(json={'version':1,'issuer':'https://accounts.google.com','subject':'synthetic-staff','displayName':'Synthetic Staff'}))
    page.locator('#google-connect').click();page.locator('#use-drive-root').click();page.wait_for_function("!document.body.classList.contains('drive-locked')")
    open_bhr(page);assert page.locator('.person.selected strong').inner_text()=='Synthetic Alpha'
    assert directory[0]['people'][2]['demographics']['language']=='Synthetic language'
    assert not errors,errors
    browser.close()
print('PASS: deterministic initial chart; additional information tabs; structured contacts/policies save and reload; demographics; print-only letterhead; standard print invocation; mobile; logout cleanup')
