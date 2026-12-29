import {initExpenses,expenseSession,openExpenseFile} from './expenses.js?v=0.31.67';
import {initAttachments,clearAttachments,attachmentRow,attachmentControls,attachmentPages,withAttachments} from './attachments.js?v=0.31.75';
import {noteLinks,sameLinks} from './note-links.js?v=0.31.57';
const quickDrafts=new Map();
let quickSaving=false;
import {viewDocument,browseFolder,clearViewer,initFileViewer} from './viewer.js?v=0.31.75';
import {initUnsorted,unsortedSession} from './unsorted.js?v=0.31.75';
import {openFaxFile,previewFaxFile,initFax,faxSession} from './fax.js?v=0.31.58';
import {validateCodeStatusFile} from './code-status-print.js?v=0.31.58';
import {initRoster} from './roster.js?v=0.31.76';
import {icdLookupSession} from './icd-lookup.js?v=0.31.49';
import {openRundownFile,previewRundownFile,initRundown,captureRundown,rundownDraftOpen,rundownSession} from './rundown.js?v=0.31.76';
import {createSharedPresence} from './shared-presence.js?v=0.31.58';
import {initImmunizations,immunizationsSession,openImmunizations} from './immunizations.js?v=0.31.58';
import {initOrganization,setOrganization,clearOrganization} from './organization.js?v=0.31.58';
import {loadSyncInterval,validSyncInterval,syncDescription,SYNC_PREFERENCE_KEY} from './sync-preferences.js?v=0.31.1';
import {initRefillAlerts,refillAlertsSession,refillAlertsDirectoryChanged,refreshRefillAlerts} from './refill-alerts.js?v=0.31.76';
import {mergeAlertEvents,alertSettings} from './refill-alerts-model.js?v=0.31.1';
import {initAccountMenu,updateAccountMenu} from './account-menu.js?v=0.31.1';
import {calendarSymbol} from './calendar-symbols.js?v=0.31.1';
import {clearDesktopSelection} from './desktop-selection.js?v=0.31.31';
import {trashDesktopBatch} from './documents.js?v=0.31.75';
import {hasStaffProfile,loadStaffProfile,saveStaffProfile,useSharedWorkspace} from './drive.js?v=0.31.58';
import {initVitals,vitalsSession,openVitals,chartVitalSummary} from './vitals.js?v=0.31.65';
import {changeFolderLink} from './model.js?v=0.31.58';
import {openMainWindow,closeMainWindow,showWindow,updateWindowTitle} from './windows.js?v=0.31.31';
import {openCalendarFile,previewCalendarFile,initCalendar,captureCalendar,calendarDraftOpen,calendarSession} from './calendar.js?v=0.31.76';
import {initBackground} from './background.js?v=0.31.1';
import {initHistory,historySession,openHistory} from './history.js?v=0.31.75';
import {smallIcon,decoratePrintButtons} from './icons-ui.js?v=0.31.1';
import {printDocument} from './printing.js?v=0.31.58';
import {initDemographics,fillAdditional,readAdditional,openDemographics,clearDemographics} from './demographics.js?v=0.31.75';
import {initMedications,medicationsSession,openMedications} from './medications.js?v=0.31.65';
import {openClinicalFile,previewClinicalFile,initDocuments,documentsSession,refreshFiles,chartDocuments} from './documents.js?v=0.31.75';
import {updateSessionPresence,setPresenceProvider} from './presence.js?v=0.31.1';
import {closeAppMenu} from './app-menu.js?v=0.31.66';
import {recordChanges,createEvent,mergeEventLogs} from './events.js?v=0.31.1';
import {initDesktopNotes,renderDesktopNotes,closeDesktopMenu,prepareStickyEditor,stickyDrawing,clearStickyState} from './sticky.js?v=0.31.32';
import {makeTrashable,clearTrashSelection,finishEntryDrag} from './trash.js?v=0.31.1';
import {validatePhoto} from './photos.js?v=0.31.1';
import './windows.js?v=0.31.31';
import {emptyDirectory,validateDirectory,personName,personSelectionLabel,birthDateError,parseFolder,mergeDirectories,personAgeLine,deathDateError,currentNoteText,currentNoteTime,canEditNote,editNote,deleteDirectoryEntry,compareDirectoryPeople,deathDateParts,formatDeathDate} from './model.js?v=0.31.58';
import {prepareGoogle,authorize,syncDirectory,ensureWorkspaceFolder,getWorkspaceFolder,disconnect,preparePicker,pickFolder,hasDriveAccess,uploadPersonFile,ensureResidentFolder,getCurrentUser,loadCurrentUser,readPersonPhoto} from './drive.js?v=0.31.58';
const $=s=>document.querySelector(s),KEY='infirmary.directory.v1',LOGOUT_KEY='infirmary.logout';
const sharedPresence=createSharedPresence();setPresenceProvider(sharedPresence);
let bulkTargets=[],bulkBusy=false;
let data=emptyDirectory(),selected,storageFailed=false,editPersonId=null,personSaveBusy=false,photoPreviewUrl,noteEditTarget,workspaceReady=false,choosingFolder=false,deceasedCollapsed=false,prospectiveCollapsed=false,sessionEpoch=0,sessionCleared=false;
try{prospectiveCollapsed=localStorage.getItem('infirmary.prospectiveCollapsed')==='true';deceasedCollapsed=localStorage.getItem('infirmary.deceasedCollapsed')==='true';}catch{}
const photoUrls=new Map();let photoGeneration=0,photoViewerRequest=0;
function toast(message){$('#toast').textContent=message;$('#toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').hidden=true,6000);}
try{const stored=localStorage.getItem(KEY);if(stored)data=validateDirectory(JSON.parse(stored));}catch{storageFailed=true;toast('Stored data could not be read. Existing storage has been preserved; reload after resolving the problem.');}
function save(next,fromSync=false){if(sessionCleared)return false;if(!fromSync&&(!workspaceReady||!hasDriveAccess())){if(workspaceReady)lockWorkspace();toast('Connect Google Drive and sync the directory first.');return false;}if(storageFailed){toast('Storage is unavailable. Existing data is protected.');return false;}try{if(!fromSync)next=recordChanges(data,next,getCurrentUser());const {organization,...cachedDirectory}=next;localStorage.setItem(KEY,JSON.stringify(cachedDirectory));data=next;if(workspaceReady)setOrganization(next.organization);refillAlertsDirectoryChanged();refreshEventLog();$('#storage-status').textContent='Saved on this device';return true;}catch{toast('Could not save: device storage is unavailable or full. Export your existing records.');return false;}}
function element(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;}
const roster=initRoster(()=>data.people,()=>workspaceReady&&hasDriveAccess());
const workspace=$('.workspace'),directoryList=$('#people');
const mobileLayout=()=>document.documentElement.dataset.interface==='mobile';
let directoryOffset=0;
function showChart(){
  if(!workspace.hasAttribute('data-chart')&&directoryList.clientHeight)directoryOffset=directoryList.scrollTop;
  workspace.setAttribute('data-chart','');
  if(!mobileLayout())return;
  $('#detail').scrollTop=0;
  $('#directory-back').focus({preventScroll:true});
}
function showDirectory(){
  workspace.removeAttribute('data-chart');
  directoryList.scrollTop=directoryOffset;
  (directoryList.querySelector('.person.selected')||$('#add-person')).focus({preventScroll:true});
  clearTrashSelection();
}
$('#directory-back').onclick=showDirectory;
$('#close-main').addEventListener('click',()=>workspace.removeAttribute('data-chart'));
function render(){
  roster.refresh();
  if(selected&&!data.people.some(person=>person.id===selected)){
    workspace.removeAttribute('data-chart');
    selected=[...data.people].sort(compareDirectoryPeople)[0]?.id;
  }
  refreshEventLog();clearTrashSelection();renderDesktopNotes(data.desktopNotes||[]);
  renderDirectory();
  renderDetail();
}
function renderDirectory(){
  const offset=directoryList.scrollTop;
  const query=$('#search').value.toLowerCase();const people=data.people.filter(p=>[personName(p),p.firstName,p.middleName,p.lastName,p.preferredName,p.name].filter(Boolean).join(' ').toLowerCase().includes(query)).sort(compareDirectoryPeople);
  $('#people').replaceChildren();
  let previousGroup='';
  for(const p of people){
    const group=p.deceased?'deceased':p.prospective?'prospective':'';
    const collapsed=group==='deceased'?deceasedCollapsed:prospectiveCollapsed;
    if(group&&group!==previousGroup){
      previousGroup=group;
      const deceased=group==='deceased';
      const count=people.filter(person=>deceased?person.deceased:person.prospective&&!person.deceased).length;
      const divider=element('button',(collapsed?'▸ ':'▾ ')+(deceased?'Deceased':'Prospective')+' ('+count+')','directory-divider '+group+'-divider');
      divider.type='button';divider.setAttribute('aria-expanded',String(!collapsed));
      divider.setAttribute('aria-label',(collapsed?'Show ':'Hide ')+group+' people');
      divider.onclick=()=>{
        if(deceased)deceasedCollapsed=!collapsed;else prospectiveCollapsed=!collapsed;
        try{localStorage.setItem('infirmary.'+group+'Collapsed',String(!collapsed));}catch{}
        renderKeepingDraft();$('#people .'+group+'-divider')?.focus();
      };
      $('#people').append(divider);
    }
    if(group&&collapsed)continue;
    const button=element('button',undefined,'person'+(selected===p.id?' selected':''));button.type='button';button.dataset.personId=p.id;button.setAttribute('aria-pressed',String(selected===p.id));button.append(element('strong',personName(p)));const fullName=[p.firstName,p.middleName,p.lastName].filter(Boolean).join(' ');if(fullName && fullName!==personName(p))button.append(element('span',fullName));button.onclick=()=>selectPerson(p.id);makeTrashable(button,{personId:p.id});const row=element('div',undefined,'person-row'+(group?' '+group+'-row':'')),edit=element('button','✎','record-pencil');edit.type='button';edit.title='Edit record';edit.setAttribute('aria-label','Edit record for '+personName(p));edit.onclick=()=>openPerson(p.id);row.append(button,edit);$('#people').append(row);
  }
  if(!people.length)$('#people').append(element('p',query?'No matching people.':'Your directory is empty.','empty'));
  $('#people-count').textContent=`${data.people.length} ${data.people.length===1?'person':'people'} in directory`;
  directoryList.scrollTop=offset;
}
function selectPerson(id){
  if(!data.people.some(person=>person.id===id))return;
  if(selected===id){showChart();return;}
  selected=id;clearTrashSelection();
  for(const button of document.querySelectorAll('#people .person')){const chosen=button.dataset.personId===id;button.classList.toggle('selected',chosen);button.setAttribute('aria-pressed',String(chosen));}
  renderDetail();
  showChart();
}
function quickNoteCard(person,note,tag='li'){
    const li=element(tag,undefined,'note');li.tabIndex=0;if(canEditNote(note,getCurrentUser()))makeTrashable(li,{personId:person.id,noteId:note.id},()=>canEditNote(note,getCurrentUser()));else{li.draggable=false;li.title='Only the original author can delete this note';li.addEventListener('dragstart',event=>event.preventDefault());}const meta=element('div',undefined,'note-meta'),time=element('time',formatTime(currentNoteTime(note)));time.dateTime=currentNoteTime(note);
    meta.append(time,element('span','Entered by '+(note.authorName||'Unattributed (legacy or signed out)'),'note-author'));
    if(canEditNote(note,getCurrentUser())){const edit=element('button','✎','note-pencil');edit.type='button';edit.setAttribute('aria-label','Edit your note from '+formatTime(currentNoteTime(note)));edit.onclick=()=>openNoteEditor(person.id,note.id);meta.append(edit);}
    li.append(meta,element('p',currentNoteText(note)));
    if(note.edits?.length)li.append(element('small','Edited '+formatTime(note.edits.at(-1).editedAt),'muted'));
    attachmentRow(li,noteLinks(note));
    return li;
}
const archive=$('#quick-archive'),archiveList=$('#archive-list');
let archiveState;
function newestFirst(a,b){
  return Date.parse(currentNoteTime(b))-Date.parse(currentNoteTime(a))||a.id.localeCompare(b.id);
}
function clearArchive(){
  archiveState=null;
  archiveList.replaceChildren();
  $('#archive-title').textContent='Quick Note Archive';
  $('#archive-filters').reset();
  $('#archive-include').checked=true;
  $('#archive-status').textContent='';
  $('#archive-error').textContent='';
  $('#window-dock [data-window="quick-archive"]')?.remove();
  archive.close();
}
archive.addEventListener('close',()=>{
  if(!archive.open&&!$('#window-dock [data-window="quick-archive"]'))clearArchive();
});
function openArchive(person){
  if(archiveState?.id!==person.id){
    clearArchive();
    archiveState={id:person.id,checked:new Set(),expanded:new Set(),ascending:false};
    refreshArchive();
    archiveList.scrollTop=0;
  }
  showWindow(archive);
}
function refreshArchive(){
  const state=archiveState;
  if(!state)return;
  const person=data.people.find(p=>p.id===state.id);
  if(!person)return clearArchive();
  $('#archive-title').textContent='Quick Note Archive — '+personName(person);
  updateWindowTitle(archive);
  const ids=new Set(person.notes.map(n=>n.id));
  for(const set of [state.checked,state.expanded])for(const id of set)if(!ids.has(id))set.delete(id);
  const scroll=archiveList.scrollTop;
  state.person=person;
  state.rows=[...person.notes].sort(newestFirst).map(note=>{
    const time=currentNoteTime(note),stamp=formatTime(time),files=noteLinks(note);
    const row=element('div',undefined,'archive-row'),summary=element('div',undefined,'archive-grid');
    const arrow=element('button'),check=element('input'),date=element('time',stamp);
    date.dateTime=time;
    check.type='checkbox';check.checked=state.checked.has(note.id);
    check.setAttribute('aria-label','Select note from '+stamp);
    check.onchange=()=>{
      if(check.checked)state.checked.add(note.id);else state.checked.delete(note.id);
      archiveStatus();
    };
    const text=currentNoteText(note);
    summary.append(arrow,check,date,element('span',files.length?'📎 '+files.length:'','archive-count'),
      element('span',text.slice(0,250)+(text.length>250?'…':''),'archive-preview'),
      element('span',note.authorName?.trim()||'Not recorded','archive-author'));
    row.append(summary);
    function toggle(open){
      if(open)state.expanded.add(note.id);else state.expanded.delete(note.id);
      arrow.textContent=open?'▼':'▶';
      arrow.setAttribute('aria-expanded',String(open));
      arrow.setAttribute('aria-label',(open?'Collapse':'Expand')+' note from '+stamp);
      if(open)row.append(quickNoteCard(person,note,'div'));
      else row.querySelector('.note')?.remove();
    }
    toggle(state.expanded.has(note.id));
    arrow.onclick=()=>toggle(!state.expanded.has(note.id));
    return {note,row,toggle,day:localNoteDate(time).slice(0,10),text:text.toLowerCase()};
  });
  orderArchive();
  archiveList.scrollTop=scroll;
}
function orderArchive(){
  const {rows,ascending}=archiveState;
  $('#archive-sort').textContent='Date and time '+(ascending?'↑':'↓');
  archiveList.replaceChildren(...(ascending?[...rows].reverse():rows).map(r=>r.row));
  filterArchive();
}
function filterArchive(){
  const term=$('#archive-search').value.trim().toLowerCase(),from=$('#archive-from').value,to=$('#archive-to').value;
  for(const {row,text,day} of archiveState.rows){
    row.hidden=!!((from&&day<from)||(to&&day>to)||!text.includes(term));
  }
  archiveList.scrollTop=0;
  archiveStatus();
}
function archiveStatus(){
  const {rows,checked,printing}=archiveState;
  let shown=0,hidden=0,hasFiles=false;
  for(const {row,note} of rows){
    if(!row.hidden)shown++;
    if(checked.has(note.id)){
      if(row.hidden)hidden++;
      if(noteLinks(note).length)hasFiles=true;
    }
  }
  $('#archive-status').textContent=shown+' of '+rows.length+' shown · '+checked.size+' selected'+(hidden?' (includes '+hidden+' hidden for print)':'');
  $('#archive-print').disabled=!checked.size||!!printing;
  $('#archive-include').parentElement.hidden=!hasFiles;
}
$('#archive-filters').onsubmit=e=>e.preventDefault();
$('#archive-filters').oninput=filterArchive;
$('#archive-clear').onclick=()=>{$('#archive-filters').reset();filterArchive();};
$('#archive-sort').onclick=()=>{archiveState.ascending=!archiveState.ascending;orderArchive();};
$('#archive-collapse').onclick=()=>{
  for(const {toggle,note} of archiveState.rows)if(archiveState.expanded.has(note.id))toggle(false);
};
$('#archive-print').onclick=async()=>{
  const state=archiveState;
  if(!workspaceReady||!state||state.printing)return;
  const notes=state.rows.map(r=>r.note).filter(n=>state.checked.has(n.id));
  if(state.ascending)notes.reverse();
  if(!notes.length)return;
  const epoch=sessionEpoch;
  state.printing=true;archiveStatus();$('#archive-error').textContent='';
  try{
    await printDocument({title:'Clinical quick notes',person:structuredClone(state.person),
      sections:notes.map(n=>({title:formatTime(currentNoteTime(n))+' · '+(n.authorName||'Not recorded'),lines:[currentNoteText(n)]})),
      appendPages:attachmentPages(notes.flatMap(noteLinks),$('#archive-include'))});
    if(epoch===sessionEpoch)appendActivity('note.print_requested','person',state.id,notes.length+' quick notes requested for print',state.id);
  }catch(error){if(state===archiveState)$('#archive-error').textContent=error.message;}
  finally{state.printing=false;if(state===archiveState)archiveStatus();}
};

