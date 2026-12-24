"""Same-tab recovery with synthetic Google accounts, workspace and editor data."""
import json
from playwright.sync_api import sync_playwright
from browser_helpers import prepare_test_page,unlock_test_drive

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(viewport=dict(width=1400,height=960),service_workers='block')
    prepare_test_page(page)
    page.set_default_timeout(7000)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    people=[dict(id=k,name='Resident '+k,info='',updatedAt='2026-01-01T00:00:00Z',notes=[]) for k in ['A','B']]
    seed=json.dumps(dict(version=1,people=people))
    page.add_init_script("if(window===top)localStorage.setItem('infirmary.directory.v1',"+json.dumps(seed)+");")
    page.goto('http://127.0.0.1:8000')
    unlock_test_drive(page,open_records=False)
    loc=page.locator
    user=['synthetic-staff'];denied=[False]
    page.route('**/oauth2/v3/userinfo',lambda r:r.fulfill(json={'sub':user[0],'name':'Synthetic Staff'}))
    page.route('**/drive/v3/files/root?*',lambda r:r.fulfill(status=403,json={'error':{'message':'Access denied'}}) if denied[0] else r.fulfill(json={'id':'root','name':'Infirmary-BHR','appProperties':{'bhrWorkspace':'1'},'mimeType':'application/vnd.google-apps.folder','capabilities':{'canAddChildren':True}}))
    page.route('**/drive/v3/files?*',lambda r:r.fulfill(json={'files':[{'id':'directory'}] if 'people_directory' in r.request.url else []}) if r.request.method=='GET' else r.fulfill(json={'id':'profile'}))
    page.route('**/drive/v3/files/directory?*',lambda r:r.fulfill(json={'version':1,'people':[]} if r.request.method=='GET' else {'id':'directory'}))
    def reconnect():
        loc('#google-connect').click()
        loc('#staff-profile-panel').wait_for()
        loc('#save-staff-profile').click()
        loc('#drive-dialog').wait_for(state='hidden')
    def expire(timeout=False):
        if timeout:
            page.evaluate("()=>{const now=Date.now;Date.now=()=>now()+3600001}")
        else:page.evaluate("async()=>{(await import('./drive.js?v=0.31.58')).disconnect()}")
        loc('#resume-message').wait_for()
        assert not loc('.calendar-appointment,.rundown-text').count()
        assert loc('#calendar-name').input_value()==loc('#rundown-name').input_value()==''
        assert 'Synthetic draft' not in page.evaluate('JSON.stringify(localStorage)+JSON.stringify(sessionStorage)')
    loc('#bhr-icon').dblclick()
    field=loc('.note-form input')
    for key in ('A','B'):
        loc('#people [data-person-id='+key+']').click()
        field.fill('Synthetic draft '+key)
    loc('.quick-links .attachment-add').click()
    loc('.attachment-popup:visible input[type=file]').set_input_files({'name':'draft.txt','mimeType':'text/plain','buffer':b'Synthetic'})
    field.focus()
    field.evaluate('e=>e.setSelectionRange(3,7)')
    expire(timeout=True)
    assert field.input_value()==''
    reconnect()
    assert field.input_value()=='Synthetic draft B'
    assert loc('.quick-links .attachment-thumb').count()==1
    assert field.evaluate('e=>[e.selectionStart,e.selectionEnd]')==[3,7]
    loc('#people [data-person-id=A]').click()
    assert field.input_value()=='Synthetic draft A'
    assert not loc('.quick-links .attachment-thumb').count()
    loc('#logout-power').click()
    assert loc('#logout-draft-warning').is_visible()
    loc('#logout-dialog [data-close]').click()
    loc('#close-main').click()
    loc('#calendar-maker-icon').dblclick()
    loc('#calendar-new').click()
    loc('#calendar-name').fill('Synthetic draft calendar')
    loc('#calendar-saturday').check()
    loc('.calendar-day button').first.click()
    row=loc('.calendar-appointment').first
    row.locator('[data-field=reason]').fill('Synthetic draft reason')
    row_id=row.get_attribute('data-id')
    loc('#calendar-dialog .window-control').click()
    loc('#rundown-icon').dblclick()
    loc('#rundown-new').click()
    loc('#rundown-person').fill('Synthetic draft guest')
    loc('#rundown-add-person').click()
    loc('#rundown-person').fill('Unfinished name')
    body=loc('.rundown-text').last
    body.evaluate("""e=>{e.innerHTML='<b>Synthetic draft</b> text';e.focus();getSelection().collapse(e.firstChild.firstChild,5);e.dispatchEvent(new Event('input'))}""")
    # A normal sync should not recreate either editor.
    page.evaluate("document.querySelector('#manual-sync').click()")
    page.wait_for_function("document.querySelector('#manual-sync').getAttribute('aria-busy')==='false'")
    assert body.evaluate('e=>document.activeElement===e && getSelection().anchorOffset===5')
    expire(timeout=True)
    page.evaluate('''()=>{const sdk=google.accounts.oauth2;window.oldClient=sdk.initTokenClient;
        sdk.initTokenClient=opts=>({requestAccessToken:()=>opts.error_callback({type:'popup_closed'})})}''')
    loc('#google-connect').click()
    loc('#drive-status').filter(has_text='Sign-in window closed').wait_for()
    assert loc('#resume-message').is_visible()
    page.evaluate('google.accounts.oauth2.initTokenClient=window.oldClient')
    user[0]='different-account'
    loc('#google-connect').click()
    loc('#drive-status').filter(has_text='original Google account').wait_for()
    assert not loc('.rundown-text').count()
    user[0]='synthetic-staff';denied[0]=True
    loc('#google-connect').click()
    loc('#drive-status').filter(has_text='Access denied').wait_for()
    assert not loc('.rundown-text').count()
    denied[0]=False
    loc('#disconnect').click()
    reconnect()
    assert field.input_value()=='Synthetic draft A'
    assert not loc('.quick-links .attachment-thumb').count()
    assert body.locator('b').inner_text()=='Synthetic draft'
    assert body.evaluate('e=>document.activeElement===e && getSelection().anchorOffset===5')
    assert loc('#rundown-person').input_value()=='Unfinished name'
    loc('#rundown-dialog .window-control').click()
    loc('#window-dock [data-window=calendar-dialog]').click()
    assert loc('#calendar-name').input_value()=='Synthetic draft calendar'
    assert row.get_attribute('data-id')==row_id and loc('#calendar-saturday').is_checked()
    reason=row.locator('[data-field=reason]')
    assert reason.input_value()=='Synthetic draft reason'
    reason.evaluate('e=>{e.focus();e.setSelectionRange(2,7)}')
    page.set_viewport_size({'width':390,'height':844})
    reason.evaluate('e=>{e.focus();e.setSelectionRange(2,7)}')
    expire();reconnect()
    assert reason.evaluate('e=>document.activeElement===e && e.selectionStart===2 && e.selectionEnd===7')
    # A rejected save must lock the workspace, retain the draft, and never auto-submit it.
    row.locator('[data-field=name]').fill('Synthetic appointment')
    writes=[]
    def reject_save(route):
        if 'bhrCalendar' in (route.request.post_data or ''):
            writes.append(route.request.method)
            route.fulfill(status=401,json={'error':{'message':'Expired'}})
        else:route.fallback()
    page.route('**/upload/drive/v3/files?*',reject_save)
    loc('#calendar-save').click()
    loc('#resume-message').wait_for()
    reconnect()
    assert writes==['POST'] and reason.input_value()=='Synthetic draft reason'
    assert row.get_attribute('data-id')==row_id
    loc('#calendar-dialog .window-control').click()
    loc('#logout-power').click()
    assert loc('#logout-draft-warning').is_visible()
    loc('#logout-dialog [data-close]').click()
    assert reason.input_value()=='Synthetic draft reason'
    denied[0]=True
    loc('#logout-power').click();loc('#confirm-logout').click()
    loc('#logout-status').filter(has_text='Logout did not finish').wait_for()
    loc('#logout-dialog [data-close]').click()
    assert reason.input_value()=='Synthetic draft reason'
    denied[0]=False
    loc('#logout-power').click();loc('#confirm-logout').click()
    loc('body.drive-locked').wait_for()
    assert loc('#resume-message').is_hidden() and not loc('.calendar-appointment,.rundown-text').count()
    assert not errors,errors
    browser.close()
print('PASS: account/workspace gates, per-person quick notes, calendar and rundown drafts, selections, rich text, minimized and logout')
