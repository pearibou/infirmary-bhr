import {captureEditor,offerCopy} from './editor-recovery.js?v=0.31.69';
import {archiveSwitch} from './mobile-archive.js?v=0.31.49';
const showDocument=archiveSwitch('calendar');
import {CALENDAR_SYMBOLS,calendarSymbol} from './calendar-symbols.js?v=0.31.1';
import {listAppointmentCalendars,readAppointmentCalendar,saveAppointmentCalendar,trashAppointmentCalendar,getCurrentUser,hasDriveAccess} from './drive.js?v=0.31.58';
import {newCalendar,validateCalendar,calendarContent,weekFor,dayNames,dayIncluded,dayDate,dateLabel,appointmentsForDay,DAY_NAMES,APPOINTMENT_FIELDS} from './calendar-model.js?v=0.31.12';
import {printCalendar,clearCalendarPrint} from './calendar-print.js?v=0.31.58';
import {smallIcon} from './icons-ui.js?v=0.31.1';
import {showWindow,updateWindowTitle} from './windows.js?v=0.31.31';
const $=s=>document.querySelector(s),make=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
let hooks,active=false,epoch=0,busy=false,dirty=false,editor=null,files=[],pendingAction=null,editing=false;
function status(text){$('#calendar-status').textContent=text;}
function live(stamp){if(!active||epoch!==stamp||!hasDriveAccess())throw new Error('Reconnect Google Drive to use Weekly Appts.');}
function controls(){for(const b of $('#calendar-dialog').querySelectorAll('button,input,textarea,select'))b.disabled=busy;$('#calendar-save').disabled=busy||!editor;$('#calendar-save').hidden=!editor||!editing;$('#calendar-edit').hidden=!editor||editing;$('#calendar-view-button').hidden=!editor||!editing;$('#calendar-edit').disabled=busy||!editor;for(const id of ['calendar-print-public','calendar-print-full'])$('#'+id).disabled=busy||!editor;}
function dayMenu(){
 const picker=$('#calendar-jump');
 picker.replaceChildren(new Option('Jump to day…',''));
 if(!editor)return;
 const sections=document.querySelectorAll(editing?'.calendar-day':'.calendar-reading-day');
 for(const section of sections){
  picker.add(new Option(section.querySelector('h3').textContent.split(' · Not included')[0],section.dataset.day));
 }
}
function setMode(value){showDocument(Boolean(editor));editing=value;$('#calendar-editor').hidden=!editor||!editing;$('#calendar-reading').hidden=!editor||editing;if(editor&&!editing)renderReading();dayMenu();controls();}
export function previewCalendarFile(c,root){
 validateCalendar(c);
 renderReading(c,root);
}
function renderReading(c=editor.calendar,root=$('#calendar-reading')){
 root.replaceChildren();const header=make('header'),name=make('h2',c.title),week=make('p','Week of '+dateLabel(c.weekStart));header.append(name,week);root.append(header);if(c.notice){const notice=make('div');notice.className='calendar-reading-notice';notice.append(calendarSymbol(document,c.symbol||'star'),make('span',c.notice));root.append(notice);}
 for(let day=0;day<7;day++){
  const rows=appointmentsForDay(c.appointments,day),included=dayIncluded(c,day);if(!included&&!rows.length)continue;
  const section=make('section');section.className='calendar-reading-day';section.dataset.day=day;const heading=make('h3',dayNames(c)[day]+' · '+dateLabel(dayDate(c.weekStart,day)));section.append(heading);if(!included){const warning=make('p','Not included in printed copies');warning.className='calendar-reading-excluded';section.append(warning);}
  if(!rows.length){const empty=make('p','No appointments');empty.className='muted';section.append(empty);}
  for(const row of rows){const card=make('article');card.className='calendar-reading-appointment';card.append(make('h4','• '+row.name));const publicInfo=make('dl'),privateInfo=make('dl');publicInfo.className='calendar-reading-public';privateInfo.className='calendar-reading-private';for(const key of ['leaving','returning','area','appointmentTime','reason','address'])if(row[key]){const list=['appointmentTime','reason','address'].includes(key)?privateInfo:publicInfo;list.append(make('dt',APPOINTMENT_FIELDS[key]),make('dd',row[key]));}if(publicInfo.children.length)card.append(publicInfo);if(privateInfo.children.length){const details=make('div');details.className='calendar-reading-admin';details.append(make('p','Administrator details'),privateInfo);card.append(details);}section.append(card);}
  root.append(section);
 }
}
async function run(work){if(busy)return;const stamp=epoch;live(stamp);busy=true;hooks.busy(true);controls();try{return await work(stamp);}catch(error){if(stamp===epoch)status(error.message);throw error;}finally{if(stamp===epoch){busy=false;hooks.busy(false);controls();}}}
function changed(){dirty=true;status('Unsaved calendar changes');}
function title(){const label=editor?'Weekly Appts — '+dateLabel(editor.calendar.weekStart):'Weekly Appts';$('#calendar-title').textContent=label;updateWindowTitle($('#calendar-dialog'));}
function renderArchive(){const list=$('#calendar-archive');list.replaceChildren();if(!files.length)list.append(make('p','No saved calendars yet.'));for(const file of [...files].sort((a,b)=>(b.appProperties?.weekStart||'').localeCompare(a.appProperties?.weekStart||'')||(b.modifiedTime||'').localeCompare(a.modifiedTime||''))){const b=make('button',file.appProperties?.weekStart?dateLabel(file.appProperties.weekStart)+' · '+file.name.replace(/^Calendar \d{4}-\d{2}-\d{2} — /,'').replace(/\.json$/,''):file.name);b.type='button';b.className='calendar-archive-item';b.onclick=()=>switchTo(()=>openFile(file.id));const row=make('div');row.className='calendar-archive-row';
 const remove=make('button','×');remove.type='button';remove.className='calendar-archive-delete';
 remove.title='Move to Drive Trash';remove.setAttribute('aria-label','Delete '+b.textContent);
 remove.onclick=()=>removeSavedCalendar(file,b.textContent);row.append(b,remove);list.append(row);}controls();}
