import {appendCodeStatusPages} from './code-status-print.js?v=0.31.16';
import {personSelectionLabel} from './model.js?v=0.31.1';
import {DEMOGRAPHIC_FIELDS,CONTACT_FIELDS,POLICY_FIELDS,validateDemographics} from './demographics-model.js?v=0.31.19';
import {bindDocument} from './viewer.js?v=0.31.28';
import {printDocument,clearPrint,fullPersonName,personBirthDate,allergiesText} from './printing.js?v=0.31.25';
import {showWindow,updateWindowTitle} from './windows.js?v=0.31.1';
const $=s=>document.querySelector(s),make=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
let hooks,currentId=null,printing=false,codeStatusDocument;
function updateAttachment(){
 const file=$('#code-status-file').files[0];
 const name=file?.name||codeStatusDocument?.name||'';
 $('#code-status-file-name').textContent=name;
 $('#code-status-remove').hidden=!name;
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
function repeatRow(kind,value={}){const fields=kind==='contacts'?CONTACT_FIELDS:POLICY_FIELDS,wrap=make('fieldset');wrap.className='dem-repeat-row';wrap.append(make('legend',kind==='contacts'?'Authorized individual':'Insurance policy'));for(const [key,label] of Object.entries(fields))wrap.append(inputField(key,label,value[key]||'',key==='notes'));if(kind==='contacts'){const label=make('label');label.className='check-label';const check=make('input');check.type='checkbox';check.name='emergency';check.checked=Boolean(value.emergency);label.append(check,document.createTextNode(' Emergency contact'));wrap.append(label);}const remove=make('button','Remove');remove.type='button';remove.onclick=()=>wrap.remove();wrap.append(remove);$('#dem-'+kind).append(wrap);return wrap;}
export function initDemographics(options){hooks=options;
 const phoneTypes=make('datalist');phoneTypes.id='dem-phone-types';
 for(const type of ['Cell','Landline','Fax']){
  const option=make('option');option.value=type;phoneTypes.append(option);
 }
 $('#person-additional-fields').append(phoneTypes);

 $('#code-status-attach').onclick=()=>$('#code-status-file').click();
 $('#code-status-file').onchange=updateAttachment;
 $('#code-status-remove').onclick=()=>{
  $('#code-status-file').value='';codeStatusDocument=undefined;updateAttachment();
 };
 for(const [key,label] of Object.entries(DEMOGRAPHIC_FIELDS)){
  $(key==='sex'?'#person-sex-field':'#dem-fields').append(inputField('dem-'+key,label,'',['address','pharmacyAddress'].includes(key)));
  if(key==='codeStatus')$('#dem-fields').append($('#dem-code-document'));
 }
 for(const kind of ['contacts','policies'])$('#dem-add-'+kind).onclick=()=>{const limit=kind==='contacts'?50:20;if($('#dem-'+kind).children.length>=limit)return;repeatRow(kind).querySelector('input')?.focus();};$('#person-basic-tab').onclick=()=>selectPersonTab(false);$('#person-additional-tab').onclick=()=>selectPersonTab(true);for(const tab of [$('#person-basic-tab'),$('#person-additional-tab')])tab.onkeydown=event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const additional=event.key==='End'||event.key!=='Home'&&tab.id==='person-basic-tab';selectPersonTab(additional);$('#'+(additional?'person-additional-tab':'person-basic-tab')).focus();};$('#demographics-print').onclick=async()=>{if(printing)return;const person=hooks.person(currentId);if(!person)return;printing=true;$('#demographics-print').disabled=true;try{await printDocument({title:'Demographics',person:structuredClone(person),sections:sections(person,true),layout:'demographics',appendPages:person.demographics?.codeStatusDocument?(doc,check)=>appendCodeStatusPages(doc,person.demographics.codeStatusDocument,check):undefined});hooks.activity('document.print_requested','person',person.id,'Demographics print dialog requested',person.id);}catch(error){$('#demographics-status').textContent=error.message;}finally{printing=false;$('#demographics-print').disabled=false;}};}
