"""Check actual Web Audio playback, device preference and blocked autoplay."""
from playwright.sync_api import sync_playwright
from browser_helpers import prepare_test_page, unlock_test_drive

with sync_playwright() as p:
    for allowed in [True,False]:
        policy='no-user-gesture-required' if allowed else 'document-user-activation-required'
        browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--autoplay-policy='+policy])
        page=browser.new_page(service_workers='block')
        page.set_default_timeout(9000)
        prepare_test_page(page)
        errors=[]
        page.on('pageerror',lambda error:errors.append(str(error)))
        page.add_init_script("""if(window===top){
          window.sounds=[];
          window.contexts=[];
          window.AudioContext=class extends AudioContext{
            constructor(...args){super(...args);contexts.push(this);}
          };
          const start=AudioBufferSourceNode.prototype.start;
          AudioBufferSourceNode.prototype.start=function(...args){
            const data=this.buffer.getChannelData(0);
            sounds.push([this.buffer.duration, data[0], data.at(-1), data.reduce((peak,v)=>Math.max(peak,Math.abs(v)),0)]);
            return start.apply(this,args);
          };
        }""")
        page.goto('http://127.0.0.1:8000')
        page.locator('#drive-dialog').wait_for()
        page.wait_for_function("contexts.length===1 && contexts[0].state==='closed'")
        sounds=page.evaluate('sounds')
        if allowed:
            assert len(sounds)==1 and sounds[0][:3]==[1.2,0,0] and 0.1<sounds[0][3]<1,sounds
        else:
            assert not sounds,sounds
        unlock_test_drive(page,open_records=False)
        page.locator('#app-menu-toggle').click()
        page.locator('#preferences-open').click()
        option=page.get_by_label('Play startup sound',exact=True)
        assert option.is_checked()
        option.uncheck()
        assert page.evaluate('sounds')==sounds
        page.reload()
        page.locator('#drive-dialog').wait_for()
        assert page.evaluate('contexts.length')==0 and not option.is_checked()
        assert not errors,errors
        browser.close()
print('PASS: startup sound, blocked autoplay, automatic cleanup and saved opt-out')
