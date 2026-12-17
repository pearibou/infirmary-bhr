import {pickAttachments} from './attachments.js?v=0.31.60';
import {appendCodeStatusPages} from './code-status-print.js?v=0.31.58';
import {personSelectionLabel} from './model.js?v=0.31.58';
import {DEMOGRAPHIC_FIELDS,CONTACT_FIELDS,POLICY_FIELDS,validateDemographics} from './demographics-model.js?v=0.31.43';
import {bindDocument} from './viewer.js?v=0.31.60';
import {printDocument,clearPrint,fullPersonName,personBirthDate,allergiesText} from './printing.js?v=0.31.58';
import {showWindow,updateWindowTitle} from './windows.js?v=0.31.31';
const $=s=>document.querySelector(s),make=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
let hooks,currentId=null,printing=false;
function careDocuments(d){
 return [d?.codeStatusDocument,...(d?.advanceCareDocuments||[])].filter(Boolean);
}
async function printCare(doc,check,documents){
 for(const ref of documents)await appendCodeStatusPages(doc,ref,check);
}
function formatSsn(value){
 const digits=value.replace(/[^0-9]/g,'').slice(0,9);
 return [digits.slice(0,3),digits.slice(3,5),digits.slice(5)].filter(Boolean).join('-');
}
function maskSsn(input){
 const before=input.value.slice(0,input.selectionStart).replace(/[^0-9]/g,'').length;
 const formatted=formatSsn(input.value);
 if(input.value===formatted)return;
 input.value=formatted;
 let position=0,remaining=Math.min(before,9);
 while(remaining&&position<formatted.length){
  if(formatted[position++]!=='-')remaining--;
 }
 input.setSelectionRange(position,position);
}
function inputField(name,label,value='',multi=false){const wrap=make('label',label),input=make(multi?'textarea':'input');input.name=name;input.maxLength=2000;input.value=value;if(multi)input.rows=2;if(name.endsWith('Type'))input.setAttribute('list','dem-phone-types');else if(/(phone|fax)/i.test(name))input.type='tel';if(name==='dem-ssn'){input.placeholder='XXX-XX-XXXX';input.autocomplete='off';input.inputMode='numeric';input.oninput=()=>maskSsn(input);}if(name==='dem-codeStatus'){input.setAttribute('list','code-status-options');const options=make('datalist');options.id='code-status-options';for(const value of ['Full Code','DNR','DNI','DNR/DNI']){const option=make('option');option.value=value;options.append(option);}wrap.append(options);}if(name==='dem-sex'){input.setAttribute('list','dem-sex-options');const options=make('datalist');options.id='dem-sex-options';for(const value of ['Male','Female']){const option=make('option');option.value=value;options.append(option);}wrap.append(options);}wrap.append(input);return wrap;}
// Keep unsaved files with their fieldset even when another policy is removed.
const attachmentFiles=new WeakMap();
let editingId;
function numberPolicies(){
 [...$('#dem-policies').children].forEach((row,i)=>row.querySelector('legend').textContent='Insurance policy '+(i+1));
}
function attachments(row,documents=[],care=false){
 if(care)row.replaceChildren();
 const entries=documents.map(ref=>({ref}));
 attachmentFiles.set(row,entries);
 const box=make('div'),list=make('ul'),add=make('button','Attach documents…');
 box.className='insurance-documents';
 if(care){
  add.id='code-status-attach';add.textContent='Attach advance care documents…';
  list.id='code-status-file-name';
 }
 add.type='button';
 add.onclick=()=>pickAttachments(entries.map(e=>({id:e.remote?.id||e.ref?.fileId})),editingId,items=>{
  for(const item of items)entries.push(item.local?{file:item.local}:{remote:item});
  render();
 },{care,record:true});
 function render(){
  list.replaceChildren();
  for(const entry of entries){
   const name=entry.ref?.name||entry.remote?.name||entry.file.name;
   const li=make('li'),remove=make('button',entry.ref?'Detach':'Remove');
   remove.type='button';remove.setAttribute('aria-label',remove.textContent+' '+name);
   remove.onclick=()=>{entries.splice(entries.indexOf(entry),1);render();};
   li.append(make('span',name+(entry.ref?'':' (pending)')),remove);
   list.append(li);
  }
  list.hidden=!entries.length;
 }
 if(!care)box.append(make('strong','Insurance documents'));
 box.append(add,list,make('small',care?'DNR, health care power of attorney, etc. PDF, JPEG or PNG up to 25 MB each. Save to upload. Included in demographics printing. Detaching keeps the file in Drive.':'Save the record to upload. Detaching leaves the file in Drive.'));
 row.append(box);render();
}
function repeatRow(kind,value={}){const fields=kind==='contacts'?CONTACT_FIELDS:POLICY_FIELDS,wrap=make('fieldset');wrap.className='dem-repeat-row';wrap.append(make('legend',kind==='contacts'?'Authorized individual':'Insurance policy'));for(const [key,label] of Object.entries(fields))if(kind!=='policies'||key!=='phoneType')wrap.append(inputField(key,label,value[key]||'',key==='notes'));if(kind==='contacts'){const label=make('label');label.className='check-label';const check=make('input');check.type='checkbox';check.name='emergency';check.checked=Boolean(value.emergency);label.append(check,document.createTextNode(' Emergency contact'));wrap.append(label);}else {
 if(value.phoneType)wrap.dataset.legacyType=value.phoneType;
 attachments(wrap,value.documents);
}
 const remove=make('button',kind==='contacts'?'Remove':'Remove policy');
 remove.type='button';remove.onclick=()=>{wrap.remove();numberPolicies();};
 wrap.append(remove);$('#dem-'+kind).append(wrap);numberPolicies();return wrap;}