function renderDetail(){
  refreshArchive();
  const panel=$('#detail');panel.replaceChildren();const person=data.people.find(p=>p.id===selected);
  $('#chart-back-name').textContent=person?personName(person):'';
  if(!person){const blank=element('div',undefined,'empty');blank.append(element('div','▤','empty-icon'),element('h2','A place for everyday care'),element('p','Add a person to begin, or connect Google Drive to pull an existing directory.'));panel.append(blank);return;}
  const header=element('div',undefined,'person-header'),title=element('div'),avatar=makeAvatar(person);
  title.append(element('div','PERSON RECORD','eyebrow'),element('h2',personName(person)));
  if(person.prospective&&!person.deceased)title.append(element('div','Prospective resident','prospective-label'));
  const editRecord=element('button','✎','record-pencil');editRecord.type='button';editRecord.title='Edit record';editRecord.setAttribute('aria-label','Edit this record');editRecord.onclick=()=>openPerson(person.id);
  const avatarGroup=element('div',undefined,'avatar-group');avatarGroup.append(avatar);if(person.deceased)avatarGroup.append(makeCrucifix());
  const recordActions=element('div',undefined,'record-actions'),upload=element('button','Upload file…');upload.type='button';upload.onclick=()=>openUpload(person.id);recordActions.append(editRecord,upload);header.append(avatarGroup,title,recordActions);panel.append(header);
  const navigation=element('nav',undefined,'chart-navigation');navigation.setAttribute('aria-label','Chart sections');
  for(const section of ['Demographics','Vital Signs','Medications','Medical History','Immunizations']){const item=element('button',section);item.type='button';const icon=section==='Vital Signs'?smallIcon('stethoscope'):calendarSymbol(document,{'Demographics':'record','Medications':'pills','Medical History':'dna','Immunizations':'syringe'}[section]);icon.classList.add('small-icon');if(section!=='Vital Signs')icon.classList.add('chart-symbol');item.prepend(icon);item.setAttribute('aria-haspopup','dialog');item.onclick=()=>{if(section==='Vital Signs'){openVitals(person.id);return;}if(section==='Demographics'){openDemographics(person.id);return;}if(section==='Medications'){openMedications(person.id);return;}if(section==='Immunizations'){openImmunizations(person.id);return;}if(section==='Medical History'){openHistory(person.id);return;}$('#chart-section-title').textContent=section;$('#chart-section-message').textContent=section+' is not available yet.';$('#chart-section-dialog').showModal();};navigation.append(item);}panel.append(navigation);
  const overview=element('div',undefined,'person-overview'),facts=element('div',undefined,'person-facts'),dimensions=element('aside',undefined,'person-vitals-summary');dimensions.setAttribute('aria-label','Latest height and weight');overview.append(facts,dimensions);panel.append(overview);chartVitalSummary(dimensions,person.id);
  const legalName=[person.firstName,person.middleName,person.lastName].filter(Boolean).join(' ');
  if(legalName && legalName!==personName(person))facts.append(element('p',legalName,'muted legal-name'));
  if(person.birthDate && Object.values(person.birthDate).some(Boolean)){const b=person.birthDate;facts.append(element('p',`Date of birth: ${b.month||'—'} / ${b.day||'—'} / ${b.year||'—'}`,'muted'));}
  facts.append(element('p',personAgeLine(person),'muted age'));
  const codeStatus=person.demographics?.codeStatus?.trim();
  if(codeStatus)facts.append(element('p','Code status: '+codeStatus,'code-status'));
  if(person.noKnownAllergies)facts.append(element('p','No known allergies','allergies'));
  else if(person.allergies?.trim())facts.append(element('p','Allergies: '+person.allergies.trim(),'allergies'));
  if(person.deceased)facts.append(element('p',`Date of death: ${formatDeathDate(person.deathDate)}`,'death-status'));
  const folderSection=element('section',undefined,'person-folders'),folderHeading=element('div',undefined,'notes-heading'),attach=element('button','Attach folder…');attach.type='button';attach.onclick=()=>openPersonFolder(person.id);folderHeading.append(element('h3','Drive folders'),attach);folderSection.append(folderHeading);
  const documentsLink=element('button','Documents','chart-documents-link');
  documentsLink.type='button';
  documentsLink.prepend(smallIcon('document'));
  const folders=[...(person.driveFolders||[])].sort((a,b)=>Number(b.id===person.residentFolderId)-Number(a.id===person.residentFolderId));
  const showDocuments=folder=>browseFolder(folder?[folder]:[],{
    name:personSelectionLabel(person),folders,defaultId:person.residentFolderId,
    attach:()=>openPersonFolder(person.id),
    upload:target=>openUpload(person.id,target)
  });
  documentsLink.onclick=()=>showDocuments(folders[0]);
  navigation.append(documentsLink);
  for(const folder of folders){const row=element('div',undefined,'folder-entry'),detach=element('button','×','detach-folder');detach.type='button';detach.title='Detach folder';detach.setAttribute('aria-label','Detach folder '+(folder.name||'Drive folder'));detach.onclick=()=>openDetachFolder(person.id,folder.id);const link=element('a',folder.name||'Drive folder','folder-link');link.href=`https://drive.google.com/drive/folders/${encodeURIComponent(folder.id)}`;link.target='_blank';link.rel='noopener noreferrer';link.onclick=event=>{event.preventDefault();showDocuments(folder);};if(folder.id!==person.residentFolderId)row.append(detach);row.append(link);folderSection.append(row);}
  if(!person.driveFolders?.length)folderSection.append(element('p','No folders attached.','muted'));
  const documents=element('section',undefined,'clinical-documents');panel.append(documents);chartDocuments(documents,person.id);
  if(person.info)panel.append(element('p',person.info,'info'));
  const heading=element('div',undefined,'notes-heading quick-notes-heading');heading.append(element('h3','Clinical quick notes'),element('span',`${person.notes.length} entries`,'muted'));panel.append(heading);
  const form=element('form',undefined,'note-form'),input=element('input');input.required=true;input.maxLength=10000;input.placeholder='Type a note and press Enter…';input.setAttribute('aria-label','New note');input.autocomplete='off';const submit=element('button','Add');submit.type='submit';form.append(input,submit);
  const draft=quickDrafts.get(person.id)||{files:[],text:''};
  input.value=draft.text;
  const track=()=>{draft.text=input.value;if(draft.text||draft.files.length)quickDrafts.set(person.id,draft);else quickDrafts.delete(person.id);};
  input.addEventListener('input',track);
  const links=element('div',undefined,'quick-links');
  attachmentControls(links,draft.files,person.id,()=>{
    // A sync can replace the chart while a modal attachment editor is open.
    if(!workspaceReady||!data.people.some(p=>p.id===person.id))return;
    track();
    if(!links.isConnected&&person.id===selected)renderDetail();
  });
  panel.append(form,links,element('p',getCurrentUser()?'Each note records your Google account. Newest entries appear first.':'Connect Google Drive to attribute notes to your account and enable author-only editing. Signed-out notes remain unattributed.','hint'));
  const notes=element('ol',undefined,'notes');
  for(const note of [...person.notes].sort(newestFirst).slice(0,10))notes.append(quickNoteCard(person,note));
  if(!person.notes.length)notes.append(element('li','No notes yet. Add the first entry above.','empty'));
  const extra=person.notes.length-10;
  const more=element('li',undefined,'quick-more');
  const archiveButton=element('button',extra<0?'Go to archive…':'View more quick notes…'+(extra>0?' ('+extra+')':''));
  archiveButton.onclick=()=>openArchive(person);
  more.append(archiveButton);notes.append(more);
  panel.append(notes,folderSection);
  form.onsubmit=async event=>{
    event.preventDefault();
    const text=input.value.trim();
    if(!text||quickSaving)return;
    track();
    const commit=refs=>{
      const next=structuredClone(data),p=next.people.find(p=>p.id===person.id),now=new Date().toISOString(),user=getCurrentUser();
      if(!p||!workspaceReady)throw Error('Reopen this chart before saving.');
      p.notes.push({id:crypto.randomUUID(),text,createdAt:now,...(refs.length?{attachments:refs}:{}),...(user?{authorId:user.id,authorName:user.name}:{})});
      p.updatedAt=now;
      if(!save(next))throw Error('Could not save the quick note.');
      quickDrafts.delete(person.id);
      if(refs.length)void runSync(true);
      if(selected===person.id){render();$('.note-form input')?.focus();$('.notes').scrollTop=0;}
    };
    try{
     if(!draft.files.length)return commit([]);
     await saveQuickAttachments(draft.files,person.id,commit);
    }catch(error){toast(error.message);}
  };

}
selected=[...data.people].sort(compareDirectoryPeople)[0]?.id;render();
$('#search').oninput=()=>{
  clearTrashSelection();
  renderDirectory();
  directoryList.scrollTop=directoryOffset=0;
};
$('#add-person').onclick=()=>openPerson();
let recordBaseline,draftPersonId;
const recordFields=person=>JSON.stringify(Object.fromEntries(['firstName','middleName','lastName','preferredName','name','birthDate','info','allergies','noKnownAllergies','prospective','deceased','deathDate','photo','demographics'].map(key=>[key,person[key]])));
function openPerson(id=null){
  if(personSaveBusy){if(!$('#person-dialog').open)$('#person-dialog').showModal();return;}
  editPersonId=id;draftPersonId=id||crypto.randomUUID();const person=data.people.find(p=>p.id===id),form=$('#person-form');form.reset();clearPhotoPreview();
  recordBaseline=person?recordFields(person):null;fillAdditional(person);
  $('#person-dialog-title').textContent=person?'Edit record':'New person';$('#person-dialog .window-control').setAttribute('aria-label',person?'Minimize Edit record':'Minimize New person');$('#person-submit').textContent=person?'Save record':'Add person';$('#person-error').textContent='';
  for(const key of ['firstName','middleName','lastName','preferredName','info','allergies'])form.elements.namedItem(key).value=person?.[key]||'';
  if(person&&!person.firstName&&!person.lastName&&!person.preferredName)form.elements.namedItem('preferredName').value=person.name;
  for(const part of ['Month','Day','Year'])form.elements.namedItem('birth'+part).value=person?.birthDate?.[part.toLowerCase()]||'';
  const death=deathDateParts(person?.deathDate);for(const part of ['Month','Day','Year'])form.elements.namedItem('death'+part).value=death[part.toLowerCase()];
  $('#person-no-known-allergies').checked=Boolean(person?.noKnownAllergies);updateAllergyFields();
  form.elements.residentStatus.value=person?.prospective?'prospective':'current';
  $('#person-deceased').checked=Boolean(person?.deceased);updateDeathFields();
  showPhotoPreview(person);
  if(!$('#person-dialog').open)$('#person-dialog').showModal();form.elements.namedItem('lastName').focus();
}
function updateAllergyFields(){const checked=$('#person-no-known-allergies').checked;$('#allergy-fields').disabled=checked;}
$('#person-no-known-allergies').onchange=updateAllergyFields;
function updateDeathFields(){const enabled=$('#person-deceased').checked;$('#resident-status').disabled=enabled;$('#death-fields').disabled=!enabled;$('#death-fields').classList.toggle('enabled',enabled);}
$('#person-deceased').onchange=updateDeathFields;
function clearPhotoPreview(){if(photoPreviewUrl)URL.revokeObjectURL(photoPreviewUrl);photoPreviewUrl=undefined;delete $('#person-photo-preview').dataset.photoFile;$('#person-photo-preview').replaceChildren();}
function showPhotoPreview(person){const preview=$('#person-photo-preview');preview.textContent=person?initials(person):'＋';if(person?.photo)displayPhoto(preview,person);}
$('#person-photo').onchange=async()=>{const file=$('#person-photo').files[0];clearPhotoPreview();if(!file){showPhotoPreview(data.people.find(p=>p.id===editPersonId));return;}try{await validatePhoto(file);if($('#person-photo').files[0]!==file)return;photoPreviewUrl=URL.createObjectURL(file);const image=element('img');image.src=photoPreviewUrl;image.alt='Selected profile photo preview';$('#person-photo-preview').replaceChildren(image);$('#person-error').textContent='';}catch(error){if($('#person-photo').files[0]!==file)return;$('#person-error').textContent=error.message;$('#person-photo').value='';showPhotoPreview(data.people.find(p=>p.id===editPersonId));}};
$('#person-dialog').addEventListener('cancel',event=>{if(personSaveBusy)event.preventDefault();});
$('#person-dialog').addEventListener('close',()=>{if(!personSaveBusy)clearPhotoPreview();});
$('#person-form').onsubmit=async event=>{
  event.preventDefault();if(personSaveBusy)return;
  const form=new FormData(event.target),firstName=form.get('firstName').trim(),middleName=form.get('middleName').trim(),lastName=form.get('lastName').trim(),preferredName=form.get('preferredName').trim();
  const birthDate={month:form.get('birthMonth'),day:form.get('birthDay'),year:form.get('birthYear')},deceased=form.get('deceased')==='on',deathDate=deceased?{month:form.get('deathMonth'),day:form.get('deathDay'),year:form.get('deathYear')}:'';
  const prospective=$('#person-form').elements.residentStatus.value==='prospective';
  const uploads=[];
  let demographics;try{demographics=readAdditional(uploads);for(const {entry,care} of uploads)if(care&&entry.file)validateCodeStatusFile(entry.file);}catch(error){$('#person-error').textContent=error.message;return;}
  const fields={demographics,firstName,middleName,lastName,preferredName,birthDate,deceased,deathDate,info:form.get('info').trim(),allergies:(form.get('allergies')||'').trim(),noKnownAllergies:form.get('noKnownAllergies')==='on'};
  const error=(!firstName&&!lastName&&!preferredName)?'Enter at least one name.':birthDateError(birthDate)||deathDateError(fields);
  $('#person-error').textContent=error;if(error)return;
  const id=draftPersonId,file=$('#person-photo').files[0];
  const saveEpoch=sessionEpoch;personSaveBusy=true;fillSettings();for(const control of $('#person-form').elements)control.disabled=true;
  try{
    let person=data.people.find(p=>p.id===id);
    if(editPersonId&&!person)throw new Error('This record was deleted while you were editing.');
    if(person&&recordFields(person)!==recordBaseline)throw new Error('This record changed while you were editing. Reopen it to review the latest details.');
    let photo=person?.photo,managedFolder;
    if(file){
      if(!hasDriveAccess())throw new Error('Connect Google Drive before saving a photo. Your form has been kept.');
      await validatePhoto(file);
      if(saveEpoch!==sessionEpoch)return;
    }
    if(!person||file||uploads.some(({entry})=>!entry.remote||entry.remote.inbox)){
      $('#person-error').textContent='Preparing the patient folder in Infirmary-BHR…';
      managedFolder=await ensureResidentFolder({id,...fields,name:personName({...fields,name:''})});
      if(saveEpoch!==sessionEpoch)return;
    }
    if(file){
      $('#person-error').textContent='Uploading photo directly to Drive…';
      const folder=managedFolder.id,photoActor=getCurrentUser(),uploaded=await uploadPersonFile(folder,file);
      if(saveEpoch!==sessionEpoch)return;
      if(!uploaded.id)throw new Error('Google did not return a photo file ID.');
      appendActivity('photo.uploaded','file',uploaded.id,'Profile photo uploaded to Drive folder '+folder,id,photoActor);
      photo={fileId:uploaded.id,folderId:folder};
    }
    const selectedFiles=new Map();
    if(uploads.length){
      for(const [index,{entry,policy,care}] of uploads.entries()){
        $('#person-error').textContent='Preparing document '+(index+1)+' of '+uploads.length+'…';
        const uploaded=entry.remote||await uploadPersonFile(managedFolder.id,entry.file);
        if(saveEpoch!==sessionEpoch)return;
        if(typeof uploaded.id!=='string'||!/^[-\w]+$/.test(uploaded.id))throw new Error('Invalid document file ID.');
        // Reuse successful uploads if another file fails and the user retries.
        const ref={fileId:uploaded.id,name:(entry.remote||entry.file).name.slice(0,255)};
        if(entry.remote)selectedFiles.set(uploaded.id,entry.remote);
        else entry.ref=ref;
        if(!care)policy.documents.push(ref);
        else if(!demographics.codeStatusDocument)demographics.codeStatusDocument=ref;
        else (demographics.advanceCareDocuments??=[]).push(ref);
      }
    }
    function commitRecord(){
      if(saveEpoch!==sessionEpoch)throw Error('Connection changed.');
      const next=structuredClone(data);person=next.people.find(p=>p.id===id);
      if(editPersonId&&!person)throw new Error('This record was deleted during the upload. Uploaded files remain in Drive.');
      if(person&&recordFields(person)!==recordBaseline)throw new Error('This record changed during the upload. Uploaded files remain in Drive. Reopen the record before saving details.');
      const updated={...(person||{id,notes:[],driveFolders:[]}),...fields,updatedAt:new Date().toISOString(),...(photo?{photo}:{})};
      if(prospective)updated.prospective=true;else delete updated.prospective;
      updated.name=personName({...updated,name:''});if(managedFolder)linkResidentFolder(updated,managedFolder);
      if(person)next.people[next.people.findIndex(p=>p.id===id)]=updated;else next.people.push(updated);
      if(!save(next))throw Error('Could not save this record.');
      const editingSame=selected===id;
      selected=id;
      if(!mobileLayout()||!editPersonId){$('#search').value='';directoryOffset=0;}
      if(editingSame)renderKeepingDraft();else render();
      $('#person-dialog').close();
      if(mobileLayout())showChart();
      event.target.reset();$('#dem-policies').replaceChildren();clearPhotoPreview();$('#person-error').textContent='';
    }
    if(selectedFiles.size){
      await withAttachments([...selectedFiles.values()],editPersonId,commitRecord,{recordFolder:managedFolder?.id});
    }else commitRecord();
  }catch(error){if(saveEpoch===sessionEpoch)$('#person-error').textContent=error.message;}
  finally{personSaveBusy=false;fillSettings();for(const control of $('#person-form').elements)control.disabled=false;updateDeathFields();updateAllergyFields();}
};
function formatTime(value){return new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});}
function initials(person){return personName(person).split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();}
function makeCrucifix(){
  const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');icon.setAttribute('viewBox','0 0 24 40');icon.setAttribute('class','deceased-crucifix');icon.setAttribute('role','img');icon.setAttribute('aria-label','Deceased — crucifix');icon.setAttribute('focusable','false');
  icon.innerHTML='<path d="M9 1h6v9h8v6h-8v23H9V16H1v-6h8z" fill="currentColor"/><g fill="#eee" stroke="#332332" stroke-width="1"><circle cx="12" cy="10" r="2.3"/><path d="m11 13-6-2-1 2 6 3v9l2 7 2-1-1-7 1-8 6-3-1-2-6 2z"/></g>';
  return icon;
}
function makeAvatar(person){const avatar=element(person.photo?'button':'div',initials(person),'avatar');if(person.photo){avatar.type='button';avatar.classList.add('photo-button');avatar.title='View full profile photo';avatar.setAttribute('aria-label','View full profile photo of '+personName(person));avatar.setAttribute('aria-haspopup','dialog');avatar.onclick=()=>openPhotoViewer(person);displayPhoto(avatar,person);}return avatar;}
async function displayPhoto(avatar,person){
  const fileId=person.photo.fileId,generation=photoGeneration;avatar.dataset.photoFile=fileId;if(!hasDriveAccess()){avatar.title='Connect Google Drive to view profile photo';return;}
  try{const url=await profilePhotoUrl(fileId);if(!avatar.isConnected||!hasDriveAccess()||generation!==photoGeneration||avatar.dataset.photoFile!==fileId)return;const img=element('img');img.alt='Profile photo of '+personName(person);img.src=url;img.onerror=()=>{avatar.textContent=initials(person);avatar.title='Photo unavailable';};avatar.replaceChildren(img);
  }catch{photoUrls.delete(fileId);avatar.title='Photo unavailable; initials shown';}
}
function profilePhotoUrl(fileId){let pending=photoUrls.get(fileId);if(!pending){pending=readPersonPhoto(fileId).then(blob=>URL.createObjectURL(blob));photoUrls.set(fileId,pending);}return pending;}
function clearPhotoViewer(){photoViewerRequest++;const dialog=$('#photo-viewer-dialog');if(dialog.open)dialog.close();$('#photo-viewer-image').replaceChildren();$('#photo-viewer-status').textContent='';$('#photo-viewer-title').textContent='Profile photo';}
async function openPhotoViewer(person){
 if(!workspaceReady||!hasDriveAccess()||!person.photo)return;const request=++photoViewerRequest,generation=photoGeneration,dialog=$('#photo-viewer-dialog');$('#photo-viewer-title').textContent='Profile photo — '+personName(person);$('#photo-viewer-image').replaceChildren();$('#photo-viewer-status').textContent='Loading photo…';if(!dialog.open)dialog.showModal();
 try{const url=await profilePhotoUrl(person.photo.fileId);if(request!==photoViewerRequest||generation!==photoGeneration||!dialog.open||!workspaceReady||!hasDriveAccess())return;
  const image=element('img');image.alt='Full profile photo of '+personName(person);image.onload=()=>{if(request===photoViewerRequest)$('#photo-viewer-status').textContent='';};image.onerror=()=>{if(request===photoViewerRequest){image.remove();$('#photo-viewer-status').textContent='This image could not be displayed.';}};image.src=url;$('#photo-viewer-image').replaceChildren(image);
 }catch(error){if(request!==photoViewerRequest||!dialog.open)return;photoUrls.delete(person.photo.fileId);$('#photo-viewer-status').textContent=[403,404].includes(error.status)?'Photo unavailable. Your Google account may need access to its Google Drive folder.':'Photo unavailable. '+error.message;}
}
$('#photo-viewer-dialog').addEventListener('close',()=>{if(!$('#photo-viewer-dialog').open)clearPhotoViewer();});
function clearPhotos(){clearPhotoViewer();photoGeneration++;for(const pending of photoUrls.values())pending.then(url=>URL.revokeObjectURL(url)).catch(()=>{});photoUrls.clear();}
function renderKeepingDraft(){const owner=selected,input=$('.note-form input'),draft=input?.value,focused=document.activeElement===input;render();if(owner!==selected)return;if($('.note-form input')&&draft)$('.note-form input').value=draft;if(focused)$('.note-form input')?.focus();}
function openNoteEditor(personId,noteId){const note=data.people.find(p=>p.id===personId)?.notes.find(n=>n.id===noteId);if(!note||!canEditNote(note,getCurrentUser())){toast('Connect the original author’s Google account to edit this note.');return;}noteEditTarget={personId,noteId,baseline:JSON.stringify(note),files:structuredClone(noteLinks(note))};
 $('#quick-include').checked=true;
 attachmentControls($('#quick-edit-links'),noteEditTarget.files,personId,()=>{},$('#quick-include'));$('#note-edit-text').value=currentNoteText(note);$('#note-edit-time').value=localNoteDate(currentNoteTime(note));$('#note-edit-error').textContent='';$('#note-dialog').showModal();$('#note-edit-text').focus();}
