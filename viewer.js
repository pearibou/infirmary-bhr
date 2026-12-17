import {protectAttachments} from './attachments.js?v=0.31.60';
import {printIOS,dismissIOSPrint} from './ios-print.js?v=0.31.55';
import {touchMenu} from './touch-actions.js?v=0.31.32';
import {uploadImageCopy,moveDriveFile,getWorkspaceFolder,listDriveFiles,readDriveDocument} from './drive.js?v=0.31.58';
import {showWindow,updateWindowTitle} from './windows.js?v=0.31.31';

const $=id=>document.getElementById(id);
const viewer=$('viewer'),stage=$('viewer-stage'),browser=$('drive-browser'),menu=$('drive-menu');
let session=0,listing=0,current,url,image,angle=0,scale=0;
const pending=new Set();

function save({blob,name}){
 const link=document.createElement('a');
 link.href=URL.createObjectURL(blob);
 link.download=name;
 pending.add(link.href);
 link.click();
 setTimeout(()=>{if(pending.delete(link.href))URL.revokeObjectURL(link.href);},30000);
}

export async function downloadFiles(files){
 const stamp=session;
 let failed=0;
 for(const file of files){
  try{
   const data=await readDriveDocument(file);
   if(stamp!==session)return '';
   save(data);
  }catch{
   if(stamp!==session)return '';
   failed++;
  }
 }
 return (files.length-failed)+' download(s) requested.'+(failed?' '+failed+' failed. Check your Google Drive permissions.':files.length>1?' Allow multiple downloads if prompted.':'');
}

const trash=$('desktop-trash'),confirmTrash=$('drive-trash-confirm'),remove=$('drive-delete');
let hooks,dragAction,deleting=false;
function endDrag(){
 if(!dragAction)return;
 dragAction=null;
 document.body.classList.remove('dragging-entry');
 trash.classList.remove('unsorted-drop');
}
export function initFileViewer(options){
 hooks=options;
 trash.addEventListener('dragover',event=>{
  if(!dragAction)return;
  event.preventDefault();event.dataTransfer.dropEffect='move';
  trash.classList.add('unsorted-drop');
 });
 trash.addEventListener('dragleave',()=>trash.classList.remove('unsorted-drop'));
 trash.addEventListener('drop',event=>{
  if(!dragAction)return;
  event.preventDefault();
  const action=dragAction;
  endDrag();action();
 });
 confirmTrash.onclose=()=>{
  $('drive-trash-files').replaceChildren();
  $('drive-trash-summary').textContent='';
  $('drive-trash-accept').onclick=null;
 };
}
function hideMenu(){
 menu.hidden=true;
 $('drive-menu-download').onclick=$('drive-menu-delete').onclick=null;
}
document.addEventListener('pointerdown',event=>{if(!menu.contains(event.target))hideMenu();});
document.addEventListener('keydown',event=>{if(event.key==='Escape')hideMenu();});
function context(event,action,onDelete){
 event.preventDefault();
 event.stopPropagation();
 const download=$('drive-menu-download'),del=$('drive-menu-delete');
 download.onclick=()=>{hideMenu();action();};
 del.hidden=!onDelete;
 del.onclick=()=>{hideMenu();onDelete?.();};
 menu.hidden=false;
 menu.style.left=Math.max(0,Math.min(event.clientX,innerWidth-menu.offsetWidth))+'px';
 menu.style.top=Math.max(0,Math.min(event.clientY,innerHeight-menu.offsetHeight))+'px';
 download.focus();
}

export function bindDocument(button,file){
 touchMenu(button);
 button.type='button';
 button.onclick=()=>viewDocument(file);
 button.oncontextmenu=event=>context(event,async()=>{
  const result=await downloadFiles([file]);
  if(result&&button.isConnected)$('demographics-status').textContent=result;
 });
}

export function appendFileDetails(row,file){
 const folder=file.mimeType==='application/vnd.google-apps.folder';
 const extension=file.name.match(/\.([a-z0-9]{1,12})$/i)?.[1]?.toUpperCase();
 const googleType=file.mimeType?.split('application/vnd.google-apps.')[1];
 const type=folder?'Folder':googleType?'Google '+googleType:extension||file.mimeType||'File';
 const bytes=Number(file.size);
 row.insertCell().textContent=file.createdTime?new Date(file.createdTime).toLocaleString():'—';
 row.insertCell().textContent=type;
 row.insertCell().textContent=folder||!Number.isFinite(bytes)?'—':bytes<1024?bytes+' B':bytes<1048576?(bytes/1024).toFixed(1)+' KB':(bytes/1048576).toFixed(1)+' MB';
}

