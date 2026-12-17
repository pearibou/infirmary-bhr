"""Verify the launch-only card before Google login with synthetic browser services."""
from playwright.sync_api import sync_playwright
from browser_helpers import prepare_test_page,unlock_test_drive

with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    for width,height,reduced in [(1280,900,False),(360,740,False),(320,568,True)]:
        page=b.new_page(viewport={'width':width,'height':height},has_touch=width<500,
                        reduced_motion='reduce' if reduced else 'no-preference',service_workers='block')
        page.set_default_timeout(7000)
        prepare_test_page(page)
        # Simulate a cached pre-attachment module. Loading it previously prevented sign-in.
        page.route("**/drive.js?v=0.31.30",lambda route:route.fulfill(content_type="application/javascript",body="export const staleDrive=true;"))
        errors=[]
        page.on('pageerror',lambda error:errors.append(str(error)))
        page.add_init_script("""if(window===top){
          window.splashes=[];
          const show=HTMLDialogElement.prototype.showModal;
          const close=HTMLDialogElement.prototype.close;
          HTMLDialogElement.prototype.showModal=function(){
            const result=show.call(this);
            if(this.id==='startup')window.splashes.push({
              start:performance.now(),visible:this.matches(':modal'),
              fits:this.scrollWidth<=this.clientWidth&&this.scrollHeight<=this.clientHeight,
              animated:this.getAnimations({subtree:true}).length>0,
              tiles:this.querySelectorAll('clipPath path').length
            });
            if(this.id==='startup'){
              const heading=this.querySelector('h1');
              const card=window.splashes.at(-1);
              const svg=this.querySelector('svg').getBoundingClientRect();
              const bounds=this.getBoundingClientRect();
              card.centered=Math.abs(svg.left+svg.width*14/32-bounds.left-bounds.width/2)<1;
              card.titleFits=heading.scrollWidth<=heading.clientWidth;
              card.title=heading.textContent;
              card.credit=this.querySelector('.startup-credit').textContent;
              const bar=this.querySelector('.startup-stripes>div');
              const fill=bar.getAnimations().find(a=>a.animationName==='startup-fill');
              if(fill){
                fill.pause();
                card.fill=[0,750,1500].map(t=>{
                  fill.currentTime=t;
                  return getComputedStyle(bar).clipPath;
                });
                fill.currentTime=0;
                fill.play();
              }
            }
            if(this.id==='drive-dialog')window.loginTime=performance.now();
            return result;
          };
          HTMLDialogElement.prototype.close=function(){
            if(this.id==='startup')Object.assign(window.splashes.at(-1),{
              end:performance.now(),version:this.querySelector('#startup-version').textContent
            });
            return close.call(this);
          };
        }""")
        for reload in (False,True):
            if reload:page.reload(wait_until='domcontentloaded')
            else:page.goto('http://127.0.0.1:8000',wait_until='domcontentloaded')
            page.locator('#drive-dialog').wait_for()
            assert page.locator('#startup').count()==0
            card,=page.evaluate('window.splashes')
            assert card['visible'] and card['fits']
            assert card['version']==page.locator('#about-version').text_content()
            assert card['centered'] and card['titleFits'] and card['credit']=='© Mepkin Abbey 2026'
            assert card['title'].endswith('The Brother Health Record System')
            if not reduced:
                start,mid,end=card['fill']
                assert '100%' in start and '50%' in mid and '100%' not in end and '50%' not in end
            assert card['animated']==(not reduced)
            assert card['tiles']==(0 if reduced else 6)
            assert card['end']-card['start']>=(480 if reduced else 1580)
            assert page.evaluate('window.loginTime')>=card['end']
        if width==360:
            unlock_test_drive(page,open_records=False)
            page.locator('#bhr-icon').tap()
            page.locator('#minimize-main').tap()
            page.locator('#window-dock button').first.tap()
            page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
            assert page.evaluate('window.splashes.length')==1
        assert not errors,errors
        page.close()
    b.close()
print('PASS: startup, reload, login handoff, reduced motion, mobile and desktop')
