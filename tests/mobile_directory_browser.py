"""Exercise mobile chart navigation using only synthetic records."""
import json
from playwright.sync_api import sync_playwright
from browser_helpers import prepare_test_page, unlock_test_drive

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':390,'height':844},has_touch=True,service_workers='block')
    page.set_default_timeout(6000)
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    prepare_test_page(page)
    people=[dict(id='id'+str(i),name=f'Resident {i:02}',firstName='Resident',lastName=f'{i:02}',notes=[],info='',updatedAt='2026-01-01T00:00:00Z') for i in range(45)]
    people.append(dict(people[0],id='other',firstName='Other',name='Other',lastName='Zulu'))
    seed=json.dumps(dict(version=1,people=people))
    page.add_init_script("if(window===top)localStorage.setItem('infirmary.directory.v1',"+json.dumps(seed)+");")
    page.goto('http://127.0.0.1:8000')
    unlock_test_drive(page,open_records=False)
    loc=page.locator
    loc('#bhr-icon').tap()
    assert loc('.directory').is_visible() and loc('#detail').is_hidden()
    loc('#people .person').first.tap()
    assert loc('#detail').is_visible() and loc('.directory').is_hidden()
    loc('#detail .record-pencil').tap()
    loc('#person-additional-tab').tap()
    assert loc('#code-status-attach').is_visible()
    assert loc('#person-submit').evaluate('b=>b.getBoundingClientRect().bottom<=innerHeight')
    assert loc('#person-dialog').evaluate('d=>d.scrollWidth<=d.clientWidth')
    loc('#person-form [data-close]').tap()
    loc('#directory-back').tap()
    loc('#search').fill('Resident')
    assert loc('#people .person').count()==45
    offset=loc('#people').evaluate('el=>el.scrollTop=600')
    loc('#people [data-person-id=id14]').tap()
    assert loc('#chart-back-name').inner_text()=='Resident 14'
    assert loc('.chart-navigation button:visible').count()==6
    assert loc('#detail').evaluate('el=>el.scrollWidth<=el.clientWidth')
    loc('.mobile-documents-link').tap()
    assert loc('.person-folders').evaluate('el=>el.getBoundingClientRect().top<innerHeight')
    loc('.note-form input').fill('Synthetic draft')
    loc('#directory-back').tap()
    assert loc('#search').input_value()=='Resident'
    assert loc('#people').evaluate('el=>el.scrollTop')==offset
    loc('#people [data-person-id=id14]').tap()
    assert loc('.note-form input').input_value()=='Synthetic draft'
    loc('#minimize-main').tap()
    loc('#window-dock [data-window=records-window]').tap()
    assert loc('#detail').is_visible()
    loc('#directory-back').tap()
    loc('#people [data-person-id=id15]').tap()
    assert loc('.note-form input').input_value()==''
    loc('.chart-navigation').get_by_text('Demographics',exact=True).tap()
    assert 'Resident 15' in loc('#demographics-title').inner_text()
    loc('#demographics-dialog [data-close]').tap()
    page.set_viewport_size({'width':1250,'height':900})
    page.wait_for_selector('html[data-interface=desktop]')
    assert loc('.directory').is_visible() and loc('#detail').is_visible()
    assert loc('#directory-back').is_hidden() and loc('.mobile-documents-link').is_hidden()
    page.set_viewport_size({'width':320,'height':640})
    loc('#directory-back').tap()
    loc('#search').fill('No such name')
    assert loc('#people').inner_text()=='No matching people.'
    loc('#add-person').tap()
    loc('#person-dialog').get_by_label('Last name',exact=True).fill('Newtest')
    loc('#person-submit').tap()
    loc('#directory-back').wait_for()
    assert loc('#chart-back-name').inner_text()=='Newtest'
    assert not errors,errors
    browser.close()
print('PASS: mobile directory, search and scroll restoration, chart switching, new records and desktop layout')
