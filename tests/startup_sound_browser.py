"""Check actual Web Audio playback, device preference and blocked autoplay."""
from playwright.sync_api import sync_playwright
from browser_helpers import prepare_test_page, unlock_test_drive

with sync_playwright() as p:
    for allowed in [True,False]:
        policy='no-user-gesture-required' if allowed else 'document-user-activation-required'
        browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--autoplay-policy='+policy])
        page=browser.new_page(service_workers='block',has_touch=not allowed,viewport={'width':1280 if allowed else 390,'height':844})
        page.set_default_timeout(9000)
        prepare_test_page(page)
        errors=[]
        page.on('pageerror',lambda error:errors.append(str(error)))
        page.add_init_script("""if(window===top){
          window.sounds=[];
          window.contexts=[];
          window.buffers=[];
          window.endedAt=0;
          window.AudioContext=class extends AudioContext{
            constructor(...args){super(...args);contexts.push(this);}
            close(){window.closedAt=performance.now();return super.close();}
          };
          const start=AudioBufferSourceNode.prototype.start;
          AudioBufferSourceNode.prototype.start=function(...args){
            const data=this.buffer.getChannelData(0);
            buffers.push(data.slice());
            this.addEventListener('ended',()=>window.endedAt=performance.now());
            sounds.push([this.buffer.duration, data[0], data.at(-1), data.reduce((peak,v)=>Math.max(peak,Math.abs(v)),0),args[0]]);
            return start.apply(this,args);
          };
        }""")
        page.goto('http://127.0.0.1:8000')
        page.locator('#drive-dialog').wait_for()
        page.wait_for_function("contexts.length===1 && contexts[0].state==='closed'")
        sounds=page.evaluate('sounds')
        if allowed:
            assert len(sounds)==1 and sounds[0][:3]==[1.5,0,0] and 0.1<sounds[0][3]<1,sounds
            assert sounds[0][4]>=0.01 and page.evaluate('endedAt>0 && closedAt-endedAt>=275')
            assert page.evaluate('buffers[0].slice(Math.floor(contexts[0].sampleRate*1.2)).every(v=>v===0)')
        else:
            assert not sounds,sounds
        unlock_test_drive(page,open_records=False)
        page.locator('#app-menu-toggle').click()
        page.locator('#preferences-open').click();page.locator('[data-preference="startup"]').click()
        assert not page.locator('#organization-form').is_visible()
        page.locator('#startup-splash').uncheck()
        option=page.get_by_label('Play startup sound',exact=True)
        assert option.is_checked()
        option.uncheck()
        assert page.evaluate('sounds')==sounds
        result=page.locator('#startup-result').inner_text()
        if allowed:
            assert 'completed' in result and 'ready in' in result,result
        else:
            assert 'suspended for 1,500 ms' in result or 'blocked audible autoplay' in result,result
        test=page.get_by_role('button',name='Test sound',exact=False)
        if allowed:test.click()
        else:test.tap()
        page.wait_for_function("contexts.length===2 && contexts[1].state==='closed'")
        assert len(page.evaluate('sounds'))==len(sounds)+1
        assert page.evaluate('sounds.at(-1)[0]')==1.2
        if allowed:
            assert page.evaluate('buffers[1].every((v,i)=>buffers[0][i]===v)')
        assert test.is_enabled() and not option.is_checked()
        assert 'Test finished' in page.locator('#startup-sound-status').inner_text()
        page.reload()
        page.locator('#drive-dialog').wait_for()
        assert page.locator('#startup').count()==0
        assert page.evaluate('localStorage.getItem("infirmary.startupSplash")')=='off'
        assert page.evaluate('contexts.length')==0 and not option.is_checked()
        assert not errors,errors
        if allowed:
            for delay,expected in [(600,'completed naturally'),(-1,'blocked audible autoplay'),(0,'3-second safety timeout')]:
                probe=browser.new_page(service_workers='block')
                prepare_test_page(probe)
                probe.add_init_script('''if(window===top){
                  const delay=DELAY;
                  if(delay===0)AudioBufferSourceNode.prototype.start=function(){};
                  window.AudioContext=class extends AudioContext{
                    get state(){return this.ready?super.state:'suspended';}
                    async resume(){
                      if(delay<0)throw new DOMException('Denied','NotAllowedError');
                      await new Promise(resolve=>setTimeout(resolve,delay));
                      this.ready=true;
                      return super.resume();
                    }
                  };
                }'''.replace('DELAY',str(delay)))
                probe.goto('http://127.0.0.1:8000')
                probe.wait_for_function("document.querySelector('#startup-result').textContent.length>0",timeout=6000)
                message=probe.locator('#startup-result').text_content()
                assert expected in message,message
                if delay>0:assert int(message.split()[-2])>=delay,message
                probe.close()
        browser.close()
print('PASS: startup sound, blocked autoplay, automatic cleanup and saved opt-out')
