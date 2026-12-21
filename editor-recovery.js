import {showWindow} from './windows.js?v=0.31.31';

// The live form is the draft. Retain its actual row nodes (including incomplete
// fields, rich text, row IDs and handlers) when session teardown detaches them.
// Only the caller's private tab memory holds the returned restore function.
export function captureEditor(app,rowsId,resume){
 const dialog=document.getElementById(app+'-dialog');
 const panel=document.getElementById(app+'-editor');
 const rows=document.getElementById(rowsId),children=[...rows.children];
 const fields=[...panel.querySelectorAll('input,textarea,select')]
  .filter(input=>!rows.contains(input)).map(input=>[input,input.value,input.checked]);
 const minimized=!!document.querySelector('#window-dock [data-window="'+dialog.id+'"]');
 const open=dialog.open,archive=dialog.classList.contains('archive-open');
 const scroll=[dialog,...dialog.querySelectorAll('*')].filter(e=>e.scrollTop||e.scrollLeft)
  .map(e=>[e,e.scrollLeft,e.scrollTop]);
 const target=dialog.contains(document.activeElement)?document.activeElement:null;
 const selection=getSelection();
 const range=target&&selection?.rangeCount&&target.contains(selection.anchorNode)&&target.contains(selection.focusNode)
  ?[selection.anchorNode,selection.anchorOffset,selection.focusNode,selection.focusOffset]:null;
 const caret=target?.selectionStart!=null?[target.selectionStart,target.selectionEnd,target.selectionDirection]:null;
 return {front:!!target,restore(){
  rows.replaceChildren(...children);
  for(const [input,value,checked] of fields){
   input.value=value;
   if(input.type==='checkbox')input.checked=checked;
  }
  resume();
  dialog.classList.toggle('archive-open',archive);
  if(archive){
   const button=document.getElementById(app+'-switch-pane');
   button.textContent='← Return';button.setAttribute('aria-expanded','true');
  }
  if(open||minimized)showWindow(dialog);
  if(minimized)dialog.querySelector('.window-control').click();
  if(open&&target?.isConnected){
   target.focus({preventScroll:true});
   if(caret)target.setSelectionRange(...caret);
   if(range&&range[0].isConnected&&range[2].isConnected)getSelection().setBaseAndExtent(...range);
  }
  for(const [el,x,y] of scroll)el.scrollTo(x,y);
 }};
}

// Never retry a failed write automatically. Let the editor explicitly fork a
// conflicting draft while retaining incomplete fields and the original dates.
export function offerCopy(app,user,editor){
 const button=document.getElementById(app+'-recover-copy');
 button.hidden=false;
 button.onclick=()=>{
  const author=user();
  if(!author)return;
  const input=document.getElementById(app+'-name');
  input.value=('Copy of '+input.value).slice(0,input.maxLength);
  const value=editor[app];
  editor[app]={...value,id:crypto.randomUUID(),createdAt:new Date().toISOString(),createdById:author.id,createdBy:author.name};
  editor.file=null;
  button.hidden=true;
  button.onclick=null;
  input.dispatchEvent(new Event('input',{bubbles:true}));
  document.getElementById(app+'-status').textContent='Separate draft created. Review it and save to create a new file.';
  input.focus();
 };
}
