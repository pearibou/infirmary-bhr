import {ensureResidentFolder,ensureUnsorted,getDriveSessionEpoch,listDriveFiles,readDriveDocument,uploadPersonFile,moveDriveFile,attachmentSources,attachmentLocation} from './drive.js?v=0.31.58';
import {noteLinks,validateLinks} from './note-links.js?v=0.31.57';
import {currentNoteText,currentNoteTime,personName} from './model.js?v=0.31.58';
import {validateCodeStatusFile,appendDocumentPages} from './code-status-print.js?v=0.31.58';
import {cleanNoteHtml} from './documents-model.js?v=0.31.58';

let hooks;
export function initAttachments(options){hooks=options;}
const node=(tag,text,cls)=>{
 const item=document.createElement(tag);
 if(tag==='button')item.type='button';
 if(text!==undefined)item.textContent=text;
 if(cls)item.className=cls;
 return item;
};
function popup(title){
 const box=node('dialog',undefined,'attachment-popup');
 box.dataset.simple='true';
 box.setAttribute('aria-label',title);
 box.append(node('div',title,'dialog-title'));
 box.onclose=()=>box.remove();
 document.body.append(box);
 return box;
}
const imageFile=f=>/^image\/(jpeg|png|webp|gif|bmp|avif)$/i.test(f.mimeType)||/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(f.name);
const pdfFile=f=>f.mimeType==='application/pdf'||/\.pdf$/i.test(f.name);
const printable=f=>imageFile(f)||pdfFile(f);
const reference=({id,name,mimeType})=>({id,name,mimeType:mimeType||'application/octet-stream'});
// Share small thumbnails across chart redraws, without retaining original blobs.
const previews=new Map(),thumbnailJobs=new WeakMap();
export function clearAttachments(){
 previews.clear();visible.disconnect();
 for(const box of document.querySelectorAll('.attachment-popup')){box.close();box.remove();}
}
const visible=new IntersectionObserver(entries=>{
 for(const entry of entries)if(entry.isIntersecting){
  visible.unobserve(entry.target);
  thumbnailJobs.get(entry.target)?.();
 }
});
function thumbnail(file){
 const button=node('button',undefined,'attachment-thumb');
 button.title=file.name;button.setAttribute('aria-label','Open '+file.name);
 button.onclick=()=>hooks.view(file);
 if(!imageFile(file)){
  const ext=pdfFile(file)?'PDF':file.name.match(/\.([a-z0-9]{1,4})$/i)?.[1]?.toUpperCase()||'FILE';
  button.append(node('span',ext,'attachment-page'));
  return button;
 }
 button.textContent='▧';
 const epoch=getDriveSessionEpoch();
 const cached=file.id&&previews.get(file.id);
 if(cached){
  const copy=node('canvas');copy.width=copy.height=88;
  copy.getContext('2d').drawImage(cached,0,0);
  button.replaceChildren(copy);return button;
 }
 thumbnailJobs.set(button,async()=>{
  if(!button.isConnected||epoch!==getDriveSessionEpoch())return;
  let url;
  try{
   const blob=file.local||(await readDriveDocument(file)).blob;
   if(!button.isConnected||epoch!==getDriveSessionEpoch())return;
   const img=new Image();
   img.src=url=URL.createObjectURL(blob);
   await img.decode();
   const canvas=node('canvas');canvas.width=canvas.height=88;
   const size=Math.min(img.naturalWidth,img.naturalHeight);
   canvas.getContext('2d').drawImage(img,(img.naturalWidth-size)/2,(img.naturalHeight-size)/2,size,size,0,0,88,88);
   if(epoch===getDriveSessionEpoch()&&button.isConnected){
    button.replaceChildren(canvas);
    if(file.id){
     const cached=node('canvas');cached.width=cached.height=88;
     cached.getContext('2d').drawImage(canvas,0,0);
     previews.set(file.id,cached);
     if(previews.size>80)previews.delete(previews.keys().next().value);
    }
   }
  }catch{button.textContent='?';button.title=file.name+' · Preview unavailable';}
  finally{if(url)URL.revokeObjectURL(url);}
 });
 visible.observe(button);
 return button;
}
export function attachmentRow(container,files,remove){
 if(!files.length)return;
 const row=node('div',undefined,'attachment-row');
 row.append(node('strong','Attachments:'));
 for(const file of files){
  const item=node('span',undefined,'attachment-item');
  item.append(thumbnail(file));
  if(remove){
   const x=node('button','×','attachment-remove');
   x.title='Remove '+file.name+' from this note only';x.setAttribute('aria-label',x.title);
   x.onclick=()=>remove(file);item.append(x);
  }
  row.append(item);
 }
 container.append(row);
}
export function attachmentControls(container,files,personId,change,printBox){
 function paint(){
  container.replaceChildren();
  const update=()=>{change();paint();};
  attachmentRow(container,files,change?file=>{files.splice(files.indexOf(file),1);update();}:null);
  if(change){
   const add=node('button','Add attachments','attachment-add');
   add.onclick=()=>pickAttachments(files,personId,items=>{files.push(...items);update();});
   const draw=node('button','Add clinical illustration','clinical-add');
   draw.onclick=async()=>{
    draw.disabled=true;
    const epoch=getDriveSessionEpoch(),box=popup('Clinical illustration');
    try{
     const {illustrate}=await import('./illustration.js?v=0.31.73');
     if(epoch!==getDriveSessionEpoch()||!box.isConnected||!container.isConnected){box.remove();return;}
     illustrate(box,file=>{
      if(epoch!==getDriveSessionEpoch())throw Error('Please reconnect.');
      files.push({local:file,name:file.name,mimeType:file.type});
      update();
     },open=>pickAttachments([],personId,items=>open(async()=>{
      if(items.length!==1)throw Error();
      return items[0].local||(await readDriveDocument(items[0])).blob;
     }),{copy:true}));
    }catch{
     if(!box.isConnected)return;
     box.append(node('p','Unable to load the illustration editor. Check your connection and retry.'));
     const close=node('button','Close');close.onclick=()=>box.close();box.append(close);box.showModal();
    }finally{draw.disabled=false;}
   };
   container.append(add,draw);
  }
  if(printBox){
   printBox.parentElement.hidden=!files.some(printable);
   printBox.parentElement.title='Append images and PDF pages only';
  }
 }
 paint();
}
export function pickAttachments(files,personId,change,{care=false,record=false,copy=false}={}){
 const box=popup(copy?'Copy a BHR illustration':record?(care?'Add advance care documents':'Add insurance documents'):'Add attachments'),epoch=getDriveSessionEpoch();
 box.innerHTML+=`
 <div class="attachment-choices"><button type="button" data-device>Upload from device…</button>
 <input hidden type="file" multiple><button type="button" data-drive>From BHR…</button></div>
 <section hidden><label>Folder<select></select></label>
 <div class="attachment-list"></div></section>
 <p role="status"></p><div class="button-row"><button data-attach disabled>Attach</button><button data-cancel>Cancel</button></div>`;
 const find=q=>box.querySelector(q),picker=find('select'),list=find('.attachment-list'),status=find('p'),input=find('input');
 if(care){
  input.accept='application/pdf,image/jpeg,image/png';
  find('.attachment-choices').after(node('small','Select PDFs, JPEGs or PNGs up to 25 MB each.'));
 }
 if(copy){
  input.accept='image/png';input.multiple=false;
  find('[data-attach]').textContent='Use copy';
 }
 const chosen=new Map();
 let request=0,inbox;
 function append(items){
  if(box.open&&epoch===getDriveSessionEpoch())change(items);
  box.close();
 }
 find('[data-device]').onclick=()=>input.click();
 input.onchange=()=>{
  if(input.files.length)append([...(copy?[]:chosen.values()),...Array.from(input.files,f=>({local:f,name:f.name,mimeType:f.type}))]);
 };
 find('[data-cancel]').onclick=()=>box.close();
 find('[data-attach]').onclick=()=>append([...chosen.values()]);
 function count(){
  find('[data-attach]').disabled=!chosen.size;
  status.textContent=chosen.size+' selected'+(!copy&&(personId||record)&&[...chosen.values()].some(f=>f.inbox)?' · UNSORTED files move to the patient folder on save.':'');
 }
 async function load(){
  const stamp=++request,id=picker.value;
  list.replaceChildren();status.textContent='Loading…';
  try{
   const entries=await listDriveFiles(id);
   if(!box.open||stamp!==request||epoch!==getDriveSessionEpoch())return;
   for(const file of entries){
    if(copy&&!/\.png$/i.test(file.name))continue;
    if(file.appProperties?.bhrDesktop||file.mimeType==='application/vnd.google-apps.shortcut')continue;
    const row=node('div',undefined,'attachment-entry'),label=node('label'),check=node('input');
    check.type='checkbox';check.checked=chosen.has(file.id)||files.some(item=>item.id===file.id);
    check.disabled=files.some(item=>item.id===file.id);
    if(care){
     try{validateCodeStatusFile({type:file.mimeType,size:Number(file.size)});}
     catch(error){check.disabled=true;check.title=error.message;}
    }
    check.onchange=()=>{
     if(copy&&check.checked){
      chosen.clear();
      for(const other of list.querySelectorAll('input:checked'))if(other!==check)other.checked=false;
     }
     if(check.checked)chosen.set(file.id,{...reference(file),source:id,inbox:id===inbox});
     else chosen.delete(file.id);
     count();
    };
    label.append(check,node('span',file.name),node('small',file.size?Math.ceil(file.size/1024)+' KB':''));
    label.title=file.name;
    // Keep preview outside the label so it never toggles the checkbox.
    const preview=node('button',undefined,'attachment-preview');
    preview.title='Preview '+file.name;
    preview.setAttribute('aria-label',preview.title);
    preview.setAttribute('aria-haspopup','dialog');
    preview.innerHTML='<svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 8V2H8 M12 2H18V8 M18 12V18H12 M8 18H2V12 M2 2L8 8 M18 2L12 8 M18 18L12 12 M2 18L8 12"/></svg>';
    preview.onclick=()=>hooks.view(reference(file));
    row.append(label,preview);
    list.append(row);
   }
   if(!list.childElementCount)list.append(node('p','No files here.'));
   count();
  }catch(error){if(stamp===request)status.textContent=error.message;}
 }
 picker.onchange=load;
 find('[data-drive]').onclick=async()=>{
  find('[data-drive]').disabled=true;status.textContent='Loading folders…';
  try{
   const person=personId&&hooks.person(personId);
   if(personId&&!person)throw Error('This person is no longer available.');
   inbox=await ensureUnsorted();
   if(!box.open||epoch!==getDriveSessionEpoch())return;
   const folders=[...(person?.driveFolders||[])].filter(f=>f.id!==inbox).sort((a,b)=>Number(b.id===person.residentFolderId)-Number(a.id===person.residentFolderId));
   for(const folder of folders)picker.add(new Option(folder.name||'Patient folder',folder.id));
   picker.add(new Option('UNSORTED',inbox));
   find('section').hidden=false;
   await load();
  }catch(error){status.textContent=error.message;find('[data-drive]').disabled=false;}
 };
 box.showModal();
}

