"""Exercise mobile chart navigation using only synthetic records."""
import json
from playwright.sync_api import sync_playwright
from browser_helpers import mock_resident_folders,prepare_test_page, unlock_test_drive

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':390,'height':844},has_touch=True,service_workers='block')
    page.set_default_timeout(6000)
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    prepare_test_page(page);managed=mock_resident_folders(page)
    people=[dict(id='id'+str(i),name=f'Resident {i:02}',firstName='Resident',lastName=f'{i:02}',notes=[],info='',updatedAt='2026-01-01T00:00:00Z') for i in range(45)]
    people.append(dict(people[0],id='other',firstName='Other',name='Other',lastName='Zulu'))
    people[14]['driveFolders']=[dict(id='folderA',name='Scans'),dict(id='folderB',name='Reports')]
    seed=json.dumps(dict(version=1,people=people))
    page.add_init_script("if(window===top)localStorage.setItem('infirmary.directory.v1',"+json.dumps(seed)+");")
    page.goto('http://127.0.0.1:8000')
    unlock_test_drive(page,open_records=False)
    loc=page.locator
    def directory(route):
        from urllib.parse import unquote_plus
        query=unquote_plus(route.request.url)
        for key,name in [('folderA','Scan.pdf'),('folderB','Report.pdf'),('nested','Nested.pdf')]:
            if "'"+key+"' in parents" in query:
                files=[dict(id=key+'file',name=name,mimeType='application/pdf')]
                if key=='folderA':
                    files.append(dict(id='nested',name='Archive',mimeType='application/vnd.google-apps.folder'))
                route.fulfill(json={'files':files})
                return
        route.fallback()
    page.route('https://www.googleapis.com/drive/v3/files?*',directory)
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
    loc('.chart-documents-link').tap()
    assert 'Resident 14' in loc('#drive-title').inner_text()
    assert loc('#chart-folder-attach').is_visible()
    assert loc('#chart-folder option').all_text_contents()==['Scans','Reports']
    loc('#drive-list').get_by_text('Scan.pdf').wait_for()
    loc('#drive-list').get_by_text('Archive',exact=False).tap()
    loc('#drive-list').get_by_text('Nested.pdf').wait_for()
    assert loc('#chart-folder').input_value()=='folderA'
    loc('#drive-back').tap()
    loc('#drive-list input').first.check()
    assert loc('#drive-delete').is_enabled()
    loc('#chart-folder').select_option('folderB')
    loc('#drive-list').get_by_text('Report.pdf').wait_for()
    loc('#chart-folder-upload').tap()
    assert loc('#upload-folder').input_value()=='folderB'
    loc('#upload-dialog [data-close]').tap()
    assert loc('#drive-delete').is_disabled() and loc('#drive-download').is_disabled()
    assert 'Scan.pdf' not in loc('#drive-list').inner_text()
    assert loc('#drive-browser').evaluate('e=>e.scrollWidth<=e.clientWidth')
    loc('#drive-browser [data-close]').tap()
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
    loc('.chart-documents-link').tap()
    assert loc('#chart-folder').is_hidden() and not loc('#drive-list tr').count()
    assert 'Resident 15' in loc('#drive-title').inner_text()
    loc('#chart-folder-attach').tap()
    loc('#folder-dialog [data-close]').tap()
    loc('.chart-navigation').get_by_text('Demographics',exact=True).tap()
    assert 'Resident 15' in loc('#demographics-title').inner_text()
    loc('#demographics-dialog [data-close]').tap()
    page.set_viewport_size({'width':1250,'height':900})
    page.wait_for_selector('html[data-interface=desktop]')
    assert loc('.directory').is_visible() and loc('#detail').is_visible()
    assert loc('#directory-back').is_hidden() and loc('.chart-documents-link').is_visible()
    loc('#people [data-person-id=id14]').click()
    loc('.chart-documents-link').click()
    assert 'Resident 14' in loc('#drive-title').inner_text()
    assert loc('#chart-folder option').all_text_contents()==['Scans','Reports']
    loc('#drive-browser [data-close]').click()
    page.set_viewport_size({'width':320,'height':640})
    loc('#directory-back').tap()
    loc('#search').fill('No such name')
    assert loc('#people').inner_text()=='No matching people.'
    loc('#add-person').tap()
    loc('#person-dialog').get_by_label('Last name',exact=True).fill('Newtest')
    loc('#person-submit').tap()
    loc('#directory-back').wait_for()
    assert loc('#chart-back-name').inner_text()=='Newtest'
    loc('.chart-documents-link').tap()
    assert len(managed)==1 and loc('#chart-folder').input_value()==managed[0]['id']
    assert loc('#chart-folder-attach').is_visible()
    loc('#drive-browser [data-close]').tap()
    assert not errors,errors
    browser.close()
print('PASS: mobile directory, search and scroll restoration, chart switching, new records and desktop layout')