async function saveQuickAttachments(files,id,commit){
 const wait=element('dialog');wait.dataset.simple='true';wait.textContent='Saving note and attachments…';
 wait.oncancel=e=>e.preventDefault();document.body.append(wait);wait.showModal();
 quickSaving=true;externalBusy('quick-attachments',true);
 try{await withAttachments(files,id,commit);}
 finally{quickSaving=false;wait.close();wait.remove();externalBusy('quick-attachments',false);}
}
$('#note-dialog').addEventListener('close',()=>{
 if(!$('#note-dialog').open){noteEditTarget=null;$('#quick-edit-links').replaceChildren();}
});
$('#note-edit-form').onsubmit=async event=>{
 event.preventDefault();
 const target=noteEditTarget;if(quickSaving)return;
 if(!target){$('#note-edit-error').textContent='Only the Google account that entered this note can edit it. Reopen the note first.';return;}
 const {personId,noteId,baseline,files}=target;
 try{
  const text=$('#note-edit-text').value,time=new Date($('#note-edit-time').value).toISOString();
  if(!text.trim())throw Error('A note cannot be empty.');
  function commit(refs){
   const next=structuredClone(data),person=next.people.find(p=>p.id===personId),index=person?.notes.findIndex(n=>n.id===noteId),note=person?.notes[index];
   if(target!==noteEditTarget||JSON.stringify(note)!==baseline)throw Error('This note changed. Reopen it before editing.');
   const originalTime=currentNoteTime(note);
   const updated=editNote(note,getCurrentUser(),text,new Date().toISOString(),localNoteDate(originalTime)===localNoteDate(time)?originalTime:time);
   if(!sameLinks(noteLinks(note),refs))updated.edits.at(-1).attachments=refs;
   person.notes[index]=updated;
   person.updatedAt=new Date().toISOString();
   if(!save(next))throw Error('Could not save the quick note.');
   if(updated.edits.at(-1).attachments)void runSync(true);
   $('#note-dialog').close();renderKeepingDraft();
  }
  if(files.length)await saveQuickAttachments(files,personId,commit);else commit([]);
 }catch(error){$('#note-edit-error').textContent=error.message;}
};
function localNoteDate(iso){const date=new Date(iso);return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,19);}
$('#note-trash').onclick=()=>{if(noteEditTarget)document.dispatchEvent(new CustomEvent('trash-request',{detail:{personId:noteEditTarget.personId,noteId:noteEditTarget.noteId}}));};
$('#note-print').onclick=async()=>{if(!noteEditTarget||!workspaceReady)return;const person=data.people.find(p=>p.id===noteEditTarget.personId),note=person?.notes.find(n=>n.id===noteEditTarget.noteId);if(!note||!canEditNote(note,getCurrentUser()))return;const stamp=sessionEpoch;$('#note-print').disabled=true;try{const date=new Date($('#note-edit-time').value);if(!Number.isFinite(date.getTime()))throw new Error('Enter a valid note date and time.');const text=$('#note-edit-text').value;await printDocument({appendPages:attachmentPages(noteEditTarget.files,$('#quick-include')),title:'Clinical quick note',person:structuredClone(person),sections:[{lines:[text]}],subtitle:'Note date: '+date.toLocaleString()+' · Entered by '+note.authorName+(text!==currentNoteText(note)||date.getTime()!==Date.parse(currentNoteTime(note))?' · Unsaved changes':'')});if(stamp===sessionEpoch)appendActivity('note.print_requested','note',note.id,'Quick note print dialog requested',person.id);}catch(error){if(stamp===sessionEpoch)$('#note-edit-error').textContent=error.message;}finally{$('#note-print').disabled=false;}};
for(const button of document.querySelectorAll('[data-close]'))button.onclick=()=>document.getElementById(button.dataset.close).close();
$('#export').onclick=()=>{if(!workspaceReady||!hasDriveAccess()){lockWorkspace();return;}const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=element('a');link.href=url;link.download='people_directory.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
let driveConfig={...window.INFIRMARY_CONFIG},googleReady=false,googleLoading=false,connecting=false,connected=false,pickerReady=false,folderTarget,syncing=false,syncAgain=false,loggingOut=false,syncPromise=null,uploading=false,uploadPersonId,fileBusy=false;
let autoSyncSeconds=10,autoSyncTimer;try{autoSyncSeconds=loadSyncInterval(localStorage);}catch{}
const externalOperations=new Set();
function externalBusy(name,value){if(value)externalOperations.add(name);else externalOperations.delete(name);fileBusy=externalOperations.size>0;fillSettings();}
try{
  const remembered=JSON.parse(localStorage.getItem('infirmary.drive')||'{}');
  driveConfig={...remembered,...Object.fromEntries(Object.entries(driveConfig).filter(([,value])=>value))};
}catch{}
let dataWorkspace=driveConfig.folder;
function selectLinkedWorkspace(){
  const requested=new URLSearchParams(location.hash.slice(1)).get('workspace');
  if(!requested)return;
  if(!/^[-_a-zA-Z0-9]+$/.test(requested)||requested==='root')throw new Error('This BHR sign-in link has an invalid workspace. Ask your administrator for a new link.');
  if(requested===driveConfig.folder)return;
  if((workspaceReady||data.people.length||data.desktopNotes?.length)&&dataWorkspace!==requested){
    throw new Error('This browser has records from another workspace. Open the original BHR link and log out before switching.');
  }
  driveConfig={...driveConfig,folder:requested,folderName:undefined,existingWorkspace:true};
}

// This owner survives a Drive 401, which clears the access token and profile.
let verifiedOwner=null,recovery=null;
// Keep drafts outside the locked chart until resumeEditors verifies both IDs.
function captureQuickDrafts(){
 if(!quickDrafts.size)return null;
 const pending=new Map(quickDrafts);
 const id=selected,input=$('.note-form input');
 const visible=pending.has(id)&&!$('#records-window').hidden&&(!mobileLayout()||workspace.hasAttribute('data-chart'));
 const front=visible&&document.activeElement===input;
 const caret=front?[input.selectionStart,input.selectionEnd,input.selectionDirection]:null;
 return {front,restore(){
  const present=new Set(data.people.map(person=>person.id));
  for(const [key,draft] of pending)if(present.has(key))quickDrafts.set(key,draft);
  if(quickDrafts.size<pending.size)toast('A chart is no longer available. Its quick note could not be restored.');
  if(visible&&present.has(id)){
   selected=id;
   openMainWindow();
   render();
   showChart();
   if(caret){
    const field=$('.note-form input');
    field.focus();
    field.setSelectionRange(...caret);
   }
  }else if(quickDrafts.has(selected))render();
 }};
}
function preserveEditors(){
 if(!workspaceReady||!verifiedOwner||sessionCleared)return;
 const drafts=[captureQuickDrafts(),captureCalendar(),captureRundown()].filter(Boolean);
 if(drafts.length)recovery={...verifiedOwner,drafts};
}
function verifyRecovery(folder){
 if(!recovery)return;
 if(getCurrentUser()?.id!==recovery.user)throw Error('Reconnect with the original Google account to resume editing.');
 if(folder!==recovery.folder)throw Error('Reconnect to the original Infirmary-BHR folder to resume editing.');
}
function resumeEditors(){
 verifiedOwner={user:getCurrentUser().id,folder:getWorkspaceFolder()};
 if(!recovery)return;
 verifyRecovery(verifiedOwner.folder);
 if($('#drive-dialog').open)$('#drive-dialog').close();
 // Restore the previously focused window last.
 for(const draft of recovery.drafts.sort((a,b)=>Number(a.front)-Number(b.front)))draft.restore();
 recovery=null;fillSettings();
}
window.addEventListener('beforeunload',event=>{
 if(recovery){event.preventDefault();event.returnValue='';}
});
function fillSettings(){
  $('#resume-message').hidden=!recovery;
  $('#google-connect-label').textContent=recovery?'Reconnect with Google':'Continue with Google';
  $('#sync-status').hidden=!syncing;$('#auto-sync-status').textContent=syncDescription(autoSyncSeconds);
  const driveActive=connected&&hasDriveAccess(),driveReady=driveActive&&workspaceReady;$('#drive-dialog').classList.toggle('drive-connected',driveReady);$('#drive-connection-badge').hidden=!driveActive;const connectionLabel=driveReady?'● Connected to Google Drive':'Google signed in · finish directory sync';if($('#drive-connection-badge').textContent!==connectionLabel)$('#drive-connection-badge').textContent=connectionLabel;
  $('#sync-folder-name').textContent=driveConfig.folder?(driveConfig.folderName||'Directory folder selected'):'No directory folder selected';
  $('#google-connect').disabled=connecting||connected;
  $('#google-connect').setAttribute('aria-busy',String(connecting));
  $('#choose-sync-folder').disabled=!connected||!pickerReady;
  $('#open-shared-workspace').disabled=!connected||syncing;
  $('#copy-workspace-link').hidden=!driveReady||!getWorkspaceFolder();
  $('#edit-staff-profile').hidden=!workspaceReady;
  $('#use-drive-root').disabled=!connected;
  $('#sync').disabled=!connected||!driveConfig.folder||syncing;
  $('#manual-sync').disabled=syncing||!workspaceReady;
  $('#expense-open').disabled=$('#preferences-open').disabled=!workspaceReady;$('#export').disabled=!workspaceReady;$('#event-log-icon').disabled=!workspaceReady;
  $('#logout-power').disabled=!workspaceReady||loggingOut||personSaveBusy||uploading||fileBusy;
  updateAccountMenu(workspaceReady&&hasDriveAccess()?getCurrentUser():null);
  updateSessionPresence(workspaceReady&&hasDriveAccess()?(getCurrentUser()||{id:'current-session',name:'Connected Google account'}):null);
  $('#manual-sync').setAttribute('aria-busy',String(syncing));
  $('#choose-sync-folder').disabled ||= syncing||workspaceReady||!!recovery;
  $('#open-shared-workspace').disabled ||= workspaceReady||!!recovery;
  $('#shared-workspace-link').disabled=syncing||workspaceReady;
  $('#use-drive-root').disabled ||= syncing||workspaceReady||!!recovery;
  $('#disconnect').disabled=syncing;
}
fillSettings();
function rememberSettings(){try{localStorage.setItem('infirmary.drive',JSON.stringify(driveConfig));}catch{toast('Connection settings could not be remembered on this device.');}}
const missingGoogleSetup='Google Drive is not connected yet. The site administrator needs to finish Google sign-in setup. Connect to open the workspace.';
async function readyGoogle(){
  if(googleLoading)return;
  if(!driveConfig.clientId){$('#drive-status').textContent=missingGoogleSetup;return;}
  googleLoading=true;$('#drive-status').textContent='Preparing Google sign-in…';
  try{await prepareGoogle();googleReady=true;$('#drive-status').textContent=connected?'Connected to Google Drive.':'Ready. Continue with Google to sign in.';}
  catch(error){$('#drive-status').textContent=error.message+' Click Continue with Google to retry.';}
  finally{googleLoading=false;fillSettings();}
  if(googleReady&&driveConfig.pickerApiKey&&driveConfig.projectNumber){try{await preparePicker();pickerReady=true;}catch(error){$('#drive-status').textContent=error.message;}fillSettings();}
}
$('#drive-open').onclick=()=>{if(!$('#drive-dialog').open)$('#drive-dialog').showModal();fillSettings();readyGoogle();};
$('#copy-workspace-link').onclick=async()=>{
  const folder=getWorkspaceFolder();
  if(!workspaceReady||!hasDriveAccess()||!folder)return;
  const link=new URL(location.pathname,location.origin);
  link.hash=new URLSearchParams({workspace:folder}).toString();
  try{
    await navigator.clipboard.writeText(link.href);
    $('#drive-status').textContent='BHR sign-in link copied. Share it privately with staff.';
  }catch{
    window.prompt('Copy this BHR sign-in link and share it privately with staff.',link.href);
  }
};
$('#google-connect').onclick=async()=>{
  if(!driveConfig.clientId){$('#drive-status').textContent=missingGoogleSetup;return;}
  if(googleLoading){$('#drive-status').textContent='Google sign-in is loading. Please try again in a moment.';return;}
  // A ready SDK lets OAuth open directly from this click, avoiding popup blockers.
  if(!googleReady){await readyGoogle();return;}
  const authEpoch=sessionEpoch;connecting=true;fillSettings();$('#drive-status').textContent='Complete sign-in in the Google window. Close it to cancel.';
  try{await authorize(driveConfig.clientId);if(authEpoch!==sessionEpoch){disconnect();return;}connected=true;sessionCleared=false;clearPhotos();const user=await loadCurrentUser();$('#current-user').textContent='Google account: '+(user.email||user.googleName);if(authEpoch!==sessionEpoch){$('#current-user').textContent='';return;}if(recovery){
    verifyRecovery(recovery.folder);
    driveConfig.folder=recovery.folder;
  }else selectLinkedWorkspace();
  appendActivity('drive.connected','directory',driveConfig.folder||'unselected','Google Drive connection established');renderKeepingDraft();$('#drive-status').textContent='Signed in. Open the shared Infirmary-BHR folder supplied by your administrator.';if(driveConfig.folder&&!workspaceReady)await runSync();}
  catch(error){if(authEpoch!==sessionEpoch)return;disconnect();connected=false;$('#current-user').textContent='';$('#drive-status').textContent=error.message;}
  finally{connecting=false;fillSettings();}
};
async function chooseFolder(dialog){
  // Native Google Picker must appear above the app, outside a modal's top layer.
  const pickerEpoch=sessionEpoch;choosingFolder=true;dialog.close();try{const folder=await pickFolder(driveConfig);return pickerEpoch===sessionEpoch?folder:null;}finally{choosingFolder=false;if(pickerEpoch===sessionEpoch&&!dialog.open)dialog.showModal();}
}
$('#choose-sync-folder').onclick=async()=>{try{await authorize(driveConfig.clientId);const folder=await chooseFolder($('#drive-dialog'));if(folder){driveConfig.folder=folder.id;driveConfig.folderName=folder.name;driveConfig.existingWorkspace=true;rememberSettings();appendActivity('directory.selected','directory',folder.id,'Directory storage folder selected');fillSettings();$('#drive-status').textContent='Directory folder selected. Choose Sync directory to merge your records.';if(!workspaceReady)await runSync();}}catch(error){$('#drive-status').textContent=error.message;}};
$('#use-drive-root').onclick=()=>{if(workspaceReady)return;driveConfig.folder='root';driveConfig.existingWorkspace=false;driveConfig.folderName='Infirmary-BHR';rememberSettings();appendActivity('directory.selected','directory','root','Infirmary-BHR storage selected');fillSettings();$('#drive-status').textContent='Sync will create or reuse Infirmary-BHR and organize existing BHR files there.';if(!workspaceReady)runSync();};
$('#open-shared-workspace').onclick=async()=>{if(workspaceReady)return;try{const id=parseFolder($('#shared-workspace-link').value);if(id==='root')throw new Error('Use the shared folder link, not My Drive.');driveConfig.folder=id;driveConfig.existingWorkspace=true;driveConfig.folderName='Shared Infirmary-BHR';rememberSettings();await runSync();}catch(error){$('#drive-status').textContent=error.message;}};
function showStaffProfile(){const user=getCurrentUser();$('#staff-display-name').value=user?.name||'';$('#staff-profile-panel').hidden=false;$('#drive-status').textContent='Choose the name shown on your BHR entries, then continue.';$('#staff-display-name').focus();}
$('#edit-staff-profile').onclick=showStaffProfile;
initAccountMenu(()=>{if(!workspaceReady||!hasDriveAccess())return;if(!$('#drive-dialog').open)$('#drive-dialog').showModal();fillSettings();showStaffProfile();});
$('#save-staff-profile').onclick=async()=>{const epoch=sessionEpoch;$('#save-staff-profile').disabled=true;try{await saveStaffProfile($('#staff-display-name').value);if(epoch!==sessionEpoch)return;$('#staff-profile-panel').hidden=true;$('#current-user').textContent='Google account: '+(getCurrentUser().email||getCurrentUser().googleName)+' · BHR: '+getCurrentUser().name;await runSync();}catch(error){if(epoch===sessionEpoch)$('#drive-status').textContent=error.message;}finally{$('#save-staff-profile').disabled=false;}};
function clearProtectedWorkspace(removeStorage=true){
  if(removeStorage){
    // Remove only BHR data, preserving unrelated origin storage/preferences.
    // Do this before ending the session so a storage failure is retryable.
    localStorage.removeItem('infirmary.drive');
    localStorage.removeItem(KEY);
    if(localStorage.getItem(KEY)!==null)throw new Error('Browser records could not be cleared.');
    try{localStorage.setItem(LOGOUT_KEY,crypto.randomUUID());}catch{} // Removal itself also notifies other tabs.
  }
  recovery=null;verifiedOwner=null;
  $('#staff-profile-panel').hidden=true;$('#shared-workspace-link').value='';$('#staff-display-name').value='';sessionEpoch++;sessionCleared=true;syncAgain=false;choosingFolder=false;disconnect();connected=false;
  clearPhotos();clearPhotoPreview();clearTrashSelection();finishEntryDrag();clearStickyState();stickyEditId=null;stickyBaseline=null;
  data=emptyDirectory();dataWorkspace=undefined;selected=undefined;editPersonId=null;recordBaseline=undefined;noteEditTarget=undefined;folderTarget=undefined;uploadPersonId=undefined;trashTarget=undefined;
  for(const form of document.querySelectorAll('form'))form.reset();
  for(const input of document.querySelectorAll('input:not([type="checkbox"]),textarea'))input.value='';
  $('#upload-folder').replaceChildren();$('#person-deceased').checked=false;updateDeathFields();updateAllergyFields();
  for(const id of ['person-error','folder-error','upload-person-name','upload-status','note-edit-error','trash-entry-label','trash-error','sticky-error','current-user'])$('#'+id).textContent='';
  clearTimeout(toast.timer);$('#toast').textContent='';$('#toast').hidden=true;
  driveConfig={...window.INFIRMARY_CONFIG};
  document.querySelectorAll('#window-dock [data-window$="-dialog"]').forEach(button=>button.remove());
  storageFailed=false;$('.workspace').inert=false;render();lockWorkspace();
  $('#storage-status').textContent='No records stored on this device';$('#connection').textContent='Logged out';
  $('#drive-status').textContent='Logged out. Protected browser data cleared. Connect Google Drive to open BHR again.';
}
function disconnectWorkspace(logout=false){
  if(logout){clearProtectedWorkspace();return;}
  if(!sessionCleared&&connected)appendActivity('drive.disconnected','directory',driveConfig.folder||'unselected','Google Drive disconnected');
  $('#staff-profile-panel').hidden=true;$('#staff-display-name').value='';sessionEpoch++;syncAgain=false;disconnect();connected=false;clearPhotos();clearPhotoPreview();
  $('#person-form').reset();$('#upload-form').reset();$('#note-edit-text').value='';$('#sticky-text').value='';if($('.note-form input'))$('.note-form input').value='';
  $('#current-user').textContent='';renderKeepingDraft();fillSettings();$('#connection').textContent='Local workspace';$('#drive-status').textContent=logout?'Logged out. Connect Google Drive to open BHR again.':'Disconnected. Connect Google Drive to reopen the workspace.';lockWorkspace();
}
$('#disconnect').onclick=async()=>{await sharedPresence.leave();disconnectWorkspace();};
$('#logout-power').onclick=()=>{
  if(!workspaceReady)return;
  const drafts=quickDrafts.size>0||calendarDraftOpen()||rundownDraftOpen();
  $('#logout-draft-warning').hidden=!drafts;
  $('#confirm-logout').textContent=drafts?'Discard and log out':'Log out';
  $('#logout-dialog').showModal();$('#logout-dialog [data-close]').focus();
};
$('#confirm-logout').onclick=async()=>{
  if(loggingOut)return;
  if(personSaveBusy||uploading||fileBusy){toast('Wait for the current upload or record save to finish before logging out.');return;}
  loggingOut=true;fillSettings();
  const dialog=$('#logout-dialog'),status=$('#logout-status');
  dialog.querySelectorAll('button').forEach(button=>button.disabled=true);
  status.textContent='Syncing with Google Drive before logging out…';
  try{
    // An existing request used an older snapshot; wait, then send a fresh one.
    if(syncPromise)await syncPromise;
    // Log the request before the final upload; do not create unsynced events
    // after it, since successful logout now removes this browser's copy.
    appendActivity('session.logout_requested','session','current','User confirmed logout; final sync requested');
    if(!await runSync(false,true))throw new Error('Final sync did not complete.');
    status.textContent='Sync complete. Clearing this browser’s protected data…';
    await sharedPresence.leave();disconnectWorkspace(true);
  }catch(error){status.textContent='Logout did not finish. You are still signed in; local records are retained. Check your connection or browser storage and try Log out again. '+error.message;}
  finally{loggingOut=false;dialog.querySelectorAll('button').forEach(button=>button.disabled=false);fillSettings();}
};
$('#logout-dialog').addEventListener('cancel',event=>{if(loggingOut)event.preventDefault();});
$('#logout-dialog').addEventListener('close',()=>{$('#logout-status').textContent='';});

function runSync(automatic=false,finalLogout=false){
  if(loggingOut&&!finalLogout)return Promise.resolve(false);
  if(syncPromise){syncAgain=true;return syncPromise;}
  syncPromise=performSync(automatic).finally(()=>{
    syncPromise=null;const again=syncAgain;syncAgain=false;
    if(again&&!loggingOut&&workspaceReady&&hasDriveAccess())queueMicrotask(()=>runSync(true));
  });
  return syncPromise;
}
async function performSync(automatic=false){
  if(automatic&&!workspaceReady)return false;
  if(syncing){syncAgain=true;return;}
  if(storageFailed){if(!automatic)toast('Resolve local storage before syncing.');return;}
  if(!navigator.onLine){if(!automatic)toast('Offline. Notes will sync after your connection returns.');return;}
  if(!connected||!driveConfig.folder||!hasDriveAccess()){
    if(workspaceReady)lockWorkspace();
    if(connected&&!hasDriveAccess()){connected=false;clearPhotos();$('#current-user').textContent='';renderKeepingDraft();fillSettings();$('#connection').textContent='Reconnect Google Drive to resume sync';}
    if(!automatic){if(!$('#drive-dialog').open)$('#drive-dialog').showModal();readyGoogle();}
    return;
  }
  const epoch=sessionEpoch;syncing=true;fillSettings();$('#drive-status').textContent='Syncing with Google Drive…';
  try{
    if(!getCurrentUser())throw new Error('Sign in again to identify your Google account.');
    verifyRecovery(driveConfig.folder);
    const storage=await (driveConfig.folder!=='root'?useSharedWorkspace(driveConfig.folder):ensureWorkspaceFolder(driveConfig.folder));if(epoch!==sessionEpoch)return;
    verifyRecovery(storage.id);
    if(driveConfig.folder!==storage.id||driveConfig.folderName!==storage.name){driveConfig.folder=storage.id;driveConfig.folderName=storage.name;rememberSettings();appendActivity('directory.selected','directory',storage.id,'Infirmary-BHR storage folder ready');}
    if(dataWorkspace&&dataWorkspace!=='root'&&dataWorkspace!==storage.id&&(data.people.length||data.desktopNotes?.length))throw new Error('This device has records from another workspace. Reconnect the original folder and log out before choosing a different workspace.');
    dataWorkspace=storage.id;
    if(!hasStaffProfile()){const profile=await loadStaffProfile();if(epoch!==sessionEpoch)return;if(!profile){showStaffProfile();return false;}$('#current-user').textContent='Google account: '+(profile.email||profile.googleName)+' · BHR: '+profile.name;$('#staff-profile-panel').hidden=true;}
    const snapshot=structuredClone(data),merged=await syncDirectory(storage.id,snapshot);
    if(epoch!==sessionEpoch)return;
    // Preserve notes added during the request; the next cycle uploads them.
    const next=mergeDirectories(data,merged),changed=JSON.stringify(next)!==JSON.stringify(data);
    if(!save(next,true))throw new Error('Drive synced, but local storage failed. Export records before closing.');
    if(loggingOut&&JSON.stringify(next)!==JSON.stringify(merged))throw new Error('Records changed during final sync. Retry logout to send the latest changes.');
    if(connected&&hasDriveAccess()){
      verifyRecovery(getWorkspaceFolder());
      unlockWorkspace();
      if(changed){selected=selected||[...data.people].sort(compareDirectoryPeople)[0]?.id;renderKeepingDraft();}
      resumeEditors();
    }
    $('#connection').textContent='Last synced '+new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit'});$('#drive-status').textContent='Synced. '+syncDescription(autoSyncSeconds)+'.';
    void sharedPresence.refresh();refreshFiles();return true;
  }catch(error){if(epoch!==sessionEpoch)return;$('#drive-status').textContent=error.message;$('#connection').textContent='Sync failed · local notes retained';if(!automatic)toast(error.message);}
  finally{syncing=false;fillSettings();}
}
$('#sync').onclick=()=>runSync();
$('#manual-sync').onclick=()=>runSync();
function scheduleAutoSync(){clearInterval(autoSyncTimer);if(autoSyncSeconds)autoSyncTimer=setInterval(()=>{if(workspaceReady&&!document.hidden)runSync(true);},autoSyncSeconds*1000);}
function saveSyncInterval(seconds){validSyncInterval(seconds);localStorage.setItem(SYNC_PREFERENCE_KEY,String(seconds));autoSyncSeconds=seconds;scheduleAutoSync();fillSettings();}
scheduleAutoSync();
// Access expiry must still lock records when periodic sync is disabled.
setInterval(()=>{
 if(workspaceReady&&!hasDriveAccess())lockWorkspace();
 else if(!workspaceReady&&connected&&!connecting&&!hasDriveAccess()){
  connected=false;disconnect();$('#current-user').textContent='';$('#staff-profile-panel').hidden=true;fillSettings();
 }
},1000);
// Refresh derived ages after midnight without replacing an in-progress note.
setInterval(()=>{const p=data.people.find(p=>p.id===selected),field=$('.age');if(field&&p){field.textContent=personAgeLine(p);}},60000);
function linkResidentFolder(person,folder){
  Object.assign(person,changeFolderLink(person,{id:folder.id,name:folder.name},true));
  person.residentFolderId=folder.id;
}
let detachFolderTarget=null;
function openDetachFolder(personId,folderId){if(!workspaceReady)return;const person=data.people.find(p=>p.id===personId),folder=person?.driveFolders?.find(f=>f.id===folderId);if(!folder)return;detachFolderTarget={personId,folderId};$('#detach-folder-subject').textContent=personName(person)+' · '+(folder.name||'Drive folder');$('#detach-folder-error').textContent='';$('#detach-folder-dialog').showModal();}
$('#detach-folder-confirm').onclick=()=>{if(!workspaceReady||!detachFolderTarget)return;const {personId,folderId}=detachFolderTarget,next=structuredClone(data),person=next.people.find(p=>p.id===personId),folder=person?.driveFolders?.find(f=>f.id===folderId);if(folder&&folderId===person.residentFolderId){$('#detach-folder-error').textContent='The default patient folder must stay linked.';return;}if(!folder){$('#detach-folder-error').textContent='This folder is no longer attached to this chart.';return;}Object.assign(person,changeFolderLink(person,folder,false));if(save(next)){$('#detach-folder-dialog').close();renderKeepingDraft();runSync();}else $('#detach-folder-error').textContent='The detachment could not be saved. The folder link is unchanged.';};
$('#detach-folder-dialog').addEventListener('close',()=>{detachFolderTarget=null;$('#detach-folder-subject').textContent='';$('#detach-folder-error').textContent='';});
function openPersonFolder(id){folderTarget=id;$('#folder-form').reset();$('#folder-error').textContent='';$('#folder-dialog').showModal();}
function attachFolder(folder){
  const next=structuredClone(data),person=next.people.find(p=>p.id===folderTarget);if(!person)throw new Error('Select a person first.');
  if(person.driveFolders?.some(existing=>existing.id===folder.id))throw new Error('This folder is already attached.');
  Object.assign(person,changeFolderLink(person,folder,true));
  if(save(next)){render();$('#folder-dialog').close();return true;}return false;
}
$('#folder-form').onsubmit=event=>{event.preventDefault();try{const form=new FormData(event.target),id=parseFolder(form.get('url'));attachFolder({id,name:form.get('label').trim()||'Drive folder'});}catch(error){$('#folder-error').textContent=error.message;}};
$('#pick-person-folder').onclick=async()=>{
  if(!connected||!pickerReady){$('#folder-error').textContent='Connect Google Drive and configure its folder picker first, or paste a folder link below.';return;}
  try{await authorize(driveConfig.clientId);const folder=await chooseFolder($('#folder-dialog'));if(folder)attachFolder(folder);}catch(error){$('#folder-error').textContent=error.message;}
};
window.addEventListener('storage',event=>{
  if(event.key===SYNC_PREFERENCE_KEY){autoSyncSeconds=loadSyncInterval(localStorage);scheduleAutoSync();fillSettings();return;}
  if((event.key===KEY&&event.newValue===null)||event.key===LOGOUT_KEY||event.key===null){clearProtectedWorkspace(false);return;}
  if(event.key===KEY){toast('Records changed in another tab. Reload this tab before editing.');storageFailed=true;$('.workspace').inert=true;}
});
function connection(){if(!navigator.onLine)$('#connection').textContent='Offline · local notes available';else if($('#connection').textContent.startsWith('Offline'))$('#connection').textContent='Local workspace';}window.addEventListener('online',connection);window.addEventListener('offline',connection);connection();
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>toast('Offline caching unavailable. Use HTTPS or localhost.'));