function folderPicker(chart,root){
 const picker=$('chart-folder'),attach=$('chart-folder-attach');
 picker.disabled=false;
 picker.replaceChildren();
 picker.onchange=attach.onclick=null;
 $('chart-folder-label').hidden=!chart||!root;
 attach.hidden=!chart;
 if(!chart)return;
 attach.onclick=()=>{if(!deleting){browser.close();chart.attach();}};
 if(!root)return;
 for(const item of chart.folders){
  picker.add(new Option((item.name||'Drive folder')+(item.id===chart.defaultId?' (default)':''),item.id));
 }
 picker.value=root.id;
 picker.onchange=()=>{
  const selected=chart.folders.find(item=>item.id===picker.value);
  if(selected)browseFolder([selected],chart);
 };
}

export async function browseFolder(path,chart=null){
 if(deleting)return;
 hideMenu();endDrag();remove.disabled=true;remove.onclick=null;
 const folder=path.at(-1),stamp=++listing,list=$('drive-list'),download=$('drive-download');
 const feedback=$('drive-feedback'),selected=new Set();
 folderPicker(chart,path[0]);
 const upload=$('chart-folder-upload');
 upload.hidden=!chart||!folder;
 upload.onclick=chart&&folder?()=>{if(!deleting)chart.upload(folder);}:null;
 const name=folder?.name||'Drive folder';
 $('drive-title').textContent=chart?'Documents — '+chart.name+(path.length>1?' / '+name:''):name;
 const link=$('drive-folder-link');
 link.hidden=!folder;
 if(folder)link.href='https://drive.google.com/drive/folders/'+encodeURIComponent(folder.id);
 else link.removeAttribute('href');
 $('drive-back').disabled=path.length<=1;
 $('drive-back').onclick=path.length>1?()=>browseFolder(path.slice(0,-1),chart):null;
 download.disabled=true;
 download.onclick=null;
 list.replaceChildren();
 $('drive-details').scrollTop=0;
 feedback.textContent=folder?'Loading…':'No folders attached to this person.';
 updateWindowTitle(browser);
 showWindow(browser);
 if(!folder)return;
 try{
  const files=await listDriveFiles(folder.id,true);
  if(stamp!==listing)return;
  feedback.textContent=files.length?'':'This folder is empty.';
  let busy=false;
  const canTrash=!path.some(item=>item.id===getWorkspaceFolder());
  const rows=new Map();
  const update=()=>{
   $('chart-folder').disabled=deleting;
   download.disabled=busy||!selected.size;
   remove.disabled=download.disabled||!canTrash;
  };
  function promptTrash(targets){
   if(!canTrash||busy||!targets.length||stamp!==listing||!browser.open)return;
   $('drive-trash-summary').textContent='Remove '+targets.length+' file'+(targets.length===1?'':'s')+' from '+(folder.name||'this folder')+'?';
   $('drive-trash-files').replaceChildren(...targets.map(file=>{
    const item=document.createElement('li');item.textContent=file.name;return item;
   }));
   $('drive-trash-accept').onclick=async()=>{
    confirmTrash.close();
    if(busy||stamp!==listing)return;
    const epoch=session,failures=[];
    busy=deleting=true;hooks.busy(true);update();
    feedback.textContent='Moving files to Trash…';
    try{
     if(await protectAttachments(targets)){feedback.textContent='Deletion canceled. An attachment is in use.';return;}
     for(const file of targets){
      if(epoch!==session)return;
      try{
       if(hooks.linked(file.id))throw new Error('Still linked to a chart. Detach or replace the document first.');
       await moveDriveFile(folder.id,file.id,null,file.name);
       if(epoch!==session)return;
       selected.delete(file);
       rows.get(file).remove();rows.delete(file);
       if(current?.file.id===file.id){
        viewer.close();
        document.querySelector('#window-dock [data-window="viewer"]')?.remove();
        resetViewer();$('viewer-download').onclick=null;
       }
      }catch(error){failures.push(file.name+': '+error.message);}
     }
     if(stamp===listing)feedback.textContent=(targets.length-failures.length)+' moved to Google Drive Trash. '+failures.join(' · ');
    }catch(error){feedback.textContent=error.message;}finally{
     if(epoch===session){busy=deleting=false;hooks.busy(false);if(stamp===listing)update();}
    }
   };
   confirmTrash.showModal();
  }
  remove.onclick=()=>promptTrash([...selected]);
  download.onclick=async()=>{
   if(busy)return;
   busy=true;update();
   feedback.textContent='Preparing downloads…';
   const result=await downloadFiles([...selected]);
   if(stamp===listing){feedback.textContent=result;busy=false;update();}
  };
  for(const file of files){
   const row=list.insertRow(),selection=row.insertCell(),button=document.createElement('button');
   button.textContent=file.name;
   if(file.mimeType==='application/vnd.google-apps.folder'){
    button.textContent='▸ '+file.name;
    button.onclick=()=>browseFolder([...path,file],chart);
   }else{
    rows.set(file,row);
    row.draggable=canTrash;
    row.ondragstart=event=>{
     if(busy||!canTrash){event.preventDefault();return;}
     dragAction=()=>promptTrash([file]);
     event.dataTransfer.setData('application/x-bhr-folder-file','file');
     event.dataTransfer.effectAllowed='move';
     document.body.classList.add('dragging-entry');
    };
    row.ondragend=endDrag;
    const check=document.createElement('input');
    check.type='checkbox';
    check.setAttribute('aria-label','Select '+file.name);
    check.onchange=()=>{check.checked?selected.add(file):selected.delete(file);update();};
    selection.append(check);
    touchMenu(row,file.name,selection);
    button.onclick=()=>viewDocument(file,parent=>{
     if(parent===folder.id&&browser.open&&stamp===listing)browseFolder(path,chart);
    });
    row.oncontextmenu=event=>{
     if(!selected.has(file)){
      selected.clear();
      for(const input of list.querySelectorAll('input'))input.checked=false;
      check.checked=true;check.onchange();
     }
     context(event,()=>download.click(),canTrash?()=>remove.click():null);
    };
   }
   row.insertCell().append(button);
   appendFileDetails(row,file);
  }
 }catch(error){if(stamp===listing)feedback.textContent=error.message;}
}

