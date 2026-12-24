import {protectAttachments} from './attachments.js?v=0.31.73';
import {touchMenu} from './touch-actions.js?v=0.31.32';
import {viewDocument,downloadFiles,appendFileDetails} from './viewer.js?v=0.31.73';
import {ensureUnsorted,listDriveFiles,moveDriveFile,ensureResidentFolder,uploadPersonFile} from './drive.js?v=0.31.58';
import {showWindow} from './windows.js?v=0.31.31';
import {personSelectionLabel} from './model.js?v=0.31.58';

const $=id=>document.getElementById(id);
const selected=new Set();
let hooks,active=false,epoch=0,busy=false,folder,files=[],gesture,dragging=false,action;
const status=text=>{$('unsorted-status').textContent=text;};
function controls(){
 for(const button of document.querySelectorAll('#unsorted-dialog button,#unsorted-action button,#unsorted-action select'))button.disabled=busy;
 $('unsorted-count').textContent=selected.size+' selected';
 $('unsorted-clear').disabled=busy||!selected.size;
 $('unsorted-attach').disabled=$('unsorted-delete').disabled=busy||!selected.size;
}
function paintSelection(){
 for(const row of $('unsorted-list').rows){
  const checked=selected.has(row.dataset.id);
  row.classList.toggle('unsorted-selected',checked);
  row.querySelector('input').checked=checked;
 }
 controls();
}
function render(){
 const body=$('unsorted-list');body.replaceChildren();
 for(const file of files){
  const row=body.insertRow();row.dataset.id=file.id;
  const check=document.createElement('input');check.type='checkbox';check.setAttribute('aria-label','Select '+file.name);
  check.onchange=()=>{check.checked?selected.add(file.id):selected.delete(file.id);paintSelection();};
  row.insertCell().append(check);
  const name=row.insertCell();
  const link=document.createElement('a');link.href='https://drive.google.com/open?id='+encodeURIComponent(file.id);link.target='_blank';link.rel='noopener noreferrer';link.textContent=file.name;link.draggable=false;
  link.onclick=event=>{event.preventDefault();if(!busy)viewDocument(file,parent=>{if(parent===folder&&$('unsorted-dialog').open)run(refresh);});};name.append(link);name.draggable=true;name.title='Drag to Trash';
  name.ondragstart=event=>{
   if(busy){event.preventDefault();return;}
   if(!selected.has(file.id)){selected.clear();selected.add(file.id);paintSelection();}
   dragging=true;event.dataTransfer.setData('application/x-bhr-unsorted','files');event.dataTransfer.effectAllowed='move';
   document.body.classList.add('dragging-entry');
  };
  name.ondragend=stopDrag;
  appendFileDetails(row,file);
  touchMenu(row,file.name,row.cells[0]);
  row.oncontextmenu=event=>{
   event.preventDefault();if(busy)return;
   if(!selected.has(file.id)){selected.clear();selected.add(file.id);paintSelection();}
   const menu=$('unsorted-menu');menu.hidden=false;
   menu.style.left=Math.max(0,Math.min(event.clientX,innerWidth-menu.offsetWidth))+'px';
   menu.style.top=Math.max(0,Math.min(event.clientY,innerHeight-menu.offsetHeight))+'px';
   menu.querySelector('button').focus();
  };
 }
 paintSelection();
}
async function run(work){
 if(!active||busy)return;
 const stamp=epoch;
 const check=()=>{if(stamp!==epoch||!active)throw new Error('Connection changed.');};
 busy=true;hooks.busy(true);controls();status('');
 try{await work(check);}catch(error){if(stamp===epoch)status(error.message);}
 finally{if(stamp===epoch){busy=false;hooks.busy(false);controls();}}
}
async function refresh(check){
 const id=await ensureUnsorted();check();
 const loaded=await listDriveFiles(id);check();
 folder=id;files=loaded;
 for(const id of selected)if(!files.some(file=>file.id===id))selected.delete(id);
 render();status(files.length?files.length+' files':'No files in UNSORTED.');
}
function stopDrag(){
 dragging=false;
 document.body.classList.remove('dragging-entry');
 $('desktop-trash').classList.remove('unsorted-drop');
}
function promptAction(kind){
 $('unsorted-menu').hidden=true;
 if(!active||busy||!selected.size)return;
 action={kind,files:files.filter(file=>selected.has(file.id))};
 $('unsorted-action-title').textContent=kind==='attach'?'Attach to person’s record':'Move files to Google Drive Trash?';
 $('unsorted-action-list').replaceChildren(...action.files.map(file=>{
  const item=document.createElement('li');item.textContent=file.name;return item;
 }));
 const picker=$('unsorted-person');
 picker.replaceChildren();
 picker.closest('label').hidden=picker.disabled=kind!=='attach';
 if(kind==='attach'){
  picker.add(new Option('Choose a person…',''));
  for(const person of hooks.people())picker.add(new Option(personSelectionLabel(person),person.id));
 }
 $('unsorted-confirm').textContent=kind==='attach'?'Attach':'Move to Trash';
 $('unsorted-action').showModal();
}
export function initUnsorted(options){
 hooks=options;
 const dialog=$('unsorted-dialog'),picker=$('unsorted-upload-input'),trash=$('desktop-trash');
 const open=()=>{if(active){showWindow(dialog);run(refresh);}};
 $('unsorted-icon').ondblclick=open;
 $('unsorted-icon').onkeydown=event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();open();}};
 $('unsorted-upload').onclick=()=>picker.click();
 $('unsorted-clear').onclick=()=>{selected.clear();paintSelection();};
 $('unsorted-refresh').onclick=()=>run(refresh);
 picker.onchange=()=>{
  const uploads=[...picker.files];picker.value='';
  run(async check=>{
   const id=await ensureUnsorted();check();
   const failures=[];
   for(const file of uploads){
    status('Uploading '+file.name+'…');
    try{await uploadPersonFile(id,file);}catch(error){failures.push(file.name+': '+error.message);}
    check();
   }
   await refresh(check);
   if(failures.length)status(failures.join(' · '));
  });
 };
 $('unsorted-menu-download').onclick=()=>{
  $('unsorted-menu').hidden=true;
  run(async check=>{const message=await downloadFiles(files.filter(file=>selected.has(file.id)));check();status(message);});
 };
 $('unsorted-attach').onclick=$('unsorted-menu-attach').onclick=()=>promptAction('attach');
 $('unsorted-delete').onclick=$('unsorted-menu-delete').onclick=()=>promptAction('trash');
 $('unsorted-confirm').onclick=()=>{
  const request=action;if(!request)return;
  const person=request.kind==='attach'?hooks.people().find(person=>person.id===$('unsorted-person').value):null;
  if(request.kind==='attach'&&!person){$('unsorted-person').focus();return;}
  $('unsorted-action').close();
  run(async check=>{
   if(request.kind==='trash'&&await protectAttachments(request.files)){status('Deletion canceled. An attachment is in use.');return;}
   const destination=person&&request.kind==='attach'?await ensureResidentFolder(person):null;
   check();
   if(destination)await hooks.link(person.id,destination);
   check();
   const failures=[];
   for(const file of request.files){
    try{await moveDriveFile(folder,file.id,destination?.id);selected.delete(file.id);}
    catch(error){failures.push(file.name+': '+error.message);}
    check();
   }
   await refresh(check);
   status(failures.length?failures.join(' · '):destination?'Files attached to the person’s record.':'Files moved to Google Drive Trash.');
  });
 };
 const list=$('unsorted-list');
 list.onpointerdown=event=>{
  const row=event.target.closest('tr');
  if(event.pointerType==='touch'||event.target.closest('.more-actions'))return;
  if(busy||!row||event.button!==0||event.target.closest('a,input,[draggable=true]'))return;
  event.preventDefault();
  gesture={start:row.rowIndex,base:event.ctrlKey||event.metaKey?new Set(selected):new Set()};
  selectRange(row);
 };
 function selectRange(row){
  selected.clear();
  for(const id of gesture.base)selected.add(id);
  for(const item of list.rows)if(item.rowIndex>=Math.min(gesture.start,row.rowIndex)&&item.rowIndex<=Math.max(gesture.start,row.rowIndex))selected.add(item.dataset.id);
  paintSelection();
 }
 list.onpointermove=event=>{const row=event.target.closest('tr');if(gesture&&row&&event.buttons===1)selectRange(row);};
 window.addEventListener('pointerup',()=>{gesture=null;});
 window.addEventListener('pointercancel',()=>{gesture=null;});
 document.addEventListener('pointerdown',event=>{if(!event.target.closest('#unsorted-menu'))$('unsorted-menu').hidden=true;});
 document.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||$('unsorted-menu').hidden)return;
  event.preventDefault();event.stopPropagation();
  $('unsorted-menu').hidden=true;
  dialog.querySelector('.dialog-title').focus();
 },true);
 trash.addEventListener('dragover',event=>{if(dragging){event.preventDefault();event.dataTransfer.dropEffect='move';trash.classList.add('unsorted-drop');}});
 trash.addEventListener('dragleave',()=>trash.classList.remove('unsorted-drop'));
 trash.addEventListener('drop',event=>{if(dragging){event.preventDefault();stopDrag();promptAction('trash');}});
}
export function unsortedSession(ready){
 if(active===ready)return;
 active=ready;epoch++;
 if(ready)return;
 busy=false;files=[];folder=undefined;selected.clear();action=gesture=null;stopDrag();hooks.busy(false);
 $('unsorted-menu').hidden=true;$('unsorted-upload-input').value='';$('unsorted-action-list').replaceChildren();$('unsorted-person').replaceChildren();
 for(const id of ['unsorted-dialog','unsorted-action']){
  if($(id).open)$(id).close();
  document.querySelector(`#window-dock [data-window="${id}"]`)?.remove();
 }
 render();status('');
}