function openUpload(id,target=null){
  if(uploading){$('#upload-dialog').showModal();return;}
  const person=data.people.find(p=>p.id===id);
  if(!person){toast('This person was removed.');return;}
  if(!connected||!hasDriveAccess()){toast('Connect Google Drive before uploading a file.');if(!$('#drive-dialog').open)$('#drive-dialog').showModal();readyGoogle();return;}
  uploadPersonId=id;$('#upload-form').reset();$('#upload-status').textContent='';$('#upload-person-name').textContent='For '+personName(person);
  const select=$('#upload-folder');select.replaceChildren();
  const defaultOption=element('option','Resident folder in Infirmary-BHR (default)');defaultOption.value='__resident_default__';select.append(defaultOption);
  for(const folder of person.driveFolders||[]){
    if(folder.id!==person.residentFolderId)select.add(new Option(folder.name||'Drive folder',folder.id));
  }
  if(target&&target.id!==person.residentFolderId){
    if(![...select.options].some(option=>option.value===target.id))select.add(new Option(target.name,target.id));
    select.value=target.id;
  }else select.value=defaultOption.value;
  $('#upload-dialog').showModal();
}
$('#upload-form').onsubmit=async event=>{
  event.preventDefault();if(uploading)return;
  const file=$('#upload-file').files[0],destination=$('#upload-folder').value;let folder=destination;if(!file||!folder)return;
  const uploadEpoch=sessionEpoch;uploading=true;fillSettings();$('#upload-submit').disabled=true;$('#upload-file').disabled=true;$('#upload-folder').disabled=true;$('#upload-status').textContent='Uploading directly to Google Drive… Keep this page open.';
  const actor=getCurrentUser();
  try{if(destination==='__resident_default__'){const p=data.people.find(p=>p.id===uploadPersonId);if(!p)throw new Error('This person was removed.');const target=await ensureResidentFolder(p);if(uploadEpoch!==sessionEpoch)return;folder=target.id;const next=structuredClone(data),resident=next.people.find(p=>p.id===uploadPersonId);if(!resident)throw new Error('This person was removed.');linkResidentFolder(resident,target);if(!save(next))throw new Error('The resident folder could not be linked.');renderKeepingDraft();}const uploaded=await uploadPersonFile(folder,file);if(uploadEpoch!==sessionEpoch)return;appendActivity('file.uploaded','file',uploaded.id||'unknown-file','File uploaded to Drive folder '+folder,uploadPersonId,actor);runSync();$('#upload-status').textContent='Uploaded to Google Drive: '+file.name;$('#upload-file').value='';toast('File uploaded to Google Drive.');}
  catch(error){if(uploadEpoch===sessionEpoch)$('#upload-status').textContent=error.message;}
  finally{uploading=false;fillSettings();$('#upload-submit').disabled=false;$('#upload-file').disabled=false;$('#upload-folder').disabled=false;}
};
window.addEventListener('beforeunload',event=>{if(uploading){event.preventDefault();event.returnValue='';}});