export function attachmentPages(files,include){
 if(!include.checked)return;
 const pages=files.filter(printable);
 if(!pages.length)return;
 return async(doc,check)=>{
  for(const file of pages){
   check();
   const blob=file.local||(await readDriveDocument(file)).blob;
   check();
   await appendDocumentPages(doc,pdfFile(file)&&blob.type!=='application/pdf'?blob.slice(0,blob.size,'application/pdf'):blob,check);
  }
 };
}

// Retain successful uploads in this draft for retry. Undo file moves on failure.
// Never trash a file as part of an edit, cancellation or rollback.
export async function withAttachments(files,personId,commit,{rehoming=false,managed=null,recordFolder=null}={}){
 const epoch=getDriveSessionEpoch(),moved=[];
 const person=personId&&hooks.person(personId);
 const check=()=>{
  if(epoch!==getDriveSessionEpoch()||personId&&!hooks.person(personId))throw Error('The record or Drive connection changed. Reopen the note.');
 };
 check();
 const needsTarget=rehoming||files.some(f=>f.local||f.inbox);
 let target=recordFolder,inbox;
 if(needsTarget){
  if(person&&!recordFolder){
   const folder=managed||await ensureResidentFolder(person);
   check();hooks.link(personId,folder);target=folder.id;
  }
  if(!person||rehoming||files.some(f=>f.inbox)){
   inbox=await ensureUnsorted();check();target??=inbox;
  }
 }
 try{
  for(const file of files){
   check();
   if(file.local){
    const uploaded=await uploadPersonFile(target,file.local);
    check();
    if(!uploaded.id)throw Error('Drive did not return an attachment ID.');
    file.id=uploaded.id;delete file.local;
   }else if(file.source||rehoming){
    const parent=await attachmentLocation(file.id);check();
    if(parent===target)continue;
    if(rehoming||file.inbox){
     if(parent!==inbox)throw Error('An attachment left UNSORTED. Check its location before continuing.');
     if(person||recordFolder){
      await moveDriveFile(inbox,file.id,target,file.name);
      moved.push(file);
     }
    }else if(parent!==file.source||!hooks.person(personId)?.driveFolders?.some(f=>f.id===parent)){
     throw Error('A selected file moved. Please choose it again.');
    }
   }
  }
  check();
  const refs=files.map(reference);
  validateLinks(refs);
  return await commit(refs);
 }catch(error){
  for(const file of moved.reverse()){
   if(epoch!==getDriveSessionEpoch())break;
   try{await moveDriveFile(target,file.id,inbox,file.name);}
   catch{error.message+=' Check the attachment location before retrying.';}
  }
  throw error;
 }
}