export function initDemographics(options){hooks=options;
 const phoneTypes=make('datalist');phoneTypes.id='dem-phone-types';
 for(const type of ['Cell','Landline','Fax']){
  const option=make('option');option.value=type;phoneTypes.append(option);
 }
 $('#person-additional-fields').append(phoneTypes);

 for(const [key,label] of Object.entries(DEMOGRAPHIC_FIELDS)){
  if(key==='pharmacyPhoneType')continue;
  $(key==='sex'?'#person-sex-field':'#dem-fields').append(inputField('dem-'+key,label,'',['address','pharmacyAddress'].includes(key)));
  if(key==='codeStatus')$('#dem-fields').append($('#dem-code-document'));
 }
 for(const kind of ['contacts','policies'])$('#dem-add-'+kind).onclick=()=>{const limit=kind==='contacts'?50:20;if($('#dem-'+kind).children.length>=limit)return;repeatRow(kind).querySelector('input')?.focus();};$('#person-basic-tab').onclick=()=>selectPersonTab(false);$('#person-additional-tab').onclick=()=>selectPersonTab(true);for(const tab of [$('#person-basic-tab'),$('#person-additional-tab')])tab.onkeydown=event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const additional=event.key==='End'||event.key!=='Home'&&tab.id==='person-basic-tab';selectPersonTab(additional);$('#'+(additional?'person-additional-tab':'person-basic-tab')).focus();};$('#demographics-print').onclick=async()=>{if(printing)return;const person=hooks.person(currentId);if(!person)return;printing=true;$('#demographics-print').disabled=true;try{await printDocument({title:'Demographics',person:structuredClone(person),sections:sections(person,true),layout:'demographics',appendPages:(doc,check)=>printCare(doc,check,careDocuments(person.demographics))});hooks.activity('document.print_requested','person',person.id,'Demographics print dialog requested',person.id);}catch(error){$('#demographics-status').textContent=error.message;}finally{printing=false;$('#demographics-print').disabled=false;}};}
export function selectPersonTab(additional){$('#person-basic-fields').hidden=additional;$('#person-additional-fields').hidden=!additional;$('#person-basic-tab').setAttribute('aria-selected',String(!additional));$('#person-basic-tab').tabIndex=additional?-1:0;$('#person-additional-tab').setAttribute('aria-selected',String(additional));$('#person-additional-tab').tabIndex=additional?0:-1;}
export function fillAdditional(person){editingId=person?.id;selectPersonTab(false);const care=$('#dem-code-document');
 attachments(care,careDocuments(person?.demographics),true);
 care.dataset.legacyType=person?.demographics?.pharmacyPhoneType||'';
 for(const key of Object.keys(DEMOGRAPHIC_FIELDS))if(key!=='pharmacyPhoneType')$('#person-form').elements['dem-'+key].value=key==='ssn'?formatSsn(person?.demographics?.ssn||''):person?.demographics?.[key]||'';for(const kind of ['contacts','policies']){$('#dem-'+kind).replaceChildren();for(const item of person?.demographics?.[kind]||[])repeatRow(kind,item);}}
