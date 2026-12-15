from browser_helpers import mock_resident_folders,prepare_test_page,unlock_test_drive,open_drive,fill_death_date
"""Person forms, folder persistence, and mocked native Google OAuth/Picker flow."""
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    context=b.new_context(service_workers='block')
    page=context.new_page()
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.route('**/config.js*',lambda route:route.fulfill(content_type='application/javascript',body="window.INFIRMARY_CONFIG={clientId:'test.apps.googleusercontent.com',pickerApiKey:'test',projectNumber:'123'}"))
    page.add_init_script('''
    window.oauthCalls=0;
    class View{setIncludeFolders(){return this}setSelectFolderEnabled(){return this}setMimeTypes(){return this}}
    class Builder{addView(){return this}setOAuthToken(){return this}setDeveloperKey(){return this}setAppId(){return this}setOrigin(){return this}setTitle(){return this}setCallback(cb){this.cb=cb;return this}build(){return this}setVisible(){this.cb({action:'picked',docs:[{id:'native-folder',name:'Chosen in Google'}]})}}
    window.google={accounts:{oauth2:{initTokenClient:opts=>({requestAccessToken:()=>{window.oauthCalls++;opts.callback({access_token:'test',expires_in:3600})}})}},picker:{DocsView:View,ViewId:{FOLDERS:'folders'},PickerBuilder:Builder,Action:{PICKED:'picked',CANCEL:'cancel'}}};
    ''')
    page.route('https://www.googleapis.com/oauth2/v3/userinfo',lambda route:route.fulfill(json={'sub':'synthetic-staff','name':'Synthetic Staff'}))
    prepare_test_page(page);managed=mock_resident_folders(page)
    page.goto('http://127.0.0.1:8000')
    unlock_test_drive(page,profile=True)
    page.locator('#add-person').click()
    dialog=page.locator('#person-dialog')
    assert dialog.get_by_label('Location',exact=False).count()==0
    dialog.get_by_role('button',name='Add person',exact=True).click()
    assert page.locator('#person-error').inner_text()=='Enter at least one name.'
    dialog.get_by_label('Last name',exact=True).fill('Doe')
    dialog.get_by_label('Month',exact=True).fill('2')
    dialog.get_by_label('Day',exact=True).fill('30')
    dialog.get_by_role('button',name='Add person',exact=True).click()
    assert 'does not exist' in page.locator('#person-error').inner_text()
    dialog.get_by_label('Day',exact=True).fill('')
    page.route('**/drive/v3/files?*bhrResidentFolder*',lambda r:r.fulfill(status=403,json={'error':{'message':'Denied'}}),times=1)
    page.locator('#person-submit').click()
    page.wait_for_function("!document.querySelector('#person-submit').disabled && document.querySelector('#person-error').textContent.length>0")
    assert dialog.is_visible() and dialog.get_by_label('Last name',exact=True).input_value()=='Doe'
    assert not managed and not page.locator('.person').count()
    dialog.get_by_role('button',name='Add person',exact=True).click()
    assert page.locator('.person-header h2').inner_text()=='Doe'
    for field,value in [('First name','John'),('Preferred name','Brother Joseph')]:
        page.locator('#add-person').click()
        dialog.get_by_label(field,exact=True).fill(value)
        dialog.get_by_role('button',name='Add person',exact=True).click()
        dialog.wait_for(state='hidden')
        assert page.locator('.person-header h2').inner_text()==value
    page.get_by_role('button',name='Attach folder…').click()
    page.get_by_label('Folder name (optional)').fill('Care documents')
    page.get_by_label('Google Drive folder link',exact=True).fill('https://drive.google.com/drive/folders/care-folder')
    page.locator('#folder-dialog').get_by_role('button',name='Attach folder',exact=True).click()
    assert page.get_by_role('link',name='Care documents').get_attribute('href').endswith('/care-folder')
    page.reload()
    unlock_test_drive(page,profile=True)
    page.get_by_role('button',name='Brother Joseph',exact=True).click()
    assert page.get_by_role('link',name='Care documents').is_visible()
    open_drive(page)
    assert page.locator('#google-connect').is_disabled()
    assert page.evaluate('window.oauthCalls')==1
    assert page.locator('#use-drive-root').is_disabled()
    assert page.locator('#sync-folder-name').inner_text()=='Infirmary-BHR'
    assert page.evaluate("JSON.parse(localStorage.getItem('infirmary.drive')).folder")=='root'
    assert page.locator('#choose-sync-folder').is_disabled()
    page.locator('#drive-dialog').get_by_role('button',name='Close',exact=True).click()
    page.get_by_role('button',name='Attach folder…').click()
    page.get_by_role('button',name='Browse Google Drive…').click()
    assert page.get_by_role('link',name='Chosen in Google').is_visible()
    assert page.locator('.folder-link').count()==3 and page.locator('.detach-folder').count()==2
    records=page.evaluate("JSON.parse(localStorage.getItem('infirmary.directory.v1')).people")
    assert len(managed)==len(records)==3
    assert all(r['residentFolderId']=='resident-'+r['id'] for r in records)
    page.set_viewport_size({'width':320,'height':844})
    page.locator('#directory-back').click()
    page.locator('#add-person').click()
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    assert not errors,errors
    print('PASS: name alternatives; blank/partial DOB; invalid date; link persistence; mocked OAuth; native picker selection; per-person picker attachment; mobile form')
    b.close()