export async function protectAttachments(files){
 const epoch=getDriveSessionEpoch();
 const remote=await attachmentSources(files);
 if(epoch!==getDriveSessionEpoch())throw Error('Connection changed.');
 const links=[];
 const seen=new Set();
 function collect(refs,title,show){
  for(const file of files)if(refs.some(f=>f.id===file.id)){
   links.push({file,title,show});
  }
 }
 for(const person of [...hooks.people(),...remote.people]){
  for(const note of person.notes){
   const key=JSON.stringify([person.id,note.id,note.edits?.at(-1)?.id]);
   if(seen.has(key))continue;
   seen.add(key);
   const refs=noteLinks(note);
   if(refs.length)collect(refs,personName(person)+' · Quick note · '+new Date(currentNoteTime(note)).toLocaleString(),body=>{
    body.append(node('p',currentNoteText(note)));attachmentRow(body,refs);
   });
  }
 }
 for(const {file,value} of remote.formal){
  const person=hooks.person(file.appProperties.personId);
  collect(value.attachments||[],(person?personName(person)+' · ':'')+file.name+' · '+new Date(value.noteAt).toLocaleString(),body=>{
   body.innerHTML=cleanNoteHtml(value.html);attachmentRow(body,value.attachments);
  });
 }
 if(!links.length)return false;
 const box=popup('Attachment in use');
 box.append(node('p','No files were deleted. Remove the attachment from the linked note before deleting the file.'));
 for(const {file,title,show} of links){
  const row=node('div',undefined,'attachment-context'),view=node('button','View note'),body=node('div');
  body.hidden=true;
  view.onclick=()=>{
   if(!body.hasChildNodes())show(body);
   body.hidden=!body.hidden;view.textContent=body.hidden?'View note':'Hide note';
  };
  row.append(node('strong',file.name),node('p',title),view,body);box.append(row);
 }
 const close=node('button','Close');close.onclick=()=>box.close();box.append(close);box.showModal();
 return true;
}
