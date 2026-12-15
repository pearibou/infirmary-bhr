"""Check the roster with synthetic records at phone and desktop widths."""
import json
from playwright.sync_api import sync_playwright
from browser_helpers import prepare_test_page, unlock_test_drive

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':390,'height':760},has_touch=True,service_workers='block')
    page.set_default_timeout(7000)
    prepare_test_page(page)
    people=[dict(id=str(i),name=f'Synthetic {i}',firstName='Alex',middleName='J',
                 lastName='Example-Surname' if i%4==0 else 'Example',
                 preferredName='Brother Alexander' if i%3==0 else 'Brother Alex',
                 birthDate=dict(month='11',day='24',year=str(1920+i)),
                 notes=[],info='',updatedAt='2026-01-01T00:00:00Z') for i in range(15)]
    seed=json.dumps(dict(version=1,people=people))
    page.add_init_script("if(window===top)localStorage.setItem('infirmary.directory.v1',"+json.dumps(seed)+");")
    page.goto('http://127.0.0.1:8000')
    unlock_test_drive(page,open_records=False)
    page.locator('#bhr-icon').tap()
    page.locator('#roster-open').tap()
    table=page.locator('.roster-table-wrap')
    assert table.locator('tbody tr').count()==15
    def check():
        assert table.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
        assert table.locator('td[data-key=dob]').count()==15
        assert table.locator('td[data-key=dob],td[data-key=age],th[data-key=age] button,th[data-key=dob] button').evaluate_all("""cells=>cells.every(c=>{
            const range=document.createRange();
            range.selectNodeContents(c);
            return range.getClientRects().length===1 && c.scrollWidth<=c.clientWidth+1;
        })""")
    check()
    assert table.evaluate('e=>e.scrollHeight<=e.clientHeight+1')
    table.locator('th[data-key=age] button').click()
    check()
    dob=table.locator('th[data-key=dob] button')
    dob.click()
    dob.press('Alt+ArrowLeft')
    assert table.locator('tbody tr').first.locator('td').nth(1).get_attribute('data-key')=='dob'
    for width in [320,360,390,1280]:
        page.set_viewport_size({'width':width,'height':760})
        check()
    browser.close()
print('PASS: roster density, single-line dates and ages, sorting, column movement')
