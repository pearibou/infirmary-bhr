import {archiveSwitch} from './mobile-archive.js?v=0.31.49';
const showDocument=archiveSwitch('fax');
import {getCurrentUser,hasDriveAccess,listFaxCovers,readFaxCover,saveFaxCover,trashFaxCover} from './drive.js?v=0.31.58';
import {organizationBranding,organizationPhone} from './organization.js?v=0.31.58';
import {printDocument} from './printing.js?v=0.31.58';
import {showWindow} from './windows.js?v=0.31.31';
import {FAX_PARTIES,FAX_FIELDS,FAX_NOTICE,faxDateTime,formatFaxDate,faxPartyLabel,validateFax,faxSections} from './fax-model.js?v=0.31.21';

const $=id=>document.getElementById(id);
const make=(tag,text)=>{const element=document.createElement(tag);if(text!==undefined)element.textContent=text;return element;};
const dialog=$('fax-dialog'),form=$('fax-form'),deleteDialog=$('fax-delete-dialog');
let hooks,active=false,epoch=0,busy=false,dirty=false,selected=null,editing=null,archive=[];
const status=text=>{$('fax-status').textContent=text;};

function controls(){
 for(const button of [...dialog.querySelectorAll('button'),...deleteDialog.querySelectorAll('button')])button.disabled=busy;
 for(const input of form.querySelectorAll('input,textarea'))input.disabled=busy;
 $('fax-edit').hidden=$('fax-delete').hidden=$('fax-copy').hidden=$('fax-print').hidden=!selected||Boolean(editing);
 $('fax-save').hidden=$('fax-discard').hidden=!editing;
}
async function run(work){
 if(!active||busy)return;
 const stamp=epoch;
 const check=()=>{if(!active||stamp!==epoch||!hasDriveAccess())throw new Error('Reconnect Google Drive to use Fax Cover Sheet.');};
 busy=true;hooks.busy(true);controls();status('');
 try{check();await work(check);}catch(error){if(stamp===epoch)status(error.message);}
 finally{if(stamp===epoch){busy=false;hooks.busy(false);controls();}}
}
function canSwitch(){
 if(!dirty)return true;
 status('Save or discard the current draft before switching cover sheets.');
 return false;
}
function renderArchive(){
 const list=$('fax-archive');list.replaceChildren();
 if(!archive.length)list.append(make('p','No saved cover sheets.'));
 for(const file of [...archive].sort((a,b)=>(b.appProperties?.date||'').localeCompare(a.appProperties?.date||'')||b.id.localeCompare(a.id))){
  const label=file.name.replace(/^Fax cover .*? — /,'').replace(/\.json$/,'');
  const button=make('button',[formatFaxDate(file.appProperties?.date),label].filter(Boolean).join(' · '));
  button.type='button';button.setAttribute('aria-pressed',String(selected?.file.id===file.id));
  button.onclick=()=>{if(canSwitch())run(async check=>{
   const loaded=await readFaxCover(file.id);
   check();selected=loaded;editing=null;dirty=false;render();
  });};
  list.append(button);
 }
 controls();
}
async function refresh(check){
 const files=await listFaxCovers();check();archive=files;renderArchive();
}
export function previewFaxFile(fax,reader){
 validateFax(fax);
 reader.append(make('h2','Fax Cover Sheet'));
 renderFax(fax,reader);
}
function renderFax(fax,reader){
  for(const section of faxSections(fax)){
   const block=make('section');
   if(section.fullWidth)block.classList.add('fax-wide');
   if(section.notice)block.classList.add('fax-notice');
   if(section.title)block.append(make('h3',section.title));
   if(section.fields){
    const list=make('dl');
    for(const [label,value] of section.fields)list.append(make('dt',label),make('dd',value));
    block.append(list);
   }
   for(const line of section.lines||[])block.append(make('p',line));
   reader.append(block);
  }
}
function render(){
 showDocument(Boolean(editing||selected));
 form.hidden=!editing;
 $('fax-reader').hidden=Boolean(editing);
 const reader=$('fax-reader');reader.replaceChildren();
 if(editing){
  for(const field of form.querySelectorAll('[name]')){
   const [party,key]=field.name.split('.');
   field.value=key?editing[party][key]||'':editing[party]||'';
  }
  $('fax-date-preview').textContent=formatFaxDate(editing.dateTime);
 }else if(selected){
  renderFax(selected.fax,reader);
 }else reader.append(make('p','Create a cover sheet or choose one from the archive.'));
 renderArchive();
}
function begin(copy=false){
 if(!canSwitch())return;
 const organization=hooks.organization()||{};
 const user=getCurrentUser();
 const sender={
  name:user?.name||'',organization:organization.name||$('fax-brand-name').textContent,
  address:organization.address||'',fax:organization.fax||'',email:organization.email||'',
  phone:organizationPhone(organization).slice(0,240)
 };
 editing={kind:'bhr-fax-cover',version:1,id:crypto.randomUUID(),dateTime:faxDateTime(),pages:'',subject:'',message:'',
  recipient:copy?structuredClone(selected.fax.recipient):{},sender};
 dirty=true;status('');render();
 form.elements['recipient.name'].focus();
}
function collect(){
 const data=new FormData(form);
 const fax={...editing,recipient:{},sender:{}};
 for(const [name,value] of data){
  const [party,key]=name.split('.');
  if(key)fax[party][key]=value.trim();
  else fax[name]=value.trim();
 }
 return validateFax(fax);
}
export function openFaxFile(file){
 if(!active||busy)return false;
 showWindow(dialog);
 if(canSwitch())open(file.id);
 return true;
}
async function open(fileId=null){
 if(!active)return;
 showWindow(dialog);
 if(busy)return;
 await run(async check=>{
  const brand=await organizationBranding();check();
  $('fax-brand-name').textContent=brand.name;$('fax-logo').src=brand.logo;
  if(fileId){
   const loaded=await readFaxCover(fileId);
   check();selected=loaded;editing=null;dirty=false;render();
  }
  await refresh(check);
 });
}
export function initFax(options){
 hooks=options;
 for(const [party,title] of Object.entries(FAX_PARTIES)){
  const section=make('section');section.append(make('h3',title));
  for(const key of [...Object.keys(FAX_FIELDS),...(party==='sender'?['address']:[])]){
   const label=make('label',faxPartyLabel(party,key)),input=make(key==='address'?'textarea':'input');
   if(key==='address')input.rows=3;
   input.name=party+'.'+key;input.maxLength=240;
   if(['fax','phone'].includes(key))input.type='tel';
   if(key==='email')input.inputMode='email';
   label.append(input);section.append(label);
  }
  $('fax-editor-parties').append(section);
 }
 $('fax-editor-notice').textContent=FAX_NOTICE;
 $('fax-icon').ondblclick=()=>open();
 $('fax-icon').onkeydown=event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();open();}};
 $('fax-new').onclick=()=>begin();
 $('fax-copy').onclick=()=>begin(true);
 $('fax-refresh').onclick=()=>run(refresh);
 $('fax-edit').onclick=()=>{if(canSwitch()){editing=structuredClone(selected.fax);status('');render();}};
 $('fax-discard').onclick=()=>{editing=null;dirty=false;status('');render();};
 form.oninput=()=>{dirty=true;$('fax-date-preview').textContent=formatFaxDate(form.elements.dateTime.value);};
 form.onsubmit=event=>{
  event.preventDefault();
  if(!editing||busy)return;
  let fax;
  try{fax=collect();}catch(error){status(error.message);return;}
  const baseline=selected?.fax.id===fax.id?selected.file:null;
  run(async check=>{
   const file=await saveFaxCover(fax,baseline);check();
   selected={file,fax};archive=[...archive.filter(item=>item.id!==file.id),file];
   editing=null;dirty=false;render();status('Cover sheet saved.');
  });
 };
 $('fax-delete').onclick=()=>{
  if(!active||busy||!selected||editing)return;
  $('fax-delete-subject').textContent=formatFaxDate(selected.fax.dateTime)+' · '+(selected.fax.recipient.name||'Recipient not recorded');
  $('fax-delete-error').textContent='';
  deleteDialog.showModal();
  deleteDialog.querySelector('[data-close]').focus();
 };
 $('fax-delete-confirm').onclick=()=>{
  if(!deleteDialog.open||!selected||editing)return;
  const file=selected.file;
  $('fax-delete-error').textContent='';
  run(async check=>{
   try{await trashFaxCover(file);check();}
   catch(error){check();$('fax-delete-error').textContent=error.message;return;}
   archive=archive.filter(item=>item.id!==file.id);
   selected=null;deleteDialog.close();render();
   status('Fax cover sheet moved to Google Drive Trash.');
  });
 };
 deleteDialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
 deleteDialog.addEventListener('close',()=>{
  if(deleteDialog.open)return;
  $('fax-delete-subject').textContent='';
  $('fax-delete-error').textContent='';
 });
 $('fax-print').onclick=()=>run(check=>{check();return printDocument({title:'Fax Cover Sheet',sections:faxSections(selected.fax),layout:'fax'});});
 dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
 render();
}
export function faxSession(ready){
 if(active===ready)return;
 active=ready;epoch++;
 if(ready)return;
 busy=false;dirty=false;selected=null;editing=null;archive=[];
 hooks.busy(false);
 if(deleteDialog.open)deleteDialog.close();
 if(dialog.open)dialog.close();
 document.querySelector('#window-dock [data-window="fax-dialog"]')?.remove();
 form.reset();$('fax-logo').removeAttribute('src');$('fax-brand-name').textContent='';$('fax-date-preview').textContent='';status('');render();
}