function removeSavedCalendar(file,label){
 if(busy)return;
 if(dirty&&editor?.file?.id===file.id){status('Save or discard your edits before deleting this calendar.');return;}
 const dialog=$('#calendar-delete-dialog'),confirm=$('#calendar-delete-confirm');
 const error=$('#calendar-delete-error'),cancel=dialog.querySelector('[data-close]');
 $('#calendar-delete-subject').textContent=label;
 error.textContent='';
 confirm.disabled=cancel.disabled=false;
 confirm.onclick=async()=>{
  if(busy)return;
  const stamp=epoch;
  confirm.disabled=cancel.disabled=true;
  error.textContent='';
  try{
   await run(async request=>{
    await trashAppointmentCalendar(file);
    live(request);
    files=files.filter(item=>item.id!==file.id);
    if(editor?.file?.id===file.id){
     editor=null;dirty=false;clearCalendarPrint();
     $('#calendar-reading').replaceChildren();
     $('#calendar-days').replaceChildren();
     $('#calendar-empty').hidden=false;
     setMode(false);title();
    }
    renderArchive();status('Calendar moved to Google Drive Trash.');
    dialog.close();
   });
  }catch(failure){
   if(stamp===epoch)error.textContent=failure.message;
  }finally{
   if(stamp===epoch)confirm.disabled=cancel.disabled=false;
  }
 };
 dialog.showModal();
 cancel.focus();
}
async function refresh(stamp){const loaded=await listAppointmentCalendars();live(stamp);files=loaded;renderArchive();}
export function openCalendarFile(file){
 if(!active||busy)return false;
 showWindow($('#calendar-dialog'));
 switchTo(async()=>{
  await openFile(file.id);
  if(active&&!busy)await run(refresh);
 });
 return true;
}
async function openFile(id){await run(async stamp=>{status('Opening saved calendar…');const loaded=await readAppointmentCalendar(id);live(stamp);editor=loaded;dirty=false;fill();setMode(false);status('Saved calendar opened');});}
function switchTo(action){if(busy)return;if(dirty){pendingAction=action;$('#calendar-switch-error').textContent='';$('#calendar-switch-dialog').showModal();return;}Promise.resolve(action()).catch(()=>{});}
function startNew(){const user=getCurrentUser();if(!user){status('Reconnect Google Drive to identify the calendar editor.');return;}editor={file:null,calendar:newCalendar(user)};dirty=false;fill();setMode(true);status('New calendar — save to keep it in Drive');}
function fill(){$('#calendar-recover-copy').hidden=true;$('#calendar-recover-copy').onclick=null;const c=editor.calendar;for(const b of document.querySelectorAll('[data-calendar-symbol]'))b.setAttribute('aria-pressed',String(b.dataset.calendarSymbol===(c.symbol||'star')));$('#calendar-editor').hidden=false;$('#calendar-empty').hidden=true;$('#calendar-name').value=c.title;$('#calendar-week-label').textContent=c.version===1?'Week of (Monday — archived format)':'Week of (Sunday)';$('#calendar-week').value=c.weekStart;$('#calendar-notice').value=c.notice;$('#calendar-saturday').checked=c.includeSaturday;$('#calendar-sunday').checked=c.includeSunday;$('#calendar-days').replaceChildren();for(let day=0;day<7;day++){const section=make('section');section.className='calendar-day';section.dataset.day=day;const header=make('div');header.className='calendar-day-heading';const heading=make('h3');heading.dataset.calendarDayTitle=day;header.append(heading);const add=make('button','+ Add appointment');add.type='button';add.onclick=()=>{if(document.querySelectorAll('#calendar-days .calendar-appointment').length>=200){status('A calendar supports up to 200 appointments.');return;}const row=appointmentRow(day);section.querySelector('.calendar-day-rows').append(row);changed();refreshDays();row.querySelector('input').focus();};header.append(add);const rows=make('div');rows.className='calendar-day-rows';for(const entry of c.appointments.filter(r=>r.day===day))rows.append(appointmentRow(day,entry));section.append(header,rows);$('#calendar-days').append(section);}$('#calendar-person-names').replaceChildren();for(const p of hooks.people()){const o=make('option');o.value=p.name;if(p.prospective)o.label=p.name+' (Prospective)';$('#calendar-person-names').append(o);}refreshDays();title();controls();}
function appointmentRow(day,entry=null){const row=make('fieldset');row.className='calendar-appointment';row.dataset.id=entry?.id||crypto.randomUUID();row.dataset.day=day;const legend=make('legend','Appointment');row.append(legend);const publicFields=make('div'),privateFields=make('div');publicFields.className='calendar-public-fields';privateFields.className='calendar-private-fields';publicFields.append(make('p','Public / community board'));privateFields.append(make('p','Administrator details — excluded from public copy'));for(const [key,label] of Object.entries(APPOINTMENT_FIELDS)){const wrap=make('label',label),input=make(['reason','address'].includes(key)?'textarea':'input');input.dataset.field=key;input.maxLength=['reason','address'].includes(key)?2000:160;input.value=entry?.[key]||'';if(input.tagName==='TEXTAREA')input.rows=2;if(key==='name')input.setAttribute('list','calendar-person-names');if(['leaving','returning','appointmentTime'].includes(key))input.placeholder='e.g. 8:30 AM';wrap.append(input);(['name','leaving','returning','area'].includes(key)?publicFields:privateFields).append(wrap);}row.append(publicFields,privateFields);const remove=make('button','Remove appointment');remove.type='button';remove.className='calendar-remove';remove.onclick=()=>{row.remove();changed();refreshDays();};row.append(remove);return row;}
function refreshDays(){if(!editor)return;let excluded=0;const start=$('#calendar-week').value;for(let day=0;day<7;day++){const printed=dayIncluded({...editor.calendar,includeSaturday:$('#calendar-saturday').checked,includeSunday:$('#calendar-sunday').checked},day);const label=$(`[data-calendar-day-title="${day}"]`);label.textContent=dayNames(editor.calendar)[day]+(start?' · '+dateLabel(dayDate(start,day)):'')+(!printed?' · Not included in print':'');if(!printed)excluded+=[...$(`.calendar-day[data-day="${day}"] .calendar-day-rows`).children].filter(row=>[...row.querySelectorAll('input,textarea')].some(input=>input.value.trim())).length;}$('#calendar-weekend-note').textContent=excluded?excluded+' appointment(s) on unchecked weekend days will be omitted from print. Their entries remain saved.':'';}
function collect(){if(!editor)throw new Error('Create or open a calendar first.');const user=getCurrentUser();if(!user)throw new Error('Reconnect to identify the calendar editor.');const c=structuredClone(editor.calendar);c.title=$('#calendar-name').value.trim();c.symbol=$('#calendar-symbols [aria-pressed="true"]')?.dataset.calendarSymbol||'star';c.weekStart=$('#calendar-week').value;c.notice=$('#calendar-notice').value;c.includeSaturday=$('#calendar-saturday').checked;c.includeSunday=$('#calendar-sunday').checked;c.appointments=[...document.querySelectorAll('#calendar-days .calendar-appointment')].map(row=>({id:row.dataset.id,day:+row.dataset.day,...Object.fromEntries([...row.querySelectorAll('[data-field]')].map(input=>[input.dataset.field,input.value.trim()]))})).filter(row=>Object.keys(APPOINTMENT_FIELDS).some(key=>row[key]));c.updatedAt=new Date().toISOString();c.updatedBy=user.name;c.updatedById=user.id;return validateCalendar(c);}
async function save(stamp){const snapshot=collect(),previous=editor.file;status('Saving calendar to Drive…');let file;
 try{file=await saveAppointmentCalendar(snapshot,previous);}
 catch(error){
  if(stamp===epoch&&editing&&hasDriveAccess()&&(previous||error.message.includes('already saved')))offerCopy('calendar',getCurrentUser,editor);
  throw error;
 }
 live(stamp);$('#calendar-recover-copy').hidden=true;$('#calendar-recover-copy').onclick=null;editor={file,calendar:snapshot};dirty=false;title();setMode(false);hooks.activity(previous?'calendar.updated':'calendar.created','calendar',file.id,previous?'Appointment calendar updated':'Appointment calendar created');status('Calendar saved');try{await refresh(stamp);}catch(error){if(epoch===stamp)status('Calendar saved; archive refresh failed. '+error.message);}return snapshot;}
