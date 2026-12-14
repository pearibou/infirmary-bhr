// Only opt in surfaces that already have a BHR context menu.
const mobile=()=>document.documentElement.dataset.interface==='mobile';
function targetFor(node){
 if(node.closest('input,textarea,select,[contenteditable=true],.more-actions'))return;
 const target=node.closest('[data-touch-menu]');
 if(!target)return;
 if(target.id==='desktop-icons'&&node!==target)return;
 if(target.classList.contains('file-grid')&&node!==target)return;
 if(target.classList.contains('sticky-note')&&node.closest('button'))return;
 return target;
}
function show(target,x,y){
 target.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:x,clientY:y,view:window}));
}
export function touchMenu(target,label,container){
 target.dataset.touchMenu='';
 if(!container)return;
 const button=document.createElement('button');
 button.type='button';
 button.className='more-actions';
 button.setAttribute('aria-label','Actions for '+label);
 button.setAttribute('aria-haspopup','true');
 button.onclick=event=>{
  event.stopPropagation();
  const rect=button.getBoundingClientRect();
  show(target,rect.left,rect.bottom);
 };
 container.append(button);
}

let press,blockClick;
function cancel(){
 if(press)clearTimeout(press.timer);
 press=null;
}
document.addEventListener('pointerdown',event=>{
 cancel();
 blockClick=null;
 if(event.pointerType!=='touch'||!event.isPrimary)return;
 const target=targetFor(event.target);
 if(!target)return;
 const {pointerId,clientX:x,clientY:y}=event;
 press={pointerId,x,y,target,timer:setTimeout(()=>{
  if(target.isConnected){
   blockClick={pointerId,target};
   show(target,x,y);
  }
  cancel();
 },500)};
},true);
document.addEventListener('pointermove',event=>{
 if(press&&press.pointerId===event.pointerId&&Math.hypot(event.clientX-press.x,event.clientY-press.y)>10)cancel();
},true);
for(const type of ['pointerup','pointercancel','scroll','dragstart'])document.addEventListener(type,cancel,true);
window.addEventListener('blur',cancel);
// Some browsers generate both a native contextmenu and a click after a hold.
document.addEventListener('contextmenu',event=>{
 if(!event.isTrusted)return;
 const target=targetFor(event.target);
 if(target&&(press?.target===target||blockClick?.target===target)){
  event.preventDefault();event.stopImmediatePropagation();
 }
},true);
document.addEventListener('click',event=>{
 if(blockClick&&event.detail){
  event.preventDefault();event.stopImmediatePropagation();blockClick=null;
 }
},true);
const desktop=document.querySelector('#desktop-icons');
touchMenu(desktop,'desktop',desktop);
document.addEventListener('click',event=>{
 if(!mobile()||event.detail!==1||event.target.closest('input'))return;
 const icon=event.target.closest('.file-grid .drive-file');
 if(icon)icon.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
});