function resetViewer(){
 current?.closeEditor?.();
 if(window.bhrIOS)dismissIOSPrint(stage);
 current?.dispose?.();
 current=image=null;
 stage.replaceChildren();
 if(url)URL.revokeObjectURL(url);
 url=null;
 $('viewer-drive').removeAttribute('href');
 $('viewer-name').textContent=$('viewer-feedback').textContent='';
 $('viewer-image-tools').hidden=$('viewer-print').hidden=true;
 $('viewer-download').disabled=true;
 angle=scale=0;
}
function layoutImage(){
 if(!image?.naturalWidth)return;
 const w=image.naturalWidth,h=image.naturalHeight,sideways=angle%180;
 const width=sideways?h:w,height=sideways?w:h;
 const ratio=scale||Math.min(stage.clientWidth/width,stage.clientHeight/height);
 Object.assign(image.parentNode.style,{width:width*ratio+'px',height:height*ratio+'px'});
 Object.assign(image.style,{width:w*ratio+'px',height:h*ratio+'px',transform:'translate(-50%,-50%) rotate('+angle+'deg)'});
}
new ResizeObserver(layoutImage).observe(stage);
function zoom(factor){
 if(image?.naturalWidth){scale=Math.min(12,Math.max(.01,image.width/image.naturalWidth*factor));layoutImage();}
}
$('viewer-in').onclick=()=>zoom(1.25);
$('viewer-out').onclick=()=>zoom(.8);
$('viewer-fit').onclick=()=>{scale=0;layoutImage();};
$('viewer-rotate').onclick=()=>{angle=(angle+90)%360;layoutImage();};
$('viewer-max').onclick=()=>{$('viewer-max').textContent=viewer.classList.toggle('viewer-full')?'Restore':'Maximize';};
$('viewer-print').onclick=()=>{
 if(window.bhrIOS){
  const doc=image?document.implementation.createHTMLDocument():stage.querySelector('iframe')?.contentDocument;
  if(!doc)return;
  if(image){
   const copy=document.createElement('img');
   copy.src=url;
   copy.style.cssText='display:block;width:100%;height:98vh;object-fit:contain';
   doc.body.style.margin='0';
   doc.body.append(copy);
  }
  printIOS(stage,doc,()=>{}).catch(()=>{$('viewer-feedback').textContent='Could not prepare the document for printing.';});
  return;
 }
 if(!image){stage.querySelector('iframe')?.contentWindow.print();return;}
 const paper=document.createElement('iframe');
 paper.style.cssText='position:absolute;width:1px;height:1px;border:0';
 stage.append(paper);
 const doc=paper.contentDocument,copy=doc.createElement('img');
 doc.body.style.margin='0';
 copy.style.cssText='display:block;width:100vw;height:98vh;object-fit:contain';
 copy.onload=()=>{if(paper.isConnected)paper.contentWindow.print();};
 paper.contentWindow.onafterprint=()=>paper.remove();
 doc.body.append(copy);
 copy.src=url;
};