async function print(mode){if(!editor||busy)return;run(async stamp=>{const snapshot=editing||!editor.file?await save(stamp):structuredClone(editor.calendar);live(stamp);status('Fitting a one-page '+(mode==='public'?'public portrait':'administrator landscape')+' copy…');await printCalendar(snapshot,mode);live(stamp);hooks.activity('calendar.print_requested','calendar',editor.file.id,mode==='public'?'Public appointment calendar print dialog requested':'Administrator appointment calendar print dialog requested');status('Print dialog requested — '+(mode==='public'?'public copy':'administrator copy'));}).catch(()=>{});}
export function initCalendar(options){hooks=options;
 showDocument(false);
 $('#calendar-jump').onchange=event=>{
  const picker=event.target;
  if(!picker.value)return;
  const section=$( (editing?'.calendar-day':'.calendar-reading-day')+'[data-day="'+picker.value+'"]');
  picker.value='';
  if(section)section.scrollIntoView({block:'start'});
 };
 const deleteDialog=$('#calendar-delete-dialog');
 deleteDialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
 deleteDialog.addEventListener('close',()=>{
  if(deleteDialog.open)return;
  $('#calendar-delete-confirm').onclick=null;
  $('#calendar-delete-subject').textContent='';
  $('#calendar-delete-error').textContent='';
 });
 for(const [id,label] of CALENDAR_SYMBOLS){const b=make('button');b.type='button';b.dataset.calendarSymbol=id;b.title=label;b.setAttribute('aria-label',label);b.setAttribute('aria-pressed',String(id==='star'));b.append(calendarSymbol(document,id));b.onclick=()=>{for(const other of document.querySelectorAll('[data-calendar-symbol]'))other.setAttribute('aria-pressed',String(other===b));changed();};$('#calendar-symbols').append(b);}$('#calendar-edit').prepend(smallIcon('pencil'));$('#calendar-edit').onclick=()=>{if(!busy&&editor){fill();setMode(true);$('#calendar-name').focus();}};$('#calendar-view-button').onclick=()=>{if(!editor?.file){run(save).catch(()=>{});return;}switchTo(()=>{dirty=false;fill();setMode(false);status('Viewing saved calendar');});};$('#calendar-maker-icon').ondblclick=openCalendar;$('#calendar-maker-icon').onkeydown=event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();openCalendar();}};$('#calendar-new').onclick=()=>switchTo(startNew);$('#calendar-refresh').onclick=()=>run(refresh).catch(()=>{});$('#calendar-save').onclick=()=>run(save).catch(()=>{});$('#calendar-print-public').onclick=()=>print('public');$('#calendar-print-full').onclick=()=>print('administrator');$('#calendar-editor').addEventListener('input',()=>{changed();refreshDays();});for(const id of ['calendar-saturday','calendar-sunday'])$('#'+id).onchange=refreshDays;$('#calendar-week').onchange=()=>{try{$('#calendar-week').value=weekFor($('#calendar-week').value,editor.calendar.version);refreshDays();dayMenu();changed();}catch(error){status(error.message);}};$('#calendar-switch-save').onclick=async()=>{if(busy)return;const action=pendingAction,stamp=epoch;$('#calendar-switch-dialog').querySelectorAll('button').forEach(b=>b.disabled=true);try{await run(save);if(stamp!==epoch)return;$('#calendar-switch-dialog').close();pendingAction=null;await action?.();}catch(error){if(stamp===epoch)$('#calendar-switch-error').textContent=error.message;}finally{if(stamp!==epoch)return;$('#calendar-switch-dialog').querySelectorAll('button').forEach(b=>b.disabled=false);}};$('#calendar-switch-discard').onclick=()=>{dirty=false;const action=pendingAction;pendingAction=null;$('#calendar-switch-dialog').close();Promise.resolve(action?.()).catch(()=>{});};$('#calendar-switch-dialog').addEventListener('cancel',event=>{if(busy)event.preventDefault();else pendingAction=null;});$('#calendar-dialog').addEventListener('cancel',event=>{if(busy)event.preventDefault();});window.addEventListener('beforeunload',event=>{if(dirty||busy){event.preventDefault();event.returnValue='';}});}