export function readAdditional(uploads){
 const out={},care=$('#dem-code-document');
 if(care.dataset.legacyType)out.pharmacyPhoneType=care.dataset.legacyType;
 for(const entry of attachmentFiles.get(care)||[]){
  if(!entry.ref)uploads.push({entry,care:true});
  else if(!out.codeStatusDocument)out.codeStatusDocument=entry.ref;
  else (out.advanceCareDocuments??=[]).push(entry.ref);
 }
 for(const key of Object.keys(DEMOGRAPHIC_FIELDS)){
  if(key==='pharmacyPhoneType')continue;
  const value=$('#person-form').elements['dem-'+key].value.trim();
  if(value)out[key]=key==='ssn'?formatSsn(value):value;
 }
 for(const kind of ['contacts','policies']){
  out[kind]=[];
  for(const row of $('#dem-'+kind).children){
   const item=Object.fromEntries([...row.querySelectorAll('input[name],textarea[name]')].map(input=>[input.name,input.type==='checkbox'?input.checked:input.value.trim()]));
   if(row.dataset.legacyType)item.phoneType=row.dataset.legacyType;
   const entries=attachmentFiles.get(row)||[];
   if(entries.length){
    item.documents=[];
    for(const entry of entries){
     if(entry.ref)item.documents.push(entry.ref);
     else uploads.push({entry,policy:item});
    }
   }
   if(Object.entries(item).some(([key,value])=>key!=='phoneType'&&Boolean(value)))out[kind].push(item);
  }
 }
 return validateDemographics(out);
}
function phoneWithType(record,key){
 const number=record[key]?.trim(),type=record[key+'Type']?.trim();
 return number&&type?number+' ('+type+')':number||'';
}
function sections(person,forPrint=false){
 const d=person.demographics||{},fields=keys=>keys.map(key=>[key==='email'?'E-mail address':DEMOGRAPHIC_FIELDS[key],(key==='ssn'?formatSsn(d.ssn||''):['homePhone','secondaryPhone'].includes(key)?phoneWithType(d,key):d[key])||(key==='homePhone'?'Not Recorded':'Not recorded')]);
 const out=[{title:forPrint?'':'Additional information',fields:fields(['sex','ssn',...(forPrint?[]:['codeStatus']),'language','origin','religion','raceEthnicity','nationality','address','homePhone',...(d.secondaryPhone?.trim()?['secondaryPhone']:[]),...(d.cellPhone?.trim()?['cellPhone']:[]),'email','primaryCareProvider'])},{title:'Preferred pharmacy',lines:[d.pharmacy,d.pharmacyAddress,d.pharmacyPhone&&'Phone: '+d.pharmacyPhone,d.pharmacyFax&&'Fax: '+d.pharmacyFax].filter(Boolean).length?[d.pharmacy,d.pharmacyAddress,d.pharmacyPhone&&'Phone: '+d.pharmacyPhone,d.pharmacyFax&&'Fax: '+d.pharmacyFax].filter(Boolean):['None recorded']}];
 for(const ref of careDocuments(d))out[0].fields.push(['Supporting document',ref.name,ref.fileId]);
 out.push({title:'Authorized individuals',fullWidth:true,repeatIdentity:false,columns:['Name','Relationship','Phone','Emergency contact'],widths:[30,25,25,20],rows:d.contacts?.length?d.contacts.map(c=>[c.name,c.relationship,phoneWithType(c,'phone'),c.emergency?'Yes':'No']):[['None recorded','','','']]});

 for(const [i,policy] of (d.policies||[]).entries()){
  const fields=Object.entries(POLICY_FIELDS).filter(([key])=>key!=='phoneType'&&policy[key])
   .map(([key,label])=>[label,policy[key]]);
  if(forPrint&&!fields.length)continue;
  out.push({title:'Insurance policy '+(i+1),documents:forPrint?undefined:policy.documents,fields});
 }
 if(!d.policies?.length)out.push({title:'Insurance policies',lines:['None recorded']});
 if(person.info)out.push({title:'Other information',fullWidth:true,lines:[person.info]});return out;
}
export function openDemographics(id){const person=hooks.person(id);if(!person)return;currentId=id;$('#demographics-title').textContent='Demographics — '+personSelectionLabel(person);updateWindowTitle($('#demographics-dialog'));const content=$('#demographics-content');content.replaceChildren(make('h2',fullPersonName(person)),make('p','Date of birth: '+personBirthDate(person)),make('p','Allergies: '+allergiesText(person)));for(const section of sections(person)){content.append(make('h3',section.title));if(section.columns){
 if(!person.demographics?.contacts?.length)content.append(make('p','None recorded'));
 else for(const row of section.rows){
  const card=make('p');
  card.className='authorized-person';
  section.columns.forEach((label,i)=>{
   if(!row[i])return;
   const line=make('span');
   line.append(make('strong',label+': '),document.createTextNode(row[i]));
   card.append(line);
  });
  content.append(card);
 }
}else if(section.fields){const list=make('dl');list.className='dem-keyvalues';for(const [label,value,fileId] of section.fields){
 const field=make('dd',value);
 if(label==='Supporting document'){
  const button=make('button',value);
  bindDocument(button,{id:fileId,name:value});
  field.replaceChildren(button);
 }
 list.append(make('dt',label+':'),field);
}
 if(section.documents?.length){
  const files=make('dd');files.className='insurance-links';
  for(const ref of section.documents){
   const button=make('button',ref.name);
   bindDocument(button,{id:ref.fileId,name:ref.name});files.append(button);
  }
  list.append(make('dt','Insurance documents:'),files);
 }
 content.append(list);}else for(const line of section.lines||[])content.append(make('p',line));}$('#demographics-status').textContent='';showWindow($('#demographics-dialog'));}
export function clearDemographics(){currentId=null;attachments($('#dem-code-document'),[],true);delete $('#dem-code-document').dataset.legacyType;clearPrint();$('#demographics-content').replaceChildren();$('#demographics-title').textContent='Demographics';$('#demographics-status').textContent='';$('#dem-contacts').replaceChildren();$('#dem-policies').replaceChildren();const dialog=$('#demographics-dialog');if(dialog.open)dialog.close();document.querySelector('#window-dock [data-window="demographics-dialog"]')?.remove();}
