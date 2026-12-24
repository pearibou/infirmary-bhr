// Loaded only on first use. External sites stay in opaque-origin sandbox frames.
import {showWindow,registerWindow} from './windows.js?v=0.31.31';
import * as drive from './drive.js?v=0.31.58';
const css=document.createElement('link');
css.rel='stylesheet';css.href=new URL('./web.css?v=0.31.70',import.meta.url);
document.head.append(css);
const windows=new Set();
let serial=0,session=[],shared=[],generation=0,prefs=null,loading=null,loaded=false,notice='';
const node=(tag,text,cls)=>{
 const el=document.createElement(tag);
 if(text!==undefined)el.textContent=text;
 if(cls)el.className=cls;
 return el;
};
function button(label,action,title=label){
 const el=node('button',label);
 el.type='button';el.title=title;el.setAttribute('aria-label',title);el.onclick=action;
 return el;
}
function address(value){
 const raw=value.trim();
 if(!raw||raw.length>4096||/[\s\\]/.test(raw))throw Error('Enter a valid HTTPS web address.');
 let url;
 try{url=new URL(/^[a-z][a-z\d+.\-]*:/i.test(raw)?raw:'https://'+raw);}
 catch{throw Error('Enter a valid HTTPS web address.');}
 if(url.protocol!=='https:'||url.username||url.password||url.hostname===location.hostname)
  throw Error('Use an external HTTPS address without credentials.');
 return url;
}
function publicLink(value){
 const url=address(value);
 if(url.search||url.hash)throw Error('Use a public address without query parameters or fragments.');
 return url.href;
}
function refresh(){
 for(const win of windows)win.refresh();
}
async function read(force=false){
 if(loading)return loading;
 if(loaded&&!force)return;
 const stamp=generation;
 notice='Loading shared bookmarks…';
 loading=(async()=>{
  try{
   const file=await drive.readWebBookmarks();
   if(stamp!==generation)return;
   shared=file.items.map(({name,url})=>{
    if(typeof name!=='string'||!name.trim())throw Error('Invalid bookmark name.');
    return {name,url:publicLink(url)};
   });
   loaded=true;notice='';
   return file;
  }catch(error){
   if(stamp===generation)notice=error.message||'Could not load shared bookmarks.';
  }finally{if(stamp===generation){loading=null;refresh();}}
 })();
 return loading;
}
export function preferences(){
 if(prefs?.open)return;
 const box=prefs=node('dialog',undefined,'web-prefs');
 box.setAttribute('aria-label','Web bookmarks');
 box.innerHTML=`<div class="dialog-title">Web bookmarks</div>
 <p>These links are shared with everyone in this BHR workspace. Use public pages only. Never include patient details, passwords or access links.</p>
 <div class="web-items"></div><p role="status"></p>
 <div class="button-row"><button>Add bookmark</button><button>Save</button><button>Cancel</button></div>`;
 const list=box.querySelector('.web-items'),status=box.querySelector('[role=status]');
 const [add,save,cancel]=box.querySelectorAll('button');
 let baseline,saving=false;
 function append(item){
  const row=node('div'),name=node('input'),url=node('input');
  name.placeholder='Name';url.placeholder='https://…';name.maxLength=80;url.maxLength=4096;
  name.setAttribute('aria-label','Bookmark name');url.setAttribute('aria-label','Public address');
  name.value=item?.name||'';url.value=item?.url||'';
  row.append(name,url,button('×',()=>row.remove(),'Remove bookmark'));list.append(row);
  return name;
 }
 add.onclick=()=>append().focus();
 cancel.onclick=()=>box.close();
 box.oncancel=e=>{if(saving)e.preventDefault();};
 box.onclose=()=>{box.remove();if(prefs===box)prefs=null;};
 save.onclick=async()=>{
  try{
   const items=[...list.children].map(row=>{
    const [name,url]=row.querySelectorAll('input');
    if(!name.value.trim())throw Error('Give each bookmark a name.');
    return {name:name.value.trim(),url:publicLink(url.value)};
   });
   saving=true;status.textContent='Saving…';
   box.querySelectorAll('input,button').forEach(c=>c.disabled=true);
   await drive.writeWebBookmarks(items,baseline);
   if(box!==prefs||!box.open)return;
   shared=items;refresh();box.close();
  }catch(error){status.textContent=error.message;}
  finally{saving=false;box.querySelectorAll('input,button').forEach(c=>c.disabled=false);}
 };
 document.body.append(box);box.showModal();
 add.disabled=save.disabled=true;status.textContent='Loading…';
 read(true).then(file=>{
  if(box!==prefs||!box.open)return;
  status.textContent=notice;
  if(!file)return;
  baseline=file;shared.forEach(append);
  if(!shared.length)append();
  add.disabled=save.disabled=false;
 });
}
function mobile(){return document.documentElement.dataset.interface==='mobile';}
// Reserve the chart area alongside any existing snapped ICD reference.
function reserve(){
 const root=document.documentElement;
 const sides={left:0,right:0};
 for(const {win} of windows){
  if(win.open&&win.dataset.snap in sides)sides[win.dataset.snap]=win.offsetWidth;
 }
 for(const side of ['left','right'])root.style.setProperty('--web-'+side,sides[side]+'px');
 document.body.classList.toggle('web-snapped',!!(sides.left||sides.right));
}
export function openWeb(){
 if(!drive.hasDriveAccess())return;
 const win=node('dialog',undefined,'web-window');
 win.id='web-window-'+(++serial);win.dataset.nonmodal='true';
 win.setAttribute('aria-label','The Web');
 win.innerHTML=`<div class="dialog-title"><span data-window-title>The Web</span></div>
 <div class="web-tools"></div>
 <form class="web-address" autocomplete="off"><input aria-label="Launch address" placeholder="Enter an HTTPS address" spellcheck="false" autocapitalize="off"><button>Go</button></form>
 <div class="web-strip"><div class="web-tabs" role="tablist" aria-label="Pages"></div></div>
 <div class="web-stage"></div><div class="web-status" role="status"></div>`;
 const find=sel=>win.querySelector(sel),tools=find('.web-tools'),bar=find('input'),stage=find('.web-stage'),strip=find('.web-tabs'),status=find('.web-status');
 const tabs=[];let active,dragged,floating,side='float',menu=null;
 const home=node('div',undefined,'web-home');stage.append(home);
 const handler={refresh:renderHome,dispose,win,snap};
 function renderHome(){
  home.replaceChildren(node('h2','The Web'),node('p','Open a public reference or enter an HTTPS address above. Some sites block embedding. Use Open externally for sign-in.'));
  for(const [heading,items] of [['Shared bookmarks',shared],['This session',session]]){
   home.append(node('h3',heading));
   if(!items.length)home.append(node('p',items===shared?(notice||'No shared bookmarks yet.'):'Use ☆ to bookmark a launch address until you sign out.'));
   for(const item of items){
    const row=node('div',undefined,'web-link');
    const link=button(item.name,()=>navigate(item.url));
    link.append(node('small',item.url));row.append(link);
    if(items===session)row.append(button('×',()=>{session=session.filter(b=>b!==item);refresh();},'Remove bookmark'));
    home.append(row);
   }
  }
  home.append(button('Manage shared bookmarks…',preferences));
 }
 function destroy(tab){
  tab.frame?.remove();tab.frame=null;
 }
 function paint(){
  strip.replaceChildren();
  tabs.forEach(tab=>{
   const item=node('div',undefined,'web-tab'),url=tab.history[tab.index];
   const title=url?new URL(url).hostname:'New tab';
   const choose=button(title,()=>select(tab),title);
   choose.setAttribute('role','tab');choose.setAttribute('aria-selected',String(tab===active));
   item.draggable=true;item.classList.toggle('current',tab===active);
   item.append(choose,button('×',()=>close(tab),'Close '+title));
   item.ondragstart=e=>{dragged=tab;e.dataTransfer.setData('text/plain','Web tab');};
   item.ondragend=()=>{dragged=null;};
   item.ondragover=e=>{if(dragged)e.preventDefault();};
   item.ondrop=e=>{
    if(!dragged)return;
    e.preventDefault();e.stopPropagation();
    const target=tabs.indexOf(tab);
    tabs.splice(tabs.indexOf(dragged),1);tabs.splice(target,0,dragged);dragged=null;paint();
   };
   item.oncontextmenu=e=>{
    e.preventDefault();e.stopPropagation();
    popup(item,[['Duplicate starting address',()=>add(url)],['Close tab',()=>close(tab)],['Close other tabs',()=>{
     for(const other of tabs)if(other!==tab)destroy(other);
     tabs.splice(0,tabs.length,tab);select(tab);
    }]]);
   };
   strip.append(item);
  });
  strip.querySelector('.current')?.scrollIntoView({block:'nearest',inline:'nearest'});
 }
 function select(tab,reload=false){
  if(active)active.input=bar.value;
  active=tab;
  const url=tab.history[tab.index];
  if(reload)destroy(tab);
  for(const other of tabs)if(other.frame)other.frame.hidden=other!==tab;
  home.hidden=!!url;
  bar.value=reload?url:tab.input;
  tab.input=bar.value;
  back.disabled=tab.index===0;forward.disabled=tab.index===tab.history.length-1;
  reloadButton.disabled=star.disabled=!url;
  external.hidden=!url;
  if(url)external.href=url;else external.removeAttribute('href');
  status.textContent=url?'Launched '+new URL(url).hostname+' · Toolbar history only. Blocked? Open externally.':'BHR keeps tab history in memory. Your browser may retain site data.';
  if(url&&!tab.frame){
   const frame=tab.frame=node('iframe');
   frame.title='External page · '+new URL(url).hostname;
   frame.referrerPolicy='no-referrer';
   frame.setAttribute('sandbox','allow-scripts allow-forms');
   frame.setAttribute('allow',"camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'");
   frame.src=url;stage.append(frame);
  }
  paint();
 }
 function add(url=''){
  const tab={history:[url],index:0,input:url};tabs.push(tab);select(tab);
  if(!url&&!mobile())bar.focus();
 }
 function close(tab){
  const i=tabs.indexOf(tab);destroy(tab);tabs.splice(i,1);
  if(!tabs.length)add();
  else if(tab===active)select(tabs[Math.min(i,tabs.length-1)]);
  else paint();
 }
 function navigate(url){
  if(active.history[active.index]!==url){
   active.history.splice(++active.index,Infinity,url);
  }
  select(active,true);
 }
 function dismiss(){menu?.remove();menu=null;}
 function popup(anchor,items){
  dismiss();menu=node('div',undefined,'web-popup');
  for(const [name,action] of items)menu.append(button(name,()=>{dismiss();action();}));
  win.append(menu);
  const a=anchor.getBoundingClientRect(),w=win.getBoundingClientRect();
  menu.style.left=Math.max(2,Math.min(a.left-w.left,w.width-menu.offsetWidth-8))+'px';
  menu.style.top=Math.max(2,Math.min(a.bottom-w.top,w.height-menu.offsetHeight-8))+'px';
  menu.firstChild.focus();
 }
 win.addEventListener('pointerdown',e=>{if(!menu?.contains(e.target))dismiss();});
 win.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&menu){e.preventDefault();e.stopImmediatePropagation();dismiss();bar.focus();}
  if(e.target.getAttribute('role')==='tab'&&['ArrowRight','ArrowLeft'].includes(e.key)){
   e.preventDefault();select(tabs[(tabs.indexOf(active)+(e.key==='ArrowRight'?1:tabs.length-1))%tabs.length]);
   strip.querySelector('.current button').focus();
  }
 });
 const back=button('◀',()=>{active.index--;select(active,true);},'Previous launch');
 const forward=button('▶',()=>{active.index++;select(active,true);},'Next launch');
 const reloadButton=button('↻',()=>select(active,true),'Reload launch address');
 const star=button('☆',()=>{
  const url=active.history[active.index];
  if(!session.some(b=>b.url===url))session.push({name:new URL(url).hostname,url});
  refresh();status.textContent='Bookmarked for this session.';
 },'Bookmark launch address for this session');
 const external=node('a','Open externally ↗');
 external.target='_blank';external.rel='noopener noreferrer';external.title='Open launch address in your browser';
 tools.append(back,forward,reloadButton,button('⌂',()=>navigate(''),'Home'),star,
  button('Bookmarks ▾',()=>popup(bookmarks,[
   ...[...shared,...session].map(item=>[item.name+' · '+new URL(item.url).hostname,()=>navigate(item.url)]),
   ['Manage shared bookmarks…',preferences]
  ])),external);
 const bookmarks=star.nextElementSibling;
 const options=button('Window ▾',()=>popup(options,[
  ['New window',openWeb],['Snap left',()=>snap('left')],['Snap right',()=>snap('right')],['Float',()=>snap('float')]
 ]));
 tools.append(options,button('Close',()=>win.close()));
 find('.web-strip').append(button('+',()=>add(),'New tab'));
 find('form').onsubmit=e=>{
  e.preventDefault();
  try{navigate(address(bar.value).href);}catch(error){status.textContent=error.message;bar.focus();}
 };
 function snap(value){
  if(value!=='float'&&(mobile()||innerWidth<960)){status.textContent='Snapping needs a wider desktop.';return;}
  if(value!=='float'){
   for(const other of windows)if(other!==handler&&other.win.dataset.snap!=='float')other.snap('float');
  }
  side=value;layout();
 }
 function layout(){
  const dock=side!=='float'&&!mobile()&&innerWidth>=960&&win.open;
  win.dataset.snap=dock?side:'float';
  if(dock){
   floating??={left:win.style.left,top:win.style.top,width:win.style.width,height:win.style.height};
   const root=getComputedStyle(document.documentElement);
   const left=parseFloat(root.getPropertyValue('--reference-left'))||0,right=parseFloat(root.getPropertyValue('--reference-right'))||0;
   const width=Math.min(620,Math.round((innerWidth-left-right)/2));
   const top=document.querySelector('.menubar').getBoundingClientRect().bottom;
   Object.assign(win.style,{width:width+'px',left:(side==='left'?left:innerWidth-width-right)+'px',top:top+'px',height:innerHeight-top+'px'});
  }else if(floating){Object.assign(win.style,floating);floating=null;}
  reserve();
 }
 function dispose(){
  windows.delete(handler);reserve();
  for(const event of ['resize','workspace-bounds-change','interface-change'])window.removeEventListener(event,layout);
  document.querySelector('#window-dock [data-window="'+win.id+'"]')?.remove();
  win.remove();tabs.length=0;active=null;
 }
 win.onclose=()=>{
  reserve();
  if(!win.open&&!document.querySelector('#window-dock [data-window="'+win.id+'"]'))dispose();
 };
 win.addEventListener('window-show',layout);
 for(const event of ['resize','workspace-bounds-change','interface-change'])window.addEventListener(event,layout);
 windows.add(handler);document.body.append(win);registerWindow(win);showWindow(win);
 add();read();renderHome();
}
export function clearWeb(){
 generation++;
 for(const handler of windows)handler.dispose();
 prefs?.remove();prefs=null;shared=[];session=[];loaded=false;notice='';loading=null;
}