export function selectPersonTab(additional){$('#person-basic-fields').hidden=additional;$('#person-additional-fields').hidden=!additional;$('#person-basic-tab').setAttribute('aria-selected',String(!additional));$('#person-basic-tab').tabIndex=additional?-1:0;$('#person-additional-tab').setAttribute('aria-selected',String(additional));$('#person-additional-tab').tabIndex=additional?0:-1;}
export function fillAdditional(person){selectPersonTab(false);codeStatusDocument=person?.demographics?.codeStatusDocument;$('#code-status-file').value='';updateAttachment();for(const key of Object.keys(DEMOGRAPHIC_FIELDS))$('#person-form').elements['dem-'+key].value=key==='ssn'?formatSsn(person?.demographics?.ssn||''):person?.demographics?.[key]||'';for(const kind of ['contacts','policies']){$('#dem-'+kind).replaceChildren();for(const item of person?.demographics?.[kind]||[])repeatRow(kind,item);}}
export function readAdditional(){const out=codeStatusDocument?{codeStatusDocument}:{};for(const key of Object.keys(DEMOGRAPHIC_FIELDS)){const value=$('#person-form').elements['dem-'+key].value.trim();if(value)out[key]=key==='ssn'?formatSsn(value):value;}for(const kind of ['contacts','policies']){out[kind]=[...$('#dem-'+kind).children].map(row=>Object.fromEntries([...row.querySelectorAll('input,textarea')].map(input=>[input.name,input.type==='checkbox'?input.checked:input.value.trim()]))).filter(item=>Object.entries(item).some(([key,value])=>key!=='phoneType'&&Boolean(value)));}return validateDemographics(out);}
function phoneWithType(record,key){
 const number=record[key]?.trim(),type=record[key+'Type']?.trim();
 return number&&type?number+' ('+type+')':number||'';
}
function sections(person,forPrint=false){
 const d=person.demographics||{},fields=keys=>keys.map(key=>[key==='email'?'E-mail address':DEMOGRAPHIC_FIELDS[key],(key==='ssn'?formatSsn(d.ssn||''):['homePhone','secondaryPhone'].includes(key)?phoneWithType(d,key):d[key])||(key==='homePhone'?'Not Recorded':'Not recorded')]);
 const out=[{title:forPrint?'':'Additional information',fields:fields(['sex','ssn',...(forPrint?[]:['codeStatus']),'language','origin','religion','raceEthnicity','nationality','address','homePhone',...(d.secondaryPhone?.trim()?['secondaryPhone']:[]),...(d.cellPhone?.trim()?['cellPhone']:[]),'email','primaryCareProvider'])},{title:'Preferred pharmacy',lines:[d.pharmacy,d.pharmacyAddress,d.pharmacyPhone&&'Phone: '+phoneWithType(d,'pharmacyPhone'),d.pharmacyFax&&'Fax: '+d.pharmacyFax].filter(Boolean).length?[d.pharmacy,d.pharmacyAddress,d.pharmacyPhone&&'Phone: '+phoneWithType(d,'pharmacyPhone'),d.pharmacyFax&&'Fax: '+d.pharmacyFax].filter(Boolean):['None recorded']}];
 if(d.codeStatusDocument)out[0].fields.push(['Supporting document',d.codeStatusDocument.name]);
 out.push({title:'Authorized individuals',fullWidth:true,repeatIdentity:false,columns:['Name','Relationship','Phone','Emergency contact'],widths:[30,25,25,20],rows:d.contacts?.length?d.contacts.map(c=>[c.name,c.relationship,phoneWithType(c,'phone'),c.emergency?'Yes':'No']):[['None recorded','','','']]});
 for(const [i,policy] of (d.policies||[]).entries())out.push({title:'Insurance policy '+(i+1),fields:Object.entries(POLICY_FIELDS).filter(([key])=>key!=='phoneType'&&policy[key]).map(([key,label])=>[label,key==='phone'?phoneWithType(policy,key):policy[key]])});
 if(!d.policies?.length)out.push({title:'Insurance policies',lines:['None recorded']});if(person.info)out.push({title:'Other information',fullWidth:true,lines:[person.info]});return out;
}
export function openDemographics(id){const person=hooks.person(id);if(!person)return;currentId=id;$('#demographics-title').textContent='Demographics — '+personSelectionLabel(person);updateWindowTitle($('#demographics-dialog'));const content=$('#demographics-content');content.replaceChildren(make('h2',fullPersonName(person)),make('p','Date of birth: '+personBirthDate(person)),make('p','Allergies: '+allergiesText(person)));for(const section of sections(person)){content.append(make('h3',section.title));if(section.columns){for(const row of section.rows)content.append(make('p',section.columns.map((label,i)=>row[i]?label+': '+row[i]:'').filter(Boolean).join(' · ')));}else if(section.fields){const list=make('dl');list.className='dem-keyvalues';for(const [label,value] of section.fields){
 const field=make('dd',value);
 if(label==='Supporting document'){
  const button=make('button',value);
  bindDocument(button,{id:person.demographics.codeStatusDocument.fileId,name:value});
  field.replaceChildren(button);
 }
 list.append(make('dt',label+':'),field);
}content.append(list);}else for(const line of section.lines||[])content.append(make('p',line));}$('#demographics-status').textContent='';showWindow($('#demographics-dialog'));}
export function clearDemographics(){currentId=null;codeStatusDocument=undefined;$('#code-status-file').value='';updateAttachment();clearPrint();$('#demographics-content').replaceChildren();$('#demographics-title').textContent='Demographics';$('#demographics-status').textContent='';$('#dem-contacts').replaceChildren();$('#dem-policies').replaceChildren();const dialog=$('#demographics-dialog');if(dialog.open)dialog.close();document.querySelector('#window-dock [data-window="demographics-dialog"]')?.remove();}
