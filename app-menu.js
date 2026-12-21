// System 7 application menu; existing action handlers remain on the menu items.
const toggle=document.querySelector('#app-menu-toggle'),menu=document.querySelector('#app-menu');
const parents=[...menu.querySelectorAll('[aria-haspopup="menu"]')];
let current=menu;
const items=()=>[...current.querySelectorAll(':scope > [role="menuitem"]:not(:disabled)')];
function submenu(parent){
  if(current!==menu){
    current.hidden=true;
    const previous=parents.find(item=>item.getAttribute('aria-controls')===current.id);
    previous.setAttribute('aria-expanded','false');
    current=menu;
    menu.classList.remove('in-submenu');
    if(!menu.hidden)previous.focus();
  }
  if(!parent)return;
  current=document.getElementById(parent.getAttribute('aria-controls'));
  current.hidden=false;
  parent.setAttribute('aria-expanded','true');
  menu.classList.add('in-submenu');
  current.querySelector('button:not(:first-child):not(:disabled)')?.focus();
}
for(const parent of parents){
  parent.onclick=()=>submenu(parent);
  document.getElementById(parent.getAttribute('aria-controls')).firstElementChild.onclick=()=>submenu();
}
export function closeAppMenu(restoreFocus=false){menu.hidden=true;submenu();toggle.setAttribute('aria-expanded','false');if(restoreFocus)toggle.focus();}
function openMenu(position){menu.hidden=false;toggle.setAttribute('aria-expanded','true');if(position!==undefined){const enabled=items();enabled.at(position)?.focus();}}
toggle.addEventListener('click',()=>menu.hidden?openMenu():closeAppMenu());
toggle.addEventListener('keydown',event=>{if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();openMenu(event.key==='ArrowDown'?0:-1);}else if(event.key==='Escape'){event.preventDefault();closeAppMenu(true);}});
menu.addEventListener('keydown',event=>{
  if(event.key==='ArrowRight'&&parents.includes(event.target)){event.preventDefault();submenu(event.target);return;}
  if(current!==menu&&['ArrowLeft','Escape'].includes(event.key)){event.preventDefault();submenu();return;}
  const enabled=items(),index=enabled.indexOf(document.activeElement);
  if(event.key==='Escape'){event.preventDefault();closeAppMenu(true);return;}
  let next;
  if(event.key==='ArrowDown')next=(index+1)%enabled.length;
  if(event.key==='ArrowUp')next=(index-1+enabled.length)%enabled.length;
  if(event.key==='Home')next=0;
  if(event.key==='End')next=enabled.length-1;
  if(next!==undefined){event.preventDefault();enabled[next]?.focus();}
});
for(const item of menu.querySelectorAll('[role="menuitem"]'))if(!parents.includes(item)&&!item.id.endsWith('-back'))item.addEventListener('click',()=>closeAppMenu(item.id==='export'));
document.addEventListener('pointerdown',event=>{if(!event.target.closest('.application-menu'))closeAppMenu();});
document.addEventListener('focusin',event=>{if(!event.target.closest('.application-menu'))closeAppMenu();});

document.querySelector('#about-open').addEventListener('click',()=>{const dialog=document.querySelector('#about-dialog');if(!dialog.open)dialog.showModal();});
document.querySelector('#about-dialog').addEventListener('close',()=>toggle.focus());

// Layout is a device preference. It never enters the shared directory.
const modeDialog=document.querySelector('#interface-dialog');
const modeForm=document.querySelector('#interface-form');
const narrow=matchMedia('(max-width: 767px), (pointer: coarse) and (max-height: 500px) and (max-width: 960px)');
const modeKey='infirmary.interfaceMode';
let preference='auto';
try{
 const saved=localStorage.getItem(modeKey);
 if(['mobile','desktop'].includes(saved))preference=saved;
}catch{}
function applyLayout(){
 const mobile=preference==='mobile'||(preference==='auto'&&narrow.matches);
 document.querySelector('#interface-auto').textContent=narrow.matches?'Currently Mobile':'Currently Desktop';
 const root=document.documentElement;
 const layout=mobile?'mobile':'desktop';
 if(root.dataset.interface===layout)return;
 root.dataset.interface=layout;
 window.dispatchEvent(new Event('interface-change'));
 document.querySelector('.desktop').scrollTo(0,0);
 window.dispatchEvent(new Event('workspace-bounds-change'));
}
narrow.addEventListener('change',applyLayout);
applyLayout();
document.querySelector('#interface-open').onclick=()=>{
 modeForm.elements.mode.value=preference;
 modeDialog.showModal();
 modeForm.querySelector(':checked').focus();
};
modeForm.onsubmit=event=>{
 event.preventDefault();
 preference=modeForm.elements.mode.value;
 try{localStorage.setItem(modeKey,preference);}catch{}
 modeDialog.close();
 applyLayout();
};
modeDialog.onclose=()=>toggle.focus();

// Use the existing launch handlers for applications and loose notes.
const icons=document.querySelector('#desktop-icons');
icons.addEventListener('click',event=>{
 if(document.documentElement.dataset.interface!=='mobile'||event.detail>1||event.target.closest('input'))return;
 const icon=event.target.closest('.desktop-icon,.drive-file');
 if(icon&&icon.id!=='desktop-trash')icon.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
});
icons.addEventListener('dblclick',event=>{
 if(event.isTrusted&&document.documentElement.dataset.interface==='mobile')event.stopPropagation();
},true);
