"""Exercise the iOS branch with synthetic records and inspect actual Chromium print output."""
from playwright.sync_api import sync_playwright
from browser_helpers import prepare_test_page
import subprocess

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--autoplay-policy=document-user-activation-required'])
    page=browser.new_page(service_workers='block',has_touch=True,viewport={'width':390,'height':844},user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile Safari')
    prepare_test_page(page)
    page.set_default_timeout(8000)
    page.add_init_script("""if(window===top){
        window.sounds=window.jobs=0;
        const start=AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start=function(...args){sounds++;return start.apply(this,args)};
        window.print=()=>{jobs++;dispatchEvent(new Event('afterprint'))};
    }""")
    page.goto('http://127.0.0.1:8000')
    tap=page.get_by_text('Tap to continue',exact=True)
    tap.wait_for()
    assert page.evaluate('sounds===0')
    tap.tap()
    page.wait_for_function("sounds===1 && document.querySelector('#drive-dialog').open")
    page.evaluate("""async()=>{
      const m=await import('./printing.js?v=0.31.25');
      await m.printDocument({title:'Sample report',sections:[{columns:['Entries'],rows:Array.from({length:90},(_,i)=>['Observation '+i])}]})
    }""")
    def printed():
        return subprocess.check_output(['pdftotext','-','-'],input=page.pdf(prefer_css_page_size=True)).decode()
    assert page.evaluate('jobs===1')
    text=printed()
    assert 'Observation 0' in text and 'Observation 89' in text and 'Print again' not in text,text[:300]
    page.locator('#ios-print-controls button').first.tap()
    assert page.evaluate('jobs===2')
    page.locator('#ios-print-controls button').last.tap()
    assert not page.locator('#ios-paper,#bhr-print-frame').count()
    page.evaluate("""async()=>{
      const model=await import('./calendar-model.js?v=0.31.1');
      const calendar=model.newCalendar({id:'test',name:'Synthetic author'},'2026-11-09');
      const m=await import('./calendar-print.js?v=0.31.12');
      await m.printCalendar(calendar,'administrator');
    }""")
    assert page.evaluate('jobs===3')
    assert '2026' in printed()
    page.locator('#ios-print-controls button').last.tap()
    page.evaluate("localStorage.setItem('infirmary.startupSound','off')")
    page.reload()
    page.locator('#drive-dialog').wait_for()
    assert page.evaluate('sounds===0') and not tap.count()
    android=browser.new_page(service_workers='block',has_touch=True,user_agent='Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36')
    prepare_test_page(android)
    android.goto('http://127.0.0.1:8000')
    android.locator('#drive-dialog').wait_for(timeout=8000)
    assert android.evaluate('!window.bhrIOS') and not android.locator('#startup').count()
    browser.close()
print('PASS: iOS tap, opt-out, early afterprint, report pagination, retry, calendar and cleanup')