export function calendarSession(ready){if(ready){if(!active){active=true;epoch++;}return;}$('#calendar-recover-copy').hidden=true;$('#calendar-recover-copy').onclick=null;active=false;epoch++;busy=false;dirty=false;editing=false;editor=null;files=[];pendingAction=null;clearCalendarPrint();hooks.busy(false);for(const id of ['calendar-dialog','calendar-switch-dialog','calendar-delete-dialog']){if($('#'+id).open)$('#'+id).close();document.querySelector(`#window-dock [data-window="${id}"]`)?.remove();}for(const id of ['calendar-days','calendar-archive','calendar-person-names','calendar-reading'])$('#'+id).replaceChildren();for(const id of ['calendar-name','calendar-week','calendar-notice'])$('#'+id).value='';$('#calendar-saturday').checked=false;$('#calendar-sunday').checked=false;for(const b of document.querySelectorAll('[data-calendar-symbol]'))b.setAttribute('aria-pressed',String(b.dataset.calendarSymbol==='star'));$('#calendar-title').textContent='Weekly Appts';$('#calendar-status').textContent='';$('#calendar-switch-error').textContent='';$('#calendar-weekend-note').textContent='';$('#calendar-editor').hidden=true;$('#calendar-reading').hidden=true;$('#calendar-empty').hidden=false;showDocument(false);dayMenu();controls();}
export function openCalendar(){if(!active||!hasDriveAccess())return;showWindow($('#calendar-dialog'));if(!busy)run(async stamp=>{await refresh(stamp);if(!editor)status('Open a past calendar or choose + New calendar.');}).catch(()=>{});}

export function calendarDraftOpen(){return Boolean(active&&editing&&editor);}
export function captureCalendar(){
 if(!calendarDraftOpen())return;
 const saved=editor,archive=files,changedBeforeLock=dirty;
 const symbol=$('#calendar-symbols [aria-pressed=true]')?.dataset.calendarSymbol;
 return captureEditor('calendar','calendar-days',()=>{
  editor=saved;files=archive;dirty=changedBeforeLock;
  for(const b of document.querySelectorAll('[data-calendar-symbol]'))b.setAttribute('aria-pressed',String(b.dataset.calendarSymbol===symbol));
  $('#calendar-empty').hidden=true;
  $('#calendar-person-names').replaceChildren(...hooks.people().map(person=>new Option(person.name+(person.prospective?' (Prospective)':''),person.name)));
  $('#calendar-switch-dialog').querySelectorAll('button').forEach(b=>b.disabled=false);
  refreshDays();setMode(true);title();renderArchive();
  status('Editing resumed. Check your changes before saving.');
 });
}