function frame(src,title){
 const item=document.createElement('iframe');
 item.title=title;
 item.referrerPolicy='no-referrer';
 item.src=src;
 stage.replaceChildren(item);
 return item;
}

// Copies without Drive identity stay read-only. Only validated BHR content
// goes through the application readers. Other text is always literal.
function previewCopy(text,doc){
 let value;
 try{value=JSON.parse(text);}catch{return false;}
 const reader=hooks?.previews.get(value?.kind);
 if(!reader)return false;
 const root=doc.createElement('article');
 try{reader(value,root);}catch{return false;}
 const css=doc.createElement('style');
 css.textContent=`
  body{font:15px/1.5 Arial,sans-serif;max-width:48rem;margin:auto;padding:14px;overflow-wrap:anywhere}
  section{border-top:1px solid #999;margin-top:12px}
  h2,h3,h4,p{margin:8px 0}
  div,p,dd{white-space:pre-wrap}
  dl{display:grid;grid-template-columns:fit-content(40%) minmax(0,1fr);gap:4px 12px}
  dt{font-weight:bold}dd{margin:0}
  img,svg{width:36px;height:36px;vertical-align:middle;margin-right:8px}
  .calendar-reading-appointment{border:1px solid #aaa;padding:8px;margin:8px 0}
 `;
 doc.head.append(css);
 doc.body.append(root);
 return true;
}

$('viewer-edit').onclick=async()=>{
 const request=current,button=$('viewer-edit'),feedback=$('viewer-feedback');
 if(!request||request.file.local||!image?.naturalWidth||request.closeEditor)return;
 button.disabled=true;
 try{
  const {editImage}=await import('./image-editor.js?v=0.31.56');
  if(request!==current)return;
  request.closeEditor=editImage({
   image,angle,name:request.file.name,download:save,
   finish:()=>{request.closeEditor=null;},
   async upload(copy){
    if(current!==request)throw Error('Reopen the image.');
    hooks.busy(true);
    try{
     const parent=await uploadImageCopy(request.file,copy);
     if(current!==request)return;
     feedback.textContent='Saved '+copy.name+' in the original folder.';
     request.refresh?.(parent);
    }finally{hooks.busy(false);}
   }
  });
 }catch{if(current===request)feedback.textContent='Cannot edit this image. Try downloading it instead.';}
 finally{button.disabled=false;}
};