let trashTarget;
document.addEventListener('trash-request',event=>{
  if(event.detail.rundownFileId)return;
  const target=event.detail,sticky=target.desktopNoteId?data.desktopNotes?.find(note=>note.id===target.desktopNoteId):null,person=data.people.find(p=>p.id===target.personId),note=target.noteId?person?.notes.find(n=>n.id===target.noteId):null;
  if(target.desktopNoteId?!sticky:!person||(target.noteId&&!note)){toast('This entry is no longer in the directory.');return;}
  if(note&&!canEditNote(note,getCurrentUser())){toast('Only the Google account that entered this note can delete it.');return;}
  trashTarget={...target};$('#trash-error').textContent='';$('#trash-entry-label').textContent=sticky?'Shared desktop note · '+new Date(sticky.createdAt).toLocaleString():note?`Note for ${personName(person)} · ${formatTime(currentNoteTime(note))}`:`Person: ${personName(person)} (including ${person.notes.length} notes)`;
  $('#trash-dialog').showModal();$('#trash-dialog [data-close]').focus();
});
$('#trash-form').onsubmit=event=>{
  event.preventDefault();try{
    const next=deleteDirectoryEntry(data,trashTarget,getCurrentUser());
    if(save(next)){
      if(!trashTarget.noteId&&editPersonId===trashTarget.personId){$('#person-form').reset();clearPhotoPreview();$('#person-dialog').close();document.querySelector('#window-dock [data-window="person-dialog"]')?.remove();}
      if(noteEditTarget?.personId===trashTarget.personId&&(!trashTarget.noteId||noteEditTarget.noteId===trashTarget.noteId)){$('#note-edit-text').value='';$('#note-dialog').close();noteEditTarget=undefined;document.querySelector('#window-dock [data-window="note-dialog"]')?.remove();}
      clearPhotos();clearTrashSelection();render();$('#trash-dialog').close();toast('Entry permanently deleted from this directory. Drive sync will propagate the deletion.');}
  }catch(error){$('#trash-error').textContent=error.message;}
};
$('#trash-dialog').addEventListener('close',()=>{trashTarget=undefined;$('#trash-entry-label').textContent='';});

