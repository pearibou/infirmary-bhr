"""Device layout preference and mobile launcher, with simulated Drive."""
from playwright.sync_api import sync_playwright
from browser_helpers import prepare_test_page,unlock_test_drive

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':390,'height':844},has_touch=True,service_workers='block')
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.set_default_timeout(6500)
    prepare_test_page(page)
    page.goto('http://127.0.0.1:8000')
    unlock_test_drive(page,open_records=False)
    loc=page.locator
    def mode(value,apply=True):
        loc('#app-menu-toggle').tap()
        assert loc('#interface-open').inner_text()=='Viewing mode…'
        loc('#interface-open').tap()
        assert loc('#interface-title').inner_text()=='Viewing mode'
        loc(f'#interface-form [value="{value}"]').check()
        loc('#interface-form button[type=submit]' if apply else '#interface-form [data-close]').tap()
    def layout():
        return loc('html').get_attribute('data-interface')
    def full(selector):
        box=loc(selector).bounding_box()
        assert box['x']==0 and box['width']==page.viewport_size['width'],box
        assert abs(box['y']-loc('.menubar').bounding_box()['height'])<2,box
        assert abs(box['y']+box['height']-page.viewport_size['height'])<2,box
    loc('#app-menu-toggle').tap()
    loc('#preferences-open').tap()
    assert loc('[data-preference]').all_inner_texts()==['Organization info','Startup','Automatic sync','Medication alerts']
    loc('#preferences-back').tap()
    loc('#preferences-open').press('ArrowRight')
    page.keyboard.press('ArrowLeft')
    assert loc('#preferences-open').evaluate('e=>e===document.activeElement')
    loc('#preferences-open').tap()
    loc('[data-preference="alerts"]').tap()
    assert loc('#alert-low-days').is_visible() and not loc('#sync-frequency').is_visible()
    loc('#alert-preferences-dialog [data-close]').tap()
    assert loc('#interface-open + #preferences-open').count()==1
    assert layout()=='mobile'
    loc('#desktop-icons > .more-actions').tap()
    loc('#desktop-context-menu').wait_for()
    assert loc('#new-rich-note').is_visible()
    page.keyboard.press('Escape')
    assert loc('#bhr-icon img').bounding_box()['width']==74
    assert loc('#desktop-icons > .desktop-icon:not(#bhr-icon) > :is(img,svg)').evaluate_all('items=>items.every(i=>i.getBoundingClientRect().width<74)')
    assert loc('#bhr-icon').evaluate('b=>b.querySelector("span").getBoundingClientRect().bottom<=b.getBoundingClientRect().bottom')
    icons=loc('#desktop-icons > button')
    assert len(set(icons.nth(i).bounding_box()['x'] for i in range(9)))==3
    assert icons.nth(3).bounding_box()['y']>icons.first.bounding_box()['y']
    page.set_viewport_size({'width':844,'height':390})
    assert layout()=='mobile'
    assert loc('#desktop-icons').evaluate('e=>e.scrollHeight>e.clientHeight')
    loc('#desktop-trash').scroll_into_view_if_needed()
    assert loc('#desktop-icons').evaluate('e=>e.scrollTop>0')
    page.set_viewport_size({'width':390,'height':844})
    loc('#bhr-icon').tap()
    full('#records-window')
    loc('#search').fill('Example')
    loc('#minimize-main').tap()
    loc('#window-dock button').tap()
    assert loc('#search').input_value()=='Example'
    loc('#close-main').tap()
    loc('#fax-icon').tap()
    full('#fax-dialog')
    loc('#fax-dialog .window-control').first.tap()
    mode('desktop',False)
    assert layout()=='mobile'
    mode('desktop')
    assert layout()=='desktop'
    page.set_viewport_size({'width':1280,'height':900})
    loc('#bhr-icon').click()
    assert not loc('#records-window').is_visible()
    loc('#bhr-icon').dblclick()
    box=loc('#records-window').bounding_box()
    assert box['width']<1280
    mode('mobile')
    assert layout()=='mobile'
    assert loc('#records-window').bounding_box()['width']==1280
    page.reload()
    page.wait_for_selector('html[data-interface=mobile]')
    unlock_test_drive(page,open_records=False)
    mode('auto')
    assert layout()=='desktop'
    page.set_viewport_size({'width':360,'height':740})
    page.wait_for_selector('html[data-interface=mobile]')
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    assert not errors,errors
    browser.close()
print('PASS: mobile launch, window restoration, device preferences and desktop controls')