export async function viewDocument(file,refresh){
 if(hooks?.openNative(file))return;
 resetViewer();
 const request=current={file,refresh};
 const feedback=$('viewer-feedback'),download=$('viewer-download');
 $('viewer-edit').hidden=Boolean(file.local);
 $('viewer-name').textContent=file.name;
 $('viewer-drive').hidden=Boolean(file.local);
 $('viewer-drive').href='https://drive.google.com/open?id='+encodeURIComponent(file.id);
 updateWindowTitle(viewer);
 if(document.querySelector('dialog:modal')&&!viewer.matches(':modal')){
  if(viewer.open)viewer.close();
  viewer.showModal();
 }
 showWindow(viewer);
 feedback.textContent='Loading…';
 download.onclick=async()=>{
  if(request.data)return save(request.data);
  download.disabled=true;
  const result=await downloadFiles([file]);
  if(request===current){feedback.textContent=result;download.disabled=false;}
 };
 const ext=file.name.split('.').pop().toLowerCase();
 const json=ext==='json'||file.mimeType?.split(';')[0]==='application/json';
 const google=file.mimeType?.startsWith('application/vnd.google-apps.');
 if(!file.local&&!google&&!json&&!/^(pdf|png|jpe?g|webp|gif|bmp|avif|txt|csv|log|json|md)$/.test(ext)&&
    !/^(application\/pdf|image\/|text\/plain)/.test(file.mimeType||'')){
  download.disabled=false;
  feedback.textContent='Drive preview requires access in this browser. If unavailable, use Download.';
  frame('https://drive.google.com/file/d/'+encodeURIComponent(file.id)+'/preview',file.name);
  return;
 }
 try{
  const data=file.local?{blob:file.local,name:file.name}:await readDriveDocument(file);
  if(current!==request)return;
  request.data=data;
  download.disabled=false;
  feedback.textContent='';
  const blob=data.blob;
  // Never render uploaded HTML or SVG as a same-origin document.
  if(await blob.slice(0,5).text()==='%PDF-'){
   if(current!==request)return;
   if(document.documentElement.dataset.interface==='mobile'){
    try{
     const {showMobilePdf}=await import('./mobile-pdf.js?v=0.31.35');
     if(current!==request)return;
     const data=await blob.arrayBuffer();
     if(current===request)await showMobilePdf(data,stage,feedback,request);
    }catch{
     if(current===request)feedback.textContent='PDF preview unavailable. Try Download or Open in Drive.';
    }
    return;
   }
   url=URL.createObjectURL(blob.slice(0,blob.size,'application/pdf'));
   frame(url,file.name);
   feedback.textContent='Use the PDF toolbar to print or zoom.';
  }else if(current===request){
   if(/^(png|jpe?g|webp|gif|bmp|avif)$/.test(ext)||blob.type.startsWith('image/')){
    url=URL.createObjectURL(blob.slice(0,blob.size,'application/octet-stream'));
    image=document.createElement('img');
    image.alt=file.name;
    image.onload=()=>{if(current===request){layoutImage();$('viewer-image-tools').hidden=$('viewer-print').hidden=false;}};
    image.onerror=()=>{if(current===request)feedback.textContent='Image unavailable. Use Download.';};
    const box=document.createElement('div');
    box.append(image);stage.append(box);
    image.src=url;
   }else if(json||/^(txt|csv|log|md)$/.test(ext)||blob.type.startsWith('text/plain')){
    const text=await blob.slice(0,2000000).text();
    if(current!==request)return;
    const doc=frame('about:blank',file.name).contentDocument;
    if(blob.size<=2000000&&(json||text.trimStart().startsWith('{'))&&previewCopy(text,doc)){
     feedback.textContent='Read-only BHR preview';
     $('viewer-print').hidden=false;
     return;
    }
    const pre=doc.createElement('pre');
    pre.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere';
    pre.textContent=text;doc.body.append(pre);
    if(blob.size>2000000)feedback.textContent='Showing the first 2 MB. Download for the complete text.';
    else $('viewer-print').hidden=false;
   }else feedback.textContent='No preview available. Use Download.';
  }
 }catch(error){if(current===request){feedback.textContent=error.message;download.disabled=false;}}
}

function resetBrowser(){
 folderPicker(null);
 $('chart-folder-upload').onclick=null;
 $('chart-folder-upload').hidden=true;
 endDrag();remove.onclick=null;
 if(confirmTrash.open)confirmTrash.close();
 listing++;
 $('drive-list').replaceChildren();
 $('drive-title').textContent=$('drive-feedback').textContent='';
 $('drive-folder-link').removeAttribute('href');
 $('drive-back').onclick=$('drive-download').onclick=null;
}
for(const win of [viewer,browser]){
 win.addEventListener('close',()=>{
  if(win.open||document.querySelector('#window-dock [data-window="'+win.id+'"]'))return;
  hideMenu();
  if(win===viewer){resetViewer();$('viewer-download').onclick=null;}
  else resetBrowser();
 });
}
export function clearViewer(){
 session++;
 if(deleting){deleting=false;hooks.busy(false);}
 hideMenu();
 for(const win of [viewer,browser]){
  win.close();
  document.querySelector('#window-dock [data-window="'+win.id+'"]')?.remove();
 }
 resetViewer();resetBrowser();
 $('viewer-download').onclick=null;
 for(const href of pending)URL.revokeObjectURL(href);
 pending.clear();
}