// Optional browser trial. Set false to remove both launch points.
const webEnabled=false;
let webModule;
if(webEnabled){
 const icon=element('button',undefined,'desktop-icon');
 icon.id='web-icon';icon.type='button';icon.title='Double-click to open The Web';
 const img=element('img');img.src='icons/the-web.svg';img.alt='';
 icon.append(img,element('span','The Web'));$('#desktop-trash').before(icon);
 const preferences=element('button','Web bookmarks…');
 preferences.id='web-preferences';preferences.setAttribute('role','menuitem');preferences.tabIndex=-1;
 $('#preferences-menu').append(preferences);
 async function launch(settings=false){
  if(!workspaceReady||!hasDriveAccess())return;
  const stamp=sessionEpoch;
  try{
   webModule=await import('./web.js?v=0.31.70');
   if(stamp!==sessionEpoch||!workspaceReady||!hasDriveAccess())return;
   if(settings)webModule.preferences();else webModule.openWeb();
  }catch{toast('The Web could not start. Reload BHR and try again.');}
 }
 preferences.onclick=()=>{closeAppMenu();launch(true);};
 icon.ondblclick=()=>launch();
 icon.onkeydown=event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();launch();}};
}
function lockWorkspace(){
  webModule?.clearWeb();
  preserveEditors();
  verifiedOwner=null;
  if(workspaceReady&&!hasDriveAccess()&&!sessionCleared){
    sessionEpoch++;syncAgain=false;disconnect();
  }
  clearArchive();
  quickDrafts.clear();noteEditTarget=null;clearAttachments();
  $('#quick-edit-links').replaceChildren();
  $('.quick-links')?.replaceChildren();
  if($('.note-form input'))$('.note-form input').value='';
  workspace.removeAttribute('data-chart');
  directoryOffset=directoryList.scrollTop=0;
  $('#search').value='';
  renderDirectory();
  roster.clear();
  $('#event-log-text').textContent='';document.querySelector('#window-dock [data-window="event-log-dialog"]')?.remove();
  clearOrganization();  refillAlertsSession(false);  clearDesktopSelection();bulkTargets=[];
  closeMainWindow();detachFolderTarget=null;  clearStickyState();stickyEditId=null;stickyBaseline=null;clearDemographics();vitalsSession(false);calendarSession(false);rundownSession(false);faxSession(false);expenseSession(false);unsortedSession(false);clearViewer();icdLookupSession(false);historySession(false);immunizationsSession(false);medicationsSession(false);documentsSession(false);
  if(!hasDriveAccess()){connected=false;clearPhotos();$('#current-user').textContent='';}
  workspaceReady=false;document.body.classList.add('drive-locked');$('.desktop').inert=true;closeDesktopMenu();closeAppMenu();
  for(const dialog of document.querySelectorAll('dialog'))if(dialog.id!=='drive-dialog'&&dialog.id!=='startup'&&dialog.open)dialog.close();
  $('#connection-required').hidden=false;$('#drive-dialog [data-close]').disabled=true;fillSettings();
  if(!$('#startup')&&!$('#drive-dialog').open&&!choosingFolder)$('#drive-dialog').showModal();
}
function unlockWorkspace(){const opening=!workspaceReady;workspaceReady=true;setOrganization(data.organization);document.body.classList.remove('drive-locked');$('.desktop').inert=storageFailed;$('#connection-required').hidden=true;$('#drive-dialog [data-close]').disabled=false;fillSettings();vitalsSession(true);documentsSession(true);medicationsSession(true);historySession(true);immunizationsSession(true);calendarSession(true);rundownSession(true);faxSession(true);expenseSession(true);unsortedSession(true);icdLookupSession(true);refillAlertsSession(true);if(opening)renderKeepingDraft();}
$('#drive-dialog').addEventListener('cancel',event=>{if(!workspaceReady)event.preventDefault();});
$('#drive-dialog').addEventListener('close',()=>{if(!workspaceReady&&!choosingFolder)queueMicrotask(()=>{if(!$('#drive-dialog').open&&!choosingFolder)$('#drive-dialog').showModal();});});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&workspaceReady){if(!hasDriveAccess()){lockWorkspace();readyGoogle();}else void sharedPresence.refresh();}});
let stickyOrigin={x:24,y:24},stickyEditId=null,stickyBaseline=null;
const stickyContent=note=>JSON.stringify([note.text,note.drawing||[]]);
function openSticky(id=null,origin={x:24,y:24}){if(!workspaceReady)return;if(document.querySelector('#window-dock [data-window="sticky-dialog"]')){showWindow($('#sticky-dialog'));$('#sticky-text').focus();return;}const note=id?data.desktopNotes?.find(n=>n.id===id):null;if(id&&!note){toast('This sticky note has been deleted.');return;}stickyEditId=id;stickyBaseline=note?stickyContent(note):null;stickyOrigin=origin;$('#sticky-form').reset();prepareStickyEditor(note);updateWindowTitle($('#sticky-dialog'));$('#sticky-error').textContent='';showWindow($('#sticky-dialog'));$('#sticky-text').focus();}
initDesktopNotes(origin=>openSticky(null,origin),(id,position)=>{
  if(!workspaceReady)return;const next=structuredClone(data),note=next.desktopNotes?.find(note=>note.id===id);if(!note)return;
  note.x=Math.min(position.x,Math.max(0,innerWidth-260));note.y=Math.min(position.y,Math.max(0,innerHeight-$('.menubar').getBoundingClientRect().bottom-120));note.updatedAt=new Date(Math.max(Date.now(),Date.parse(note.updatedAt)+1)).toISOString();if(save(next))renderDesktopNotes(data.desktopNotes);
},id=>openSticky(id));
$('#sticky-form').onsubmit=event=>{
 event.preventDefault();if(!workspaceReady)return;const text=$('#sticky-text').value.trim();let drawing;try{drawing=stickyDrawing();}catch(error){$('#sticky-error').textContent=error.message;return;}if(!text&&!drawing.length){$('#sticky-error').textContent='Enter a message or draw something.';return;}
 const user=getCurrentUser(),now=new Date().toISOString(),next=structuredClone(data);next.desktopNotes??=[];
 if(stickyEditId){const note=next.desktopNotes.find(n=>n.id===stickyEditId);if(!note){$('#sticky-error').textContent='This sticky note was deleted. Your draft has not been saved.';return;}if(stickyContent(note)!==stickyBaseline){$('#sticky-error').textContent='This sticky changed while you were editing. Copy your draft and reopen the note before saving.';return;}if(stickyContent(note)!==JSON.stringify([text,drawing])){note.text=text;note.drawing=drawing;note.editedAt=new Date(Math.max(Date.now(),Date.parse(note.updatedAt)+1)).toISOString();note.updatedAt=note.editedAt;note.editedBy=user?.name||'Connected staff';note.editedById=user?.id||'unattributed';}}
 else next.desktopNotes.push({id:crypto.randomUUID(),text,...(drawing.length?{drawing}:{}),createdAt:now,updatedAt:now,authorName:user?.name||'Connected staff',...(user?{authorId:user.id}:{}),x:stickyOrigin.x,y:stickyOrigin.y});
 if(save(next)){$('#sticky-dialog').close();stickyEditId=null;stickyBaseline=null;renderDesktopNotes(data.desktopNotes);runSync();}
};
initAttachments({
 person:id=>workspaceReady&&data.people.find(p=>p.id===id),
 people:()=>data.people,view:file=>viewDocument(file),
 link:(id,folder)=>{
  const next=structuredClone(data),person=next.people.find(p=>p.id===id);
  if(!person)throw Error('The person is no longer available.');
  if(person.residentFolderId===folder.id&&person.driveFolders?.some(f=>f.id===folder.id))return;
  linkResidentFolder(person,folder);
  if(!save(next))throw Error('Cannot link the patient folder.');
 }
});
initFileViewer({
 openNative(file){
  const meta=file.appProperties;
  if(!meta)return false;
  if(meta.bhrDesktop==='1'&&meta.kind==='note')return openClinicalFile(file);
  if(!file.parents?.includes(getWorkspaceFolder()))return false;
  if(meta.bhrCalendar==='1')return openCalendarFile(file);
  if(meta.bhrRundown==='1')return openRundownFile(file);
  if(meta.bhrExpense==='1')return openExpenseFile(file);
  if(meta.bhrFaxCover==='1')return openFaxFile(file);
  return false;
 },
 previews:new Map([
  ['bhr-rich-note',previewClinicalFile],
  ['bhr-appointment-calendar',previewCalendarFile],
  ['bhr-community-rundown',previewRundownFile],
  ['bhr-fax-cover',previewFaxFile]
 ]),
 busy:value=>externalBusy('folder-trash',value),
 linked:id=>data.people.some(person=>person.photo?.fileId===id||
  person.demographics?.codeStatusDocument?.fileId===id||
  person.demographics?.advanceCareDocuments?.some(doc=>doc.fileId===id)||
  person.demographics?.policies?.some(policy=>policy.documents?.some(doc=>doc.fileId===id)))
});
initUnsorted({
 people:()=>[...data.people].sort(compareDirectoryPeople),
 busy:value=>externalBusy('unsorted',value),
 link:(id,folder)=>{
  const next=structuredClone(data),person=next.people.find(item=>item.id===id);
  if(!person)throw new Error('This person was removed from the directory.');
  if(person.residentFolderId===folder.id&&person.driveFolders?.some(item=>item.id===folder.id))return;
  linkResidentFolder(person,folder);
  if(!save(next))throw new Error('Could not link the folder to the record.');
  renderKeepingDraft();
 }
});
initExpenses(value=>externalBusy('expenses',value));
initFax({organization:()=>data.organization,busy:value=>externalBusy('fax',value)});
initRundown({people:()=>data.people,activity:(...args)=>{appendActivity(...args);runSync();},busy:value=>externalBusy('rundown',value)});
initCalendar({people:()=>data.people.map(person=>({name:personName(person),prospective:person.prospective&&!person.deceased})),activity:(...args)=>{appendActivity(...args);runSync();},busy:value=>externalBusy('calendar',value)});
initBackground();decoratePrintButtons();
initDocuments({closeDesktopMenu,person:id=>data.people.find(person=>person.id===id),people:()=>[...data.people].sort(compareDirectoryPeople).map(person=>({id:person.id,name:personName(person)+(person.prospective&&!person.deceased?' (Prospective)':''),deceased:Boolean(person.deceased)})),activity:(...args)=>{appendActivity(...args);runSync();},busy:value=>externalBusy('documents',value),chartChanged:()=>renderKeepingDraft()});
initDemographics({person:id=>workspaceReady?data.people.find(person=>person.id===id):null,personName,activity:(...args)=>{appendActivity(...args);runSync();}});
initVitals({people:()=>data.people,personName,activity:(...args)=>{appendActivity(...args);runSync();},busy:value=>externalBusy('vitals',value),link:(id,link)=>{const next=structuredClone(data),p=next.people.find(p=>p.id===id);if(!p)throw new Error('This person was removed.');p.vitalsSheet=link;p.updatedAt=new Date(Math.max(Date.now(),Date.parse(p.updatedAt)+1)).toISOString();if(!save(next))throw new Error('The vital signs sheet exists, but its directory link could not be saved. Retry after resolving storage.');renderKeepingDraft();runSync();}});
initHistory({people:()=>data.people,personName,activity:(...args)=>{appendActivity(...args);runSync();},busy:value=>externalBusy('history',value),notice:toast,link:(id,link)=>{const next=structuredClone(data),person=next.people.find(person=>person.id===id);if(!person)throw new Error('This person was removed.');person.historySheet=link;person.updatedAt=new Date(Math.max(Date.now(),Date.parse(person.updatedAt)+1)).toISOString();if(!save(next))throw new Error('The history sheet exists, but its directory link could not be saved. Retry after resolving storage.');renderKeepingDraft();runSync();}});
initImmunizations({people:()=>data.people,personName,activity:(...args)=>{appendActivity(...args);runSync();},busy:value=>externalBusy('immunizations',value),notice:toast,link:(id,link)=>{const next=structuredClone(data),person=next.people.find(person=>person.id===id);if(!person)throw new Error('This person was removed.');person.immunizationSheet=link;person.updatedAt=new Date(Math.max(Date.now(),Date.parse(person.updatedAt)+1)).toISOString();if(!save(next))throw new Error('The immunization sheet exists, but its directory link could not be saved. Retry after resolving storage.');renderKeepingDraft();runSync();}});
initMedications({alertSettings:()=>alertSettings(data.refillAlertEvents),people:()=>data.people,personName,activity:(...args)=>{appendActivity(...args);runSync();},busy:value=>externalBusy('medications',value),notice:toast,link:(id,link)=>{const next=structuredClone(data),person=next.people.find(person=>person.id===id);if(!person)throw new Error('This person was removed.');person.medicationSheet=link;person.updatedAt=new Date(Math.max(Date.now(),Date.parse(person.updatedAt)+1)).toISOString();if(!save(next))throw new Error('The medication sheet exists, but its directory link could not be saved. Retry after resolving storage.');renderKeepingDraft();runSync();}});
initRefillAlerts({getSyncInterval:()=>autoSyncSeconds,setSyncInterval:saveSyncInterval,people:()=>data.people,directory:()=>data,personName,busy:value=>externalBusy('refill-alerts',value),sync:async()=>{if(!await runSync())throw new Error('Directory sync failed. Retry before changing shared alert state.');},commit:async entries=>{if(!workspaceReady||!hasDriveAccess())throw new Error('Reconnect first.');const next={...data,refillAlertEvents:mergeAlertEvents(data.refillAlertEvents,entries)};if(!save(next))throw new Error('Could not save alert state.');if(!await runSync())throw new Error('Saved locally; shared sync is pending. Retry directory sync.');}});
initOrganization({directory:()=>data,busy:value=>externalBusy('organization',value),sync:async()=>{if(!await runSync())throw new Error('Directory sync failed. Retry before changing organization info.');},commit:async organization=>{if(!workspaceReady)throw new Error('Reconnect first.');if(!save({...data,organization}))throw new Error('Organization info could not be saved.');if(!await runSync())throw new Error('Saved in this session; Drive sync is pending. Retry sync before signing out.');}});
$('#startup')?.addEventListener('close',()=>{
  if(!workspaceReady&&!choosingFolder&&!$('#drive-dialog').open)$('#drive-dialog').showModal();
},{once:true});
lockWorkspace();readyGoogle();

function appendActivity(action,type,id,summary,personId,user=getCurrentUser()){
  if(/^(refill|medication)\.(created|updated|deleted|discontinued|list_created|scheduled_course_completed)$/.test(action))setTimeout(()=>refreshRefillAlerts(),0);
  if(sessionCleared)return;
  const next={...data,eventLog:mergeEventLogs(data.eventLog,[createEvent(user,action,type,id,summary,personId)])};
  if(!save(next,true))toast('The action completed, but its event log could not be saved. Keep this page open and resolve storage.');
}
function refreshEventLog(force=false){
  if(!force&&!$('#event-log-dialog').open&&!document.querySelector('#window-dock [data-window="event-log-dialog"]'))return;
  const pre=$('#event-log-text');if(!pre)return;const scroll=pre.scrollTop;
  pre.textContent=(mergeEventLogs(data.eventLog).map(event=>`${new Date(event.createdAt).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'medium'})} | ${event.actorName} | ${event.summary} | ${event.entityType}: ${event.entityId}${event.personId?' | person: '+event.personId:''}`).join('\n\n'))||'No events recorded yet.';pre.scrollTop=scroll;
}
function openEventLog(){document.querySelector('#window-dock [data-window="event-log-dialog"]')?.remove();if(!workspaceReady||!hasDriveAccess()){lockWorkspace();return;}refreshEventLog(true);if(!$('#event-log-dialog').open)$('#event-log-dialog').showModal();}
$('#event-log-icon').onclick=openEventLog;
function openBHR(){if(!workspaceReady||!hasDriveAccess()){lockWorkspace();return;}openMainWindow();}
$('#bhr-icon').ondblclick=openBHR;$('#bhr-icon').onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();openBHR();}};

document.addEventListener('desktop-trash-request',event=>{
 if(!workspaceReady||bulkBusy||fileBusy||uploading||personSaveBusy)return;bulkTargets=event.detail.map(target=>({...target}));$('#bulk-trash-list').replaceChildren(...bulkTargets.map(target=>element('li',target.name)));$('#bulk-trash-error').textContent='';$('#bulk-trash-dialog').showModal();
});
$('#bulk-trash-confirm').onclick=async()=>{
 if(!workspaceReady||bulkBusy)return;bulkBusy=true;externalBusy('bulk-trash',true);$('#bulk-trash-dialog').querySelectorAll('button').forEach(button=>button.disabled=true);const epoch=sessionEpoch;
 try{
  const files=bulkTargets.filter(target=>target.fileId),result=files.length?await trashDesktopBatch(files):{deleted:[],failed:[]};if(epoch!==sessionEpoch)return;
  let next=structuredClone(data);const stickies=bulkTargets.filter(target=>target.desktopNoteId);
  for(const target of stickies)if(next.desktopNotes?.some(note=>note.id===target.desktopNoteId))next=deleteDirectoryEntry(next,{desktopNoteId:target.desktopNoteId},getCurrentUser());
  if(stickies.length&&!save(next))result.failed.push(...stickies.map(target=>({...target,error:'Could not save deletion. Please retry.'})));
  clearDesktopSelection();renderKeepingDraft();bulkTargets=result.failed;
  if(result.failed.length){$('#bulk-trash-list').replaceChildren(...result.failed.map(target=>element('li',target.name+' — '+target.error)));$('#bulk-trash-error').textContent='These items were not deleted. Other selected items were removed.';}
  else $('#bulk-trash-dialog').close();await runSync();
 }catch(error){if(epoch===sessionEpoch)$('#bulk-trash-error').textContent=error.message;}
 finally{bulkBusy=false;externalBusy('bulk-trash',false);$('#bulk-trash-dialog').querySelectorAll('button').forEach(button=>button.disabled=false);}
};
$('#bulk-trash-dialog').addEventListener('cancel',event=>{if(bulkBusy)event.preventDefault();});
$('#bulk-trash-dialog').addEventListener('close',()=>{bulkTargets=[];$('#bulk-trash-list').replaceChildren();$('#bulk-trash-error').textContent='';});
