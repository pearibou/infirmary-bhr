import {validateFax} from './fax-model.js?v=0.31.21';
import {validateRundown,rundownContent} from './rundown-model.js?v=0.31.1';
import {validateCalendar,calendarContent} from './calendar-model.js?v=0.31.9';
import {validateDocument,requireDocumentOwner} from './documents-model.js?v=0.31.58';
import {mergeEventLogs,eventLogText,parseEventLogText} from './events.js?v=0.31.1';
import {validateDirectory,mergeDirectories} from './model.js?v=0.31.58';
let token,expires=0,loading,authorizedClient,currentUser,workspaceFolder,workspaceName,legacyRootId,storageEpoch=0;
const activeRequests=new Set();
export function disconnect(){knownNoteFiles.clear();staffProfileReady=false;staffProfileFolder=undefined;storageEpoch++;workspaceFolder=undefined;workspaceName=undefined;legacyRootId=undefined;for(const controller of activeRequests)controller.abort(new DOMException('Google Drive connection closed.','AbortError'));activeRequests.clear();token=undefined;expires=0;authorizedClient=undefined;currentUser=undefined;}
function loadGoogle(){
  if(globalThis.google?.accounts?.oauth2)return Promise.resolve();
  if(loading)return loading;
  loading=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;const timer=setTimeout(()=>{script.remove();loading=undefined;reject(new Error('Google sign-in timed out. Check your connection and try again.'));},20000);script.onload=()=>{clearTimeout(timer);resolve();};script.onerror=()=>{clearTimeout(timer);loading=undefined;script.remove();reject(new Error('Cannot load Google sign-in. Check your connection.'));};document.head.append(script);});return loading;
}
export async function prepareGoogle(){await loadGoogle();}
export function authorize(clientId){
  if(token && authorizedClient===clientId && Date.now()<expires)return Promise.resolve();
  currentUser=undefined;staffProfileReady=false;staffProfileFolder=undefined;
  return new Promise((resolve,reject)=>{
    google.accounts.oauth2.initTokenClient({client_id:clientId,scope:'openid email profile https://www.googleapis.com/auth/drive',callback:r=>{if(r.error){reject(new Error(r.error_description||r.error));return;}token=r.access_token;authorizedClient=clientId;expires=Date.now()+(Number(r.expires_in)-60)*1000;resolve();},error_callback:r=>reject(new Error(r.type==='popup_closed'?'Sign-in window closed.':r.message||'Google sign-in failed.'))}).requestAccessToken({prompt:'select_account'});
  });
}
async function driveFetch(url,options={},timeout=30000){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);activeRequests.add(controller);
  try{return await fetch(url,{...options,cache:'no-store',signal:controller.signal});}
  catch(error){if(error.name==='AbortError'&&controller.signal.reason?.message==='Google Drive connection closed.')throw new Error('Google Drive connection closed.');if(error.name==='AbortError')throw new Error('Google Drive request timed out. Local records are retained; sync will retry.');throw error;}
  finally{clearTimeout(timer);activeRequests.delete(controller);}
}
async function api(path,options={}){
  const response=await driveFetch('https://www.googleapis.com/drive/v3/'+path,{...options,headers:{Authorization:`Bearer ${token}`,...options.headers}});
  if(!response.ok){if(response.status===401)disconnect();let message;try{message=(await response.json()).error?.message;}catch{}const error=new Error(message||`Google Drive request failed (${response.status}).`);error.status=response.status;throw error;}return response;
}
export async function syncDirectory(folder,local){
  if(!/^[\w-]+$/.test(folder))throw new Error('Enter the folder ID from its Google Drive URL.');
  const metadata=await(await api(`files/${encodeURIComponent(folder)}?fields=id,mimeType,capabilities(canAddChildren)&supportsAllDrives=true`)).json();
  if(metadata.mimeType!=='application/vnd.google-apps.folder'||!metadata.capabilities?.canAddChildren)throw new Error('Choose a writable Google Drive folder.');
  const query=new URLSearchParams({q:`'${folder}' in parents and name = 'people_directory.json' and trashed = false`,fields:'files(id,name),nextPageToken',pageSize:'100',supportsAllDrives:'true',includeItemsFromAllDrives:'true'});
  const listing=await(await api(`files?${query}`)).json();
  if(listing.files.length>1||listing.nextPageToken)throw new Error('Multiple people_directory.json files found. Resolve duplicates in Drive before syncing.');
  const file=listing.files[0];let merged=local,logFile,logText;
  const prepareLog=async()=>{if(!merged.eventLog?.length)return;const result=await readEventLog(folder);logFile=result.file;logText=result.text;const events=mergeEventLogs(merged.eventLog,result.events);merged={...merged,eventLog:events};};
  if(file){const response=await api(`files/${file.id}?alt=media&supportsAllDrives=true`);merged=mergeDirectories(local,validateDirectory(await response.json()));
    // A second read reduces the race window; Drive media updates are not transactional.
    const latest=await(await api(`files/${file.id}?alt=media&supportsAllDrives=true`)).json();merged=mergeDirectories(merged,validateDirectory(latest));
    await prepareLog();await migrateRootPhotos(merged,folder);
    const responseWrite=await driveFetch(`https://www.googleapis.com/upload/drive/v3/files/${file.id}?uploadType=media&supportsAllDrives=true`,{method:'PATCH',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(merged)});if(!responseWrite.ok)throw new Error(`Drive upload failed (${responseWrite.status}). Local notes remain saved.`);
  }else{
    await prepareLog();await migrateRootPhotos(merged,folder);
    const boundary='infirmary_'+crypto.randomUUID();const body=`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({name:'people_directory.json',parents:[folder],mimeType:'application/json'})}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(merged)}\r\n--${boundary}--`;
    const response=await driveFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':`multipart/related; boundary=${boundary}`},body});if(!response.ok)throw new Error(`Drive file creation failed (${response.status}). Local notes remain saved.`);
  }
  if(merged.eventLog?.length){try{const text=eventLogText(merged.eventLog);if(!logFile||text!==logText)await writeEventLog(folder,logFile,text);}catch{throw new Error('Directory saved, but Event Log text sync failed. Retry sync to publish its protected history.');}}
  return merged;
}

let pickerLoading;
export async function preparePicker(){
  if(globalThis.google?.picker)return;
  if(pickerLoading)return pickerLoading;
  pickerLoading=new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{pickerLoading=undefined;reject(new Error('Google folder picker timed out. Try again or paste a folder link.'));},20000);
    const load=()=>globalThis.gapi.load('picker',{callback:()=>{clearTimeout(timer);resolve();},onerror:()=>{clearTimeout(timer);pickerLoading=undefined;reject(new Error('Could not load Google folder picker.'));}});
    if(globalThis.gapi){load();return;}
    const script=document.createElement('script');script.src='https://apis.google.com/js/api.js';script.async=true;script.onload=load;script.onerror=()=>{clearTimeout(timer);pickerLoading=undefined;script.remove();reject(new Error('Cannot load Google folder picker. Check your connection.'));};document.head.append(script);
  });return pickerLoading;
}
export function pickFolder({pickerApiKey,projectNumber}){
  if(!token || Date.now()>=expires)throw new Error('Connect your Google account first.');
  if(!pickerApiKey || !projectNumber)throw new Error('The site administrator must configure Google Picker, or you can paste a folder link.');
  if(!globalThis.google?.picker)throw new Error('Folder picker is not ready. Try again.');
  return new Promise(resolve=>{
    const picker=google.picker;
    const view=new picker.DocsView(picker.ViewId.FOLDERS).setIncludeFolders(true).setSelectFolderEnabled(true).setMimeTypes('application/vnd.google-apps.folder');
    new picker.PickerBuilder().addView(view).setOAuthToken(token).setDeveloperKey(pickerApiKey).setAppId(projectNumber).setOrigin(location.origin).setTitle('Choose a Google Drive folder').setCallback(result=>{
      if(result.action===picker.Action.PICKED){const folder=result.docs[0];resolve({id:folder.id,name:folder.name||'Drive folder'});}
      else if(result.action===picker.Action.CANCEL)resolve(null);
    }).build().setVisible(true);
  });
}

export function hasDriveAccess(){return Boolean(token && Date.now()<expires);}

export async function uploadPersonFile(folder,file,expectedEpoch=storageEpoch){
  if(!hasDriveAccess())throw new Error('Reconnect Google Drive before uploading.');
  if(!/^[\w-]+$/.test(folder))throw new Error('Choose a valid attached folder.');
  const metadata=await(await api(`files/${encodeURIComponent(folder)}?fields=id,mimeType,capabilities(canAddChildren)&supportsAllDrives=true`)).json();
  if(metadata.mimeType!=='application/vnd.google-apps.folder'||!metadata.capabilities?.canAddChildren)throw new Error('The attached folder is not writable by this Google account.');
  if(expectedEpoch!==storageEpoch)throw Error('Connection changed. Reopen the file.');
  const mimeType=file.type||'application/octet-stream';
  const session=await driveFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json','X-Upload-Content-Type':mimeType,'X-Upload-Content-Length':String(file.size)},body:JSON.stringify({name:file.name,parents:[folder],mimeType})});
  if(!session.ok)throw new Error(`Could not start Drive upload (${session.status}).`);
  const location=session.headers.get('Location');
  if(!location)throw new Error('Google did not return an upload destination.');
  const target=new URL(location);
  if(target.protocol!=='https:'||target.hostname!=='www.googleapis.com'||!target.pathname.startsWith('/upload/drive/'))throw new Error('Unexpected Google upload destination. Upload stopped.');
  if(expectedEpoch!==storageEpoch)throw Error('Connection changed. Reopen the file.');
  // Stream the browser File directly; no local persistence, app server or GitHub route.
  const result=await driveFetch(target.href,{method:'PUT',headers:{Authorization:`Bearer ${token}`,'Content-Type':mimeType},body:file},300000);
  if(!result.ok)throw new Error(`Drive upload failed (${result.status}). Check the destination before retrying.`);
  return result.json();
}

export function getCurrentUser(){return hasDriveAccess()?currentUser:null;}
export async function loadCurrentUser(){
  if(!hasDriveAccess())throw new Error('Connect Google before identifying the note author.');
  if(currentUser)return currentUser;
  const activeToken=token;
  const response=await driveFetch('https://www.googleapis.com/oauth2/v3/userinfo',{headers:{Authorization:`Bearer ${activeToken}`}});
  if(!response.ok)throw new Error('Could not identify the Google account. Reconnect to enable authored notes.');
  const profile=await response.json();
  if(!profile.sub||typeof profile.sub!=='string'||(!profile.name&&!profile.email))throw new Error('Google did not return an account identity.');
  if(token!==activeToken)throw new Error('Google connection changed. Reconnect before editing notes.');
  currentUser={id:profile.sub,name:profile.name||profile.email,googleName:profile.name||profile.email,email:profile.email||'',issuer:'https://accounts.google.com'};return currentUser;
}
export async function readCodeStatusFile(fileId){
  const response=await api(`files/${safeDriveId(fileId)}?alt=media&supportsAllDrives=true`);
  return response.blob();
}
export async function readPersonPhoto(fileId){
  if(!hasDriveAccess())throw new Error('Connect Google to view this photo.');
  if(!/^[\w-]+$/.test(fileId))throw new Error('Invalid photo reference.');
  const response=await api(`files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`),blob=await response.blob();
  if(!['image/jpeg','image/png','image/webp','image/gif'].includes(blob.type)||blob.size>10*1024*1024)throw new Error('Photo format or size is unsupported.');return blob;
}

async function readEventLog(folder){
  const query=new URLSearchParams({q:`'${folder}' in parents and name = 'BHR_event_log.txt' and trashed = false`,fields:'files(id,name),nextPageToken',pageSize:'100',supportsAllDrives:'true',includeItemsFromAllDrives:'true'});
  const listing=await(await api(`files?${query}`)).json();
  if(listing.files.length>1||listing.nextPageToken)throw new Error('Multiple BHR_event_log.txt files found. Resolve duplicates before syncing.');
  const file=listing.files[0];let events=[],text;
  if(file){const first=await(await api(`files/${file.id}?alt=media&supportsAllDrives=true`)).text();text=await(await api(`files/${file.id}?alt=media&supportsAllDrives=true`)).text();events=mergeEventLogs(parseEventLogText(first),parseEventLogText(text));}
  return {file,events,text};
}
async function writeEventLog(folder,file,text){
  let url,options;
  if(file){url=`https://www.googleapis.com/upload/drive/v3/files/${file.id}?uploadType=media&supportsAllDrives=true`;options={method:'PATCH',headers:{Authorization:`Bearer ${token}`,'Content-Type':'text/plain; charset=UTF-8'},body:text};}
  else{const boundary='eventlog_'+crypto.randomUUID();url='https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true';options={method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':`multipart/related; boundary=${boundary}`},body:`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({name:'BHR_event_log.txt',parents:[folder],mimeType:'text/plain'})}\r\n--${boundary}\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n${text}\r\n--${boundary}--`};}
  const response=await driveFetch(url,options);if(!response.ok)throw new Error('Event log upload failed.');
}

// One container for BHR data. Existing files move by ID; unrelated files are
// untouched. Preparation is retryable if a move fails partway through.
export function getWorkspaceFolder(){return workspaceFolder;}
function desktopParent(parent){if(parent!=='root')return parent;if(!workspaceFolder)throw new Error('Sync the Infirmary-BHR storage folder first.');return workspaceFolder;}
async function storageListing(q){
  const files=[];let pageToken;
  do{const result=await(await api('files?'+new URLSearchParams({q,fields:'files(id,name,mimeType,parents,appProperties),nextPageToken',pageSize:'100',...(pageToken?{pageToken}:{})}))).json();files.push(...result.files);pageToken=result.nextPageToken;}while(pageToken);
  return files;
}
export async function ensureWorkspaceFolder(base='root'){
  if(!hasDriveAccess())throw new Error('Connect Google Drive before preparing BHR storage.');safeDriveId(base);
  if(workspaceFolder&&(base===workspaceFolder))return {id:workspaceFolder,name:workspaceName};
  const epoch=storageEpoch,check=()=>{if(epoch!==storageEpoch||!hasDriveAccess())throw new Error('Google Drive connection changed. Reconnect to prepare storage.');};
  const source=await(await api(`files/${safeDriveId(base)}?fields=id,name,mimeType,parents,appProperties,capabilities(canAddChildren)`)).json();check();
  if(source.mimeType!=='application/vnd.google-apps.folder'||!source.capabilities?.canAddChildren)throw new Error('Choose a writable storage location.');
  let target=source;
  if(source.appProperties?.bhrWorkspace!=='1'&&source.name!=='Infirmary-BHR'){
    const matches=await storageListing(`'${base}' in parents and name = 'Infirmary-BHR' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`);check();
    if(matches.length>1)throw new Error('Multiple Infirmary-BHR folders found. Choose the intended folder with the folder picker.');
    if(matches.length)target=matches[0];
    else target=await(await api('files?fields=id,name,appProperties',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Infirmary-BHR',mimeType:'application/vnd.google-apps.folder',parents:[base],appProperties:{bhrWorkspace:'1'}})})).json();
  }
  check();if(!target.id)throw new Error('Google did not return the Infirmary-BHR folder ID.');
  if(target.id!==source.id){
    const matches=await storageListing(`'${base}' in parents and name = 'Infirmary-BHR' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`);check();
    if(matches.length>1||matches.length===1&&matches[0].id!==target.id)throw new Error('Multiple Infirmary-BHR folders were created. Choose the intended folder before retrying.');
    target=await(await api(`files/${safeDriveId(target.id)}?fields=id,name,appProperties,mimeType,capabilities(canAddChildren)`)).json();check();
    if(target.mimeType!=='application/vnd.google-apps.folder'||!target.capabilities?.canAddChildren)throw new Error('The Infirmary-BHR folder is not writable.');
  }
  if(target.appProperties?.bhrWorkspace!=='1'){
    await api(`files/${safeDriveId(target.id)}?fields=id`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({appProperties:{...target.appProperties,bhrWorkspace:'1'}})});check();
  }
  const pending=[],directorySource=target.id===source.id?'root':base;
  if(directorySource!==target.id){
    for(const name of ['people_directory.json','BHR_event_log.txt']){
      const query=parent=>`'${parent}' in parents and name = '${name}' and trashed = false`;
      const [old,existing]=await Promise.all([storageListing(query(directorySource)),storageListing(query(target.id))]);check();
      if(old.length>1||existing.length>1||old.length&&existing.length&&old[0].id!==existing[0].id)throw new Error(`Both storage locations contain ${name}, or duplicate copies exist. Resolve the copies in Drive before retrying; nothing will be overwritten.`);
      if(old.length){const response=await api(`files/${safeDriveId(old[0].id)}?alt=media`);if(name==='people_directory.json')validateDirectory(await response.json());else parseEventLogText(await response.text());pending.push(old[0]);}
    }
  }
  // Old desktop items always lived in My Drive. Only BHR-tagged items move;
  // native folders carry their existing children with their IDs intact.
  if(target.id!=='root'){
    const root=base==='root'?source:await(await api('files/root?fields=id')).json();legacyRootId=root.id;
    pending.push(...await storageListing("'root' in parents and appProperties has { key='bhrDesktop' and value='1' } and trashed = false"));check();
  }
  for(const file of pending){
    check();if(file.id===target.id)continue;
    await api(`files/${safeDriveId(file.id)}?`+new URLSearchParams({addParents:target.id,removeParents:(file.parents||[base]).join(','),fields:'id'}),{method:'PATCH',headers:{'Content-Type':'application/json'},body:'{}'});
  }
  check();workspaceFolder=target.id;workspaceName=target.name||'Infirmary-BHR';return {id:workspaceFolder,name:workspaceName};
}
async function migrateRootPhotos(directory,folder){
  if(folder!==workspaceFolder)return directory;
  for(const person of directory.people){
    const photo=person.photo;if(!photo||photo.folderId!=='root'||photo.folderId===folder||person.driveFolders?.some(item=>item.id===photo.folderId))continue;
    let file;try{file=await(await api(`files/${safeDriveId(photo.fileId)}?fields=id,mimeType,parents`)).json();}catch(error){if([403,404].includes(error.status))continue;throw error;}
    if(!file.mimeType?.startsWith('image/'))continue; // Keep the existing initials fallback for unavailable/invalid photos.
    if(!file.parents?.includes(folder)){
      if(!legacyRootId){legacyRootId=(await(await api('files/root?fields=id')).json()).id;}
      if(!file.parents?.some(parent=>parent==='root'||parent===legacyRootId))continue;
      await api(`files/${safeDriveId(file.id)}?`+new URLSearchParams({addParents:folder,removeParents:file.parents.join(','),fields:'id'}),{method:'PATCH',headers:{'Content-Type':'application/json'},body:'{}'});
    }
    person.photo={...photo,folderId:folder};person.updatedAt=new Date(Math.max(Date.now(),Date.parse(person.updatedAt)+1)).toISOString();
  }
  return directory;
}

// Managed desktop documents and native folders live directly in Drive, not in
// directory JSON or browser storage. appProperties keeps unrelated files hidden.
const documentFields='id,name,mimeType,parents,appProperties,createdTime,modifiedTime,trashed';
const safeDriveId=id=>{if(typeof id!=='string'||!/^[\w-]+$/.test(id))throw new Error('Invalid Drive file ID.');return encodeURIComponent(id);};
function requireFilesAccess(){if(!hasDriveAccess()||!getCurrentUser())throw new Error('Connect an identified Google account before using desktop notes.');}
export async function listDesktopFiles(parent='root',personId=null,allChildren=false){
  requireFilesAccess();parent=desktopParent(parent);safeDriveId(parent);
  if(personId)safeDriveId(personId);
  const match=personId?`appProperties has { key='personId' and value='${personId}' }`:`'${parent}' in parents`;
  const q=`trashed = false and ${match}${allChildren?'':" and appProperties has { key='bhrDesktop' and value='1' }"}`;
  const files=[];let pageToken;
  do{const params=new URLSearchParams({q,fields:`files(${documentFields}),nextPageToken`,pageSize:'100',...(pageToken?{pageToken}:{})});const result=await(await api('files?'+params)).json();files.push(...result.files.filter(file=>allChildren||file.appProperties?.bhrDesktop==='1'&&['note','folder'].includes(file.appProperties?.kind)));pageToken=result.nextPageToken;}while(pageToken);
  return files;
}
export async function desktopFileMetadata(id){
  requireFilesAccess();const response=await api(`files/${safeDriveId(id)}?fields=${documentFields}`),file=await response.json();
  if(file.trashed||file.appProperties?.bhrDesktop!=='1'||!['folder','note'].includes(file.appProperties?.kind))throw new Error('This is not an available BHR desktop file.');
  return {...file,etag:response.headers.get('etag')};
}
// Drive search may lag behind a just-saved note. Keep only IDs for the
// current session, and re-read the authoritative file before blocking deletion.
const knownNoteFiles=new Map();
function rememberNoteLinks(file,content){
 if(content.attachments?.length)knownNoteFiles.set(file.id,new Set(content.attachments.map(f=>f.id)));
 else knownNoteFiles.delete(file.id);
}
export async function readDesktopDocument(id){
  const file=await desktopFileMetadata(id);
  const content=await(await api(`files/${safeDriveId(id)}?alt=media`)).json();
  if(Array.isArray(content?.attachments))rememberNoteLinks(file,content);
  return {file,content};
}
async function checkDesktopChange(id,baseline,requireOwner=true){
  const file=await desktopFileMetadata(id);
  if(requireOwner)requireDocumentOwner(file,getCurrentUser());
  if(baseline&&file.modifiedTime!==baseline.modifiedTime)throw new Error('This item changed in Drive. Close and reopen it before trying again.');
  return file;
}
export async function saveDesktopDocument(parent,name,content,baseline=null,personId=null){
  requireFilesAccess();parent=desktopParent(parent);safeDriveId(parent);validateDocument(content);
  if(content.authorId!==getCurrentUser().id)throw new Error('The clinical note author cannot be changed.');
  let previous;
  if(baseline){previous=await checkDesktopChange(baseline.id,baseline);const original=validateDocument((await readDesktopDocument(baseline.id)).content);if(original.authorId!==content.authorId||original.createdAt!==content.createdAt)throw new Error('The clinical note author and creation time cannot be changed.');}
  // Keep the short ID list private to the Drive app. A longer list is
  // checked in the JSON itself to stay within Drive's property length limit.
  const ids=content.attachments?.map(f=>f.id).join(',');
  const linkMetadata=ids?{bhrNoteLinks:workspaceFolder,bhrLinkIds:ids.length<=100?ids:'*'}:
    previous?.appProperties?.bhrNoteLinks?{bhrNoteLinks:null,bhrLinkIds:null}:{};
  const metadata={name:name.trim()||'Untitled note',mimeType:'application/json',appProperties:{bhrDesktop:'1',kind:'note',...linkMetadata,authorId:content.authorId,createdAt:content.createdAt,noteAt:content.noteAt,...((previous?.appProperties?.personId||(!baseline&&personId))?{personId:previous?.appProperties?.personId||personId}:{})},...(!baseline?{parents:[parent]}:{})};
  const boundary='bhrnote_'+crypto.randomUUID(),body=`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(content)}\r\n--${boundary}--`;
  const response=await driveFetch(`https://www.googleapis.com/upload/drive/v3/files${baseline?'/'+safeDriveId(baseline.id):''}?uploadType=multipart&fields=${documentFields}`,{method:baseline?'PATCH':'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':`multipart/related; boundary=${boundary}`,...(previous?.etag?{'If-Match':previous.etag}:{})},body});
  if(!response.ok)throw new Error(response.status===412?'This note changed in Drive. Reopen it before editing.':'Note save failed. Your draft has been kept.');
  const saved=await response.json();
  rememberNoteLinks(saved,content);
  return saved;
}
export async function createDesktopFolder(parent,name='New Folder'){
  requireFilesAccess();parent=desktopParent(parent);safeDriveId(parent);
  return (await api(`files?fields=${documentFields}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,mimeType:'application/vnd.google-apps.folder',parents:[parent],appProperties:{bhrDesktop:'1',kind:'folder'}})})).json();
}
export async function changeDesktopFile(baseline,change){
  requireFilesAccess();const folder=baseline.appProperties?.kind==='folder',file=await checkDesktopChange(baseline.id,baseline,!folder);
  let query='',body={};
  if(change.name!==undefined){if(!change.name.trim())throw new Error('Enter a name.');body.name=change.name.trim();}
  if(change.personId!==undefined){if(folder)throw new Error('Only notes can be attached to a chart.');safeDriveId(change.personId);body.appProperties={...file.appProperties,personId:change.personId};}
  if(change.parent!==undefined){
    change={...change,parent:desktopParent(change.parent)};safeDriveId(change.parent);
    if(change.parent!=='root'&&change.parent!==workspaceFolder){
      let ancestor=change.parent;const seen=new Set();
      while(ancestor!=='root'&&ancestor!==workspaceFolder){
        if(ancestor===file.id||seen.has(ancestor))throw new Error('A folder cannot be moved inside itself or its descendants.');seen.add(ancestor);
        const target=await desktopFileMetadata(ancestor);if(target.appProperties?.kind!=='folder')throw new Error('Choose a folder.');ancestor=target.parents?.[0]||'root';
        // My Drive's actual root ID is not a managed folder.
        if(!seen.has(ancestor)&&ancestor!=='root'){const root=await(await api('files/root?fields=id')).json();if(ancestor===root.id)ancestor='root';}
      }
    }
    query='&'+new URLSearchParams({addParents:change.parent,removeParents:(file.parents||[]).join(',')});
  }
  if(change.trash){if(folder&&(await listDesktopFiles(file.id,null,true)).length)throw new Error('Only empty folders can be deleted. Move or delete their contents first.');body.trashed=true;}
  const changed=await (await api(`files/${safeDriveId(file.id)}?fields=${documentFields}${query}`,{method:'PATCH',headers:{'Content-Type':'application/json',...(file.etag?{'If-Match':file.etag}:{})},body:JSON.stringify(body)})).json();
  if(change.trash)knownNoteFiles.delete(file.id);
  return changed;
}

// Sheets uses the existing full Drive OAuth scope. Tokens stay in this module.
export function getDriveSessionEpoch(){return storageEpoch;}
export async function findMedicationWorkbook(knownId){
  requireFilesAccess();if(!workspaceFolder)throw new Error('Sync the Infirmary-BHR folder first.');
  if(knownId){const file=await(await api(`files/${safeDriveId(knownId)}?fields=id,name,mimeType,parents,trashed`)).json();if(file.trashed||file.mimeType!=='application/vnd.google-apps.spreadsheet'||!file.parents?.includes(workspaceFolder))throw new Error('The linked medication spreadsheet is unavailable in Infirmary-BHR. Restore it there, then retry.');return file;}
  const files=(await storageListing(`'${workspaceFolder}' in parents and name = 'Medication Lists (BHR)' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`)).filter(file=>file.name==='Medication Lists (BHR)'&&file.mimeType==='application/vnd.google-apps.spreadsheet');
  if(files.length!==1)throw new Error(files.length?'Multiple Medication Lists (BHR) spreadsheets found. Keep one master spreadsheet in Infirmary-BHR.':'Place the Google spreadsheet Medication Lists (BHR) inside Infirmary-BHR, then retry.');return files[0];
}
export async function medicationSheetsRequest(path,options={}){
  requireFilesAccess();const epoch=storageEpoch;
  const response=await driveFetch('https://sheets.googleapis.com/v4/spreadsheets/'+path,{...options,headers:{Authorization:`Bearer ${token}`,...(options.body?{'Content-Type':'application/json'}:{}),...options.headers}});
  if(epoch!==storageEpoch)throw new Error('Google Drive connection changed. Reconnect before opening spreadsheet data.');
  if(!response.ok){if(response.status===401)disconnect();let message;try{message=(await response.json()).error?.message;}catch{}const error=new Error(message||`Spreadsheet request failed (${response.status}).`);error.status=response.status;if(/has not been used|is disabled|accessNotConfigured|SERVICE_DISABLED/i.test(error.message))error.message='Enable Google Sheets API in the Google Cloud project for this app, then Retry. '+error.message;throw error;}
  return response.json();
}

// Medical History has its own private master workbook; never confuse it with medications.
export async function findHistoryWorkbook(knownId,create=false){
 requireFilesAccess();if(!workspaceFolder)throw new Error('Sync Infirmary-BHR first.');
 const epoch=storageEpoch,name='Medical History (BHR)';
 if(knownId){const file=await(await api(`files/${safeDriveId(knownId)}?fields=id,name,mimeType,parents,trashed`)).json();if(file.trashed||file.mimeType!=='application/vnd.google-apps.spreadsheet'||!file.parents?.includes(workspaceFolder))throw new Error('The linked Medical History workbook is missing from Infirmary-BHR. Restore it before retrying.');return file;}
 const matches=(await storageListing(`'${workspaceFolder}' in parents and name = '${name}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`)).filter(file=>file.name===name&&file.mimeType==='application/vnd.google-apps.spreadsheet');
 if(matches.length>1)throw new Error('Multiple Medical History (BHR) spreadsheets found. Keep one master workbook.');if(matches.length)return matches[0];
 if(!create){const error=new Error('No Medical History (BHR) workbook exists yet.');error.code='HISTORY_WORKBOOK_MISSING';throw error;}
 const file=await(await api('files?fields=id,name,mimeType,parents',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,mimeType:'application/vnd.google-apps.spreadsheet',parents:[workspaceFolder],appProperties:{bhrHistory:'1'}})})).json();if(epoch!==storageEpoch)throw new Error('Connection changed.');return file;
}

export async function findImmunizationWorkbook(knownId,create=false){
 requireFilesAccess();if(!workspaceFolder)throw new Error('Sync Infirmary-BHR first.');
 const epoch=storageEpoch,name='Immunizations (BHR)';
 if(knownId){const file=await(await api(`files/${safeDriveId(knownId)}?fields=id,name,mimeType,parents,trashed`)).json();if(file.trashed||file.mimeType!=='application/vnd.google-apps.spreadsheet'||!file.parents?.includes(workspaceFolder))throw new Error('The linked Immunizations workbook is missing from Infirmary-BHR. Restore it before retrying.');return file;}
 const matches=(await storageListing(`'${workspaceFolder}' in parents and name = '${name}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`)).filter(file=>file.name===name&&file.mimeType==='application/vnd.google-apps.spreadsheet');
 if(matches.length>1)throw new Error('Multiple Immunizations (BHR) spreadsheets found. Keep one master workbook.');if(matches.length)return matches[0];
 if(!create){const error=new Error('No Immunizations (BHR) workbook exists yet.');error.code='IMMUNIZATION_WORKBOOK_MISSING';throw error;}
 const file=await(await api('files?fields=id,name,mimeType,parents',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,mimeType:'application/vnd.google-apps.spreadsheet',parents:[workspaceFolder],appProperties:{bhrImmunization:'1'}})})).json();if(epoch!==storageEpoch)throw new Error('Connection changed.');return file;
}

export async function findVitalsWorkbook(knownId,create=false){
 requireFilesAccess();if(!workspaceFolder)throw new Error('Sync Infirmary-BHR first.');
 const epoch=storageEpoch,name='Vital Signs (BHR)';
 if(knownId){const file=await(await api(`files/${safeDriveId(knownId)}?fields=id,name,mimeType,parents,trashed`)).json();if(file.trashed||file.mimeType!=='application/vnd.google-apps.spreadsheet'||!file.parents?.includes(workspaceFolder))throw new Error('The linked Vital Signs workbook is missing from Infirmary-BHR. Restore it before retrying.');return file;}
 const matches=(await storageListing(`'${workspaceFolder}' in parents and name = '${name}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`)).filter(file=>file.name===name&&file.mimeType==='application/vnd.google-apps.spreadsheet');
 if(epoch!==storageEpoch)throw new Error('Connection changed.');
 if(matches.length>1)throw new Error('Multiple Vital Signs (BHR) spreadsheets found. Keep one master workbook.');if(matches.length)return matches[0];
 if(!create){const error=new Error('No Vital Signs (BHR) workbook exists yet.');error.code='VITALS_WORKBOOK_MISSING';throw error;}
 const file=await(await api('files?fields=id,name,mimeType,parents',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,mimeType:'application/vnd.google-apps.spreadsheet',parents:[workspaceFolder],appProperties:{bhrVitals:'1'}})})).json();if(epoch!==storageEpoch)throw new Error('Connection changed.');return file;
}

const calendarFields='id,name,mimeType,parents,appProperties,createdTime,modifiedTime,trashed';
function requireCalendarAccess(){if(!hasDriveAccess()||!getCurrentUser())throw new Error('Reconnect Google Drive to identify the calendar editor.');if(!workspaceFolder)throw new Error('Sync Infirmary-BHR first.');}
export async function listAppointmentCalendars(calendarId=null){
 requireCalendarAccess();if(calendarId)safeDriveId(calendarId);
 const files=[];let pageToken;const q=`'${workspaceFolder}' in parents and trashed = false and appProperties has { key='bhrCalendar' and value='1' }`+(calendarId?` and appProperties has { key='calendarId' and value='${calendarId}' }`:'');
 do{const params=new URLSearchParams({q,fields:`files(${calendarFields}),nextPageToken`,pageSize:'100',...(pageToken?{pageToken}:{})});const result=await(await api('files?'+params)).json();files.push(...result.files.filter(file=>file.appProperties?.bhrCalendar==='1'&&(!calendarId||file.appProperties.calendarId===calendarId)));pageToken=result.nextPageToken;}while(pageToken);return files;
}
async function appointmentCalendarMetadata(fileId){requireCalendarAccess();const response=await api(`files/${safeDriveId(fileId)}?fields=${calendarFields}`),file=await response.json();if(file.trashed||file.appProperties?.bhrCalendar!=='1'||!file.parents?.includes(workspaceFolder))throw new Error('This appointment calendar is unavailable in Infirmary-BHR.');return {...file,etag:response.headers.get('etag')};}
export async function trashAppointmentCalendar(baseline){
 const epoch=storageEpoch;
 const file=await appointmentCalendarMetadata(baseline.id);
 if(epoch!==storageEpoch)throw new Error('Connection changed.');
 if(file.modifiedTime!==baseline.modifiedTime||file.appProperties.calendarId!==baseline.appProperties?.calendarId){
  throw new Error('This calendar changed in Drive. Refresh the archive before deleting.');
 }
 await api(`files/${safeDriveId(file.id)}`,{
  method:'PATCH',
  headers:{'Content-Type':'application/json',...(file.etag?{'If-Match':file.etag}:{})},
  body:JSON.stringify({trashed:true})
 });
 if(epoch!==storageEpoch)throw new Error('Connection changed.');
}
export async function readAppointmentCalendar(fileId){const epoch=storageEpoch,file=await appointmentCalendarMetadata(fileId);if(epoch!==storageEpoch)throw new Error('Connection changed.');const calendar=validateCalendar(await(await api(`files/${safeDriveId(fileId)}?alt=media`)).json());if(epoch!==storageEpoch)throw new Error('Connection changed.');if(file.appProperties.calendarId!==calendar.id)throw new Error('Calendar identity does not match its Drive file.');return {file,calendar};}
export async function saveAppointmentCalendar(calendar,baseline=null){
 requireCalendarAccess();validateCalendar(calendar);if(calendar.updatedById!==getCurrentUser().id)throw new Error('Reconnect before saving this calendar.');const epoch=storageEpoch;
 let file;if(baseline){const loaded=await readAppointmentCalendar(baseline.id);file=loaded.file;if(file.modifiedTime!==baseline.modifiedTime||file.appProperties.calendarId!==calendar.id||loaded.calendar.createdAt!==calendar.createdAt||loaded.calendar.createdById!==calendar.createdById)throw new Error('This calendar changed in Drive. Reopen it to review the latest version. Your draft has been kept.');}
 else{const matches=await listAppointmentCalendars(calendar.id);if(matches.length>1)throw new Error('Duplicate calendar IDs found in Drive. No file was overwritten.');if(matches.length){const previous=await readAppointmentCalendar(matches[0].id);if(JSON.stringify(calendarContent(previous.calendar))===JSON.stringify(calendarContent(calendar)))return previous.file;throw new Error('This calendar was already saved with different details. Reopen it before changing it. Your draft has been kept.');}}
 if(epoch!==storageEpoch||!hasDriveAccess())throw new Error('Connection changed.');
 const metadata={name:`Calendar ${calendar.weekStart} — ${calendar.title}.json`,mimeType:'application/json',appProperties:{bhrCalendar:'1',calendarId:calendar.id,weekStart:calendar.weekStart},...(!baseline?{parents:[workspaceFolder]}:{})},boundary='bhrcalendar_'+crypto.randomUUID(),body=`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(calendar)}\r\n--${boundary}--`;
 const response=await driveFetch(`https://www.googleapis.com/upload/drive/v3/files${baseline?'/'+safeDriveId(baseline.id):''}?uploadType=multipart&fields=${calendarFields}`,{method:baseline?'PATCH':'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':`multipart/related; boundary=${boundary}`,...(file?.etag?{'If-Match':file.etag}:{})},body});if(epoch!==storageEpoch)throw new Error('Connection changed.');if(response.status===401){disconnect();throw new Error('Reconnect to verify this save.');}
 if(!response.ok)throw new Error(response.status===412?'This calendar changed in Drive. Reopen it before editing.':'Calendar save failed. Your draft has been kept.');return response.json();
}

const rundownFields='id,name,mimeType,parents,appProperties,createdTime,modifiedTime,trashed';
function requireRundownAccess(){if(!hasDriveAccess()||!getCurrentUser())throw new Error('Reconnect Google Drive to identify the rundown editor.');if(!workspaceFolder)throw new Error('Sync Infirmary-BHR first.');}
export async function listCommunityRundowns(rundownId=null){
 requireRundownAccess();if(rundownId)safeDriveId(rundownId);
 const files=[];let pageToken;const q=`'${workspaceFolder}' in parents and trashed = false and appProperties has { key='bhrRundown' and value='1' }`+(rundownId?` and appProperties has { key='rundownId' and value='${rundownId}' }`:'');
 do{const params=new URLSearchParams({q,fields:`files(${rundownFields}),nextPageToken`,pageSize:'100',...(pageToken?{pageToken}:{})});const result=await(await api('files?'+params)).json();files.push(...result.files.filter(file=>file.appProperties?.bhrRundown==='1'&&(!rundownId||file.appProperties.rundownId===rundownId)));pageToken=result.nextPageToken;}while(pageToken);return files;
}
async function communityRundownMetadata(fileId){requireRundownAccess();const response=await api(`files/${safeDriveId(fileId)}?fields=${rundownFields}`),file=await response.json();if(file.trashed||file.appProperties?.bhrRundown!=='1'||!file.parents?.includes(workspaceFolder))throw new Error('This community rundown is unavailable in Infirmary-BHR.');return {...file,etag:response.headers.get('etag')};}
export async function readCommunityRundown(fileId){const epoch=storageEpoch,file=await communityRundownMetadata(fileId);if(epoch!==storageEpoch)throw new Error('Connection changed.');const rundown=validateRundown(await(await api(`files/${safeDriveId(fileId)}?alt=media`)).json());if(epoch!==storageEpoch)throw new Error('Connection changed.');if(file.appProperties.rundownId!==rundown.id)throw new Error('Rundown identity does not match its Drive file.');return {file,rundown};}
export async function saveCommunityRundown(rundown,baseline=null){
 requireRundownAccess();validateRundown(rundown);if(rundown.updatedById!==getCurrentUser().id)throw new Error('Reconnect before saving this rundown.');const epoch=storageEpoch;
 let file;if(baseline){const loaded=await readCommunityRundown(baseline.id);file=loaded.file;if(file.modifiedTime!==baseline.modifiedTime||file.appProperties.rundownId!==rundown.id||loaded.rundown.createdAt!==rundown.createdAt||loaded.rundown.createdById!==rundown.createdById)throw new Error('This rundown changed in Drive. Reopen it to review the latest version. Your draft has been kept.');}
 else{const matches=await listCommunityRundowns(rundown.id);if(matches.length>1)throw new Error('Duplicate rundown IDs found in Drive. No file was overwritten.');if(matches.length){const previous=await readCommunityRundown(matches[0].id);if(JSON.stringify(rundownContent(previous.rundown))===JSON.stringify(rundownContent(rundown)))return previous.file;throw new Error('This rundown was already saved with different details. Reopen it before changing it. Your draft has been kept.');}}
 if(epoch!==storageEpoch||!hasDriveAccess())throw new Error('Connection changed.');
 const metadata={name:`Rundown ${rundown.date} — ${rundown.title}.json`,mimeType:'application/json',appProperties:{bhrRundown:'1',rundownId:rundown.id,date:rundown.date},...(!baseline?{parents:[workspaceFolder]}:{})},boundary='bhrrundown_'+crypto.randomUUID(),body=`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(rundown)}\r\n--${boundary}--`;
 const response=await driveFetch(`https://www.googleapis.com/upload/drive/v3/files${baseline?'/'+safeDriveId(baseline.id):''}?uploadType=multipart&fields=${rundownFields}`,{method:baseline?'PATCH':'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':`multipart/related; boundary=${boundary}`,...(file?.etag?{'If-Match':file.etag}:{})},body});if(epoch!==storageEpoch)throw new Error('Connection changed.');if(response.status===401){disconnect();throw new Error('Reconnect to verify this save.');}
 if(!response.ok)throw new Error(response.status===412?'This rundown changed in Drive. Reopen it before editing.':'Rundown save failed. Your draft has been kept.');return response.json();
}

const faxFields='id,name,mimeType,parents,appProperties,createdTime,modifiedTime,trashed';
function requireFaxAccess(){if(!hasDriveAccess()||!getCurrentUser())throw new Error('Reconnect Google Drive to identify the fax editor.');if(!workspaceFolder)throw new Error('Sync Infirmary-BHR first.');}
export async function listFaxCovers(faxId=null){
 requireFaxAccess();if(faxId)safeDriveId(faxId);
 const files=[];let pageToken;const q=`'${workspaceFolder}' in parents and trashed = false and appProperties has { key='bhrFaxCover' and value='1' }`+(faxId?` and appProperties has { key='faxId' and value='${faxId}' }`:'');
 do{const params=new URLSearchParams({q,fields:`files(${faxFields}),nextPageToken`,pageSize:'100',...(pageToken?{pageToken}:{})});const result=await(await api('files?'+params)).json();files.push(...result.files.filter(file=>file.appProperties?.bhrFaxCover==='1'&&(!faxId||file.appProperties.faxId===faxId)));pageToken=result.nextPageToken;}while(pageToken);return files;
}
async function faxCoverMetadata(fileId){requireFaxAccess();const response=await api(`files/${safeDriveId(fileId)}?fields=${faxFields}`),file=await response.json();if(file.trashed||file.appProperties?.bhrFaxCover!=='1'||!file.parents?.includes(workspaceFolder))throw new Error('This fax cover sheet is unavailable in Infirmary-BHR.');return {...file,etag:response.headers.get('etag')};}
export async function readFaxCover(fileId){const epoch=storageEpoch,file=await faxCoverMetadata(fileId);if(epoch!==storageEpoch)throw new Error('Connection changed.');const fax=validateFax(await(await api(`files/${safeDriveId(fileId)}?alt=media`)).json());if(epoch!==storageEpoch)throw new Error('Connection changed.');if(file.appProperties.faxId!==fax.id)throw new Error('Fax cover identity does not match its Drive file.');return {file,fax};}
export async function saveFaxCover(fax,baseline=null){
 requireFaxAccess();validateFax(fax);const epoch=storageEpoch;
 let file;if(baseline){const loaded=await readFaxCover(baseline.id);file=loaded.file;if(file.modifiedTime!==baseline.modifiedTime||file.appProperties.faxId!==fax.id)throw new Error('This fax changed in Drive. Reopen it to review the latest version. Your draft has been kept.');}
 else{const matches=await listFaxCovers(fax.id);if(matches.length>1)throw new Error('Duplicate fax IDs found in Drive. No file was overwritten.');if(matches.length){const previous=await readFaxCover(matches[0].id);if(JSON.stringify(previous.fax)===JSON.stringify(fax))return previous.file;throw new Error('This fax was already saved with different details. Reopen it before changing it. Your draft has been kept.');}}
 if(epoch!==storageEpoch)throw new Error('Connection changed.');
 const metadata={name:`Fax cover ${fax.dateTime.replace(':','-')} — ${(fax.recipient.name||'Recipient not recorded').slice(0,100)}.json`,mimeType:'application/json',appProperties:{bhrFaxCover:'1',faxId:fax.id,date:fax.dateTime},...(!baseline?{parents:[workspaceFolder]}:{})},boundary='bhrfax_'+crypto.randomUUID(),body=`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(fax)}\r\n--${boundary}--`;
 const response=await driveFetch(`https://www.googleapis.com/upload/drive/v3/files${baseline?'/'+safeDriveId(baseline.id):''}?uploadType=multipart&fields=${faxFields}`,{method:baseline?'PATCH':'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':`multipart/related; boundary=${boundary}`,...(file?.etag?{'If-Match':file.etag}:{})},body});if(epoch!==storageEpoch)throw new Error('Connection changed.');if(!response.ok)throw new Error(response.status===412?'This fax changed in Drive. Reopen it before editing.':'Fax cover save failed. Your draft has been kept.');return response.json();
}

export async function trashFaxCover(baseline){
 const epoch=storageEpoch;
 const file=await faxCoverMetadata(baseline.id);
 if(epoch!==storageEpoch)throw new Error('Connection changed.');
 if(file.modifiedTime!==baseline.modifiedTime||file.appProperties.faxId!==baseline.appProperties?.faxId){
  throw new Error('This fax cover sheet changed in Drive. Reopen it before deleting.');
 }
 await api(`files/${safeDriveId(file.id)}?supportsAllDrives=true`,{
  method:'PATCH',
  headers:{'Content-Type':'application/json',...(file.etag?{'If-Match':file.etag}:{})},
  body:JSON.stringify({trashed:true})
 });
 if(epoch!==storageEpoch)throw new Error('Connection changed.');
}

export async function trashCommunityRundown(baseline){
 requireRundownAccess();const epoch=storageEpoch,file=await communityRundownMetadata(baseline.id);
 if(epoch!==storageEpoch)throw new Error('Connection changed.');
 if(file.modifiedTime!==baseline.modifiedTime||file.appProperties.rundownId!==baseline.appProperties?.rundownId)throw new Error('This rundown changed in Drive. Refresh the archive and reopen it before deleting.');
 const response=await api(`files/${safeDriveId(file.id)}?fields=${rundownFields}`,{method:'PATCH',headers:{'Content-Type':'application/json',...(file.etag?{'If-Match':file.etag}:{})},body:JSON.stringify({trashed:true})});
 if(epoch!==storageEpoch)throw new Error('Connection changed.');return response.json();
}

// Profiles are preferences only. Google userinfo remains the source of identity.
// One file per subject avoids overwriting another staff member's preferences.
let staffProfileReady=false,staffProfileFolder;
export function hasStaffProfile(){return hasDriveAccess()&&staffProfileReady&&staffProfileFolder===workspaceFolder;}
export async function useSharedWorkspace(id){
  safeDriveId(id);if(id==='root')throw new Error('Paste the shared Infirmary-BHR folder link, not My Drive.');
  const epoch=storageEpoch;
  const folder=await(await api(`files/${id}?fields=id,name,mimeType,capabilities(canAddChildren)&supportsAllDrives=true`)).json();
  if(folder.mimeType!=='application/vnd.google-apps.folder'||!folder.capabilities?.canAddChildren)throw new Error('This account needs Editor access to the shared Infirmary-BHR folder.');
  const files=await storageListing(`'${id}' in parents and name = 'people_directory.json' and trashed = false`);
  if(files.length!==1)throw new Error('Choose the existing Infirmary-BHR folder containing one people_directory.json. No workspace was created.');
  if(epoch!==storageEpoch||!hasDriveAccess())throw new Error('Google connection changed.');
  workspaceFolder=id;workspaceName=folder.name;legacyRootId=undefined;return {id,name:folder.name};
}
function profileName(){const user=getCurrentUser();if(!user||!/^[-\w]+$/.test(user.id))throw new Error('Reconnect to identify your Google account.');return 'staff_profile_'+user.id+'.json';}
async function profileFile(){
 const files=await storageListing(`'${safeDriveId(workspaceFolder)}' in parents and name = '${profileName()}' and trashed = false`);
 if(files.length>1)throw new Error('Duplicate staff profiles found. Ask the administrator to resolve the copies in Drive.');return files[0];
}
function applyStaffProfile(value){
 if(value?.version!==1||value.subject!==getCurrentUser()?.id||value.issuer!=='https://accounts.google.com')throw new Error('This staff profile does not match the signed-in Google account.');
 const name=validateStaffName(value.displayName);currentUser={...currentUser,name};staffProfileReady=true;staffProfileFolder=workspaceFolder;return currentUser;
}
export function validateStaffName(value){if(typeof value!=='string'||!value.trim()||value.trim().length>100||/[\x00-\x1f\x7f]/.test(value))throw new Error('Enter a display name of 1–100 characters.');return value.trim();}
export async function loadStaffProfile(){
 staffProfileReady=false;staffProfileFolder=undefined;const epoch=storageEpoch,subject=getCurrentUser()?.id,folder=workspaceFolder;
 const file=await profileFile();if(!file)return null;
 const value=await(await api(`files/${safeDriveId(file.id)}?alt=media&supportsAllDrives=true`)).json();
 if(epoch!==storageEpoch||subject!==getCurrentUser()?.id||folder!==workspaceFolder)throw new Error('Google connection changed.');await profileFile();
 if(epoch!==storageEpoch||subject!==getCurrentUser()?.id||folder!==workspaceFolder)throw new Error('Google connection changed.');return applyStaffProfile(value);
}
export async function saveStaffProfile(displayName){
 const name=validateStaffName(displayName),epoch=storageEpoch,subject=getCurrentUser()?.id,folder=workspaceFolder,file=await profileFile();
 const value={version:1,issuer:'https://accounts.google.com',subject,displayName:name,updatedAt:new Date().toISOString()};
 if(file){
  const existing=await(await api(`files/${safeDriveId(file.id)}?alt=media&supportsAllDrives=true`)).json();
  if(existing?.subject!==subject||existing?.issuer!==value.issuer||existing?.version!==1)throw new Error('Staff profile identity mismatch; existing file was preserved.');
  const response=await driveFetch(`https://www.googleapis.com/upload/drive/v3/files/${safeDriveId(file.id)}?uploadType=media&supportsAllDrives=true`,{method:'PATCH',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(value)});
  if(!response.ok)throw new Error('Could not save your display name. Please retry.');
 }else{
  const boundary='profile_'+crypto.randomUUID(),body=`--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify({name:profileName(),parents:[folder],mimeType:'application/json'})}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(value)}\r\n--${boundary}--`;
  const response=await driveFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':`multipart/related; boundary=${boundary}`},body});
  if(!response.ok)throw new Error('Could not save your display name. Please retry.');
 }
 if(epoch!==storageEpoch||subject!==getCurrentUser()?.id||folder!==workspaceFolder)throw new Error('Google connection changed.');await profileFile();
 if(epoch!==storageEpoch||subject!==getCurrentUser()?.id||folder!==workspaceFolder)throw new Error('Google connection changed.');return applyStaffProfile(value);
}

// Private presence transport shares the existing authenticated, no-store session.
export async function presenceFilesRequest(path,options={}){requireFilesAccess();const epoch=storageEpoch;const response=await api(path,options);if(epoch!==storageEpoch)throw new Error('Presence connection changed.');return response.status===204?null:response.json();}
export async function uploadPresenceIdentity(fileId,metadata,identity){
 requireFilesAccess();const epoch=storageEpoch,boundary='bhr_presence_'+crypto.randomUUID(),body=`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(identity)}\r\n--${boundary}--`;
 const response=await driveFetch(`https://www.googleapis.com/upload/drive/v3/files${fileId?'/'+safeDriveId(fileId):''}?uploadType=multipart&fields=id,appProperties,parents`,{method:fileId?'PATCH':'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':`multipart/related; boundary=${boundary}`},body});
 if(epoch!==storageEpoch)throw new Error('Presence connection changed.');if(!response.ok){if(response.status===401)disconnect();const error=new Error('Shared presence update failed ('+response.status+').');error.status=response.status;throw error;}return response.json();
}

// Stable person marker, not a human-readable folder name, identifies the default destination.
const residentFolderTasks=new Map();
export async function ensureResidentFolder(person){
 requireFilesAccess();if(!workspaceFolder)throw new Error('Connect the BHR directory first.');safeDriveId(person.id);const epoch=storageEpoch,root=workspaceFolder,key=epoch+':'+root+':'+person.id;if(residentFolderTasks.has(key))return residentFolderTasks.get(key);
 const task=(async()=>{const q=`'${root}' in parents and mimeType = 'application/vnd.google-apps.folder' and appProperties has { key='bhrResidentFolder' and value='1' } and appProperties has { key='personId' and value='${person.id}' } and trashed = false`;let matches=(await storageListing(q)).filter(f=>f.mimeType==='application/vnd.google-apps.folder'&&f.parents?.includes(root)&&f.appProperties?.bhrResidentFolder==='1'&&f.appProperties.personId===person.id);if(epoch!==storageEpoch)throw new Error('Connection changed.');if(matches.length)return matches.sort((a,b)=>a.id.localeCompare(b.id))[0];const name=([person.lastName,[person.firstName,person.middleName].filter(Boolean).join(' ')].filter(Boolean).join(', ')||person.preferredName||person.name||'Resident').slice(0,180);const folder=await(await api('files?fields=id,name,mimeType,parents,appProperties',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,mimeType:'application/vnd.google-apps.folder',parents:[root],appProperties:{bhrResidentFolder:'1',personId:person.id}})})).json();if(epoch!==storageEpoch)throw new Error('Connection changed.');safeDriveId(folder.id);return folder;})();residentFolderTasks.set(key,task);try{return await task;}finally{residentFolderTasks.delete(key);}
}

let unsortedTask;
export async function ensureUnsorted(){
 requireFilesAccess();
 const root=workspaceFolder,epoch=storageEpoch;
 if(!root)throw new Error('Connect the BHR workspace first.');
 if(unsortedTask?.epoch===epoch)return unsortedTask.promise;
 const promise=(async()=>{
  const matches=await storageListing(`'${safeDriveId(root)}' in parents and trashed = false and name = 'UNSORTED' and mimeType = 'application/vnd.google-apps.folder'`);
  if(epoch!==storageEpoch)throw new Error('Connection changed.');
  if(matches.length>1)throw new Error('Multiple UNSORTED folders exist. Resolve the duplicates in Drive.');
  if(matches.length)return matches[0].id;
  const folder=await(await api('files?fields=id&supportsAllDrives=true',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'UNSORTED',mimeType:'application/vnd.google-apps.folder',parents:[root]})})).json();
  if(epoch!==storageEpoch)throw new Error('Connection changed.');
  safeDriveId(folder.id);
  return folder.id;
 })();
 unsortedTask={epoch,promise};
 try{return await promise;}finally{if(unsortedTask?.promise===promise)unsortedTask=null;}
}
export async function readDriveDocument(file){
 requireFilesAccess();
 const path='files/'+safeDriveId(file.id);
 if(['document','spreadsheet','presentation','drawing'].some(kind=>file.mimeType==='application/vnd.google-apps.'+kind)){
  return {name:file.name+'.pdf',blob:await(await api(path+'/export?mimeType=application%2Fpdf')).blob()};
 }
 return {name:file.name,blob:await readCodeStatusFile(file.id)};
}
export async function listDriveFiles(folder,includeFolders=false){
 requireFilesAccess();
 const files=[];let pageToken;
 do{
  const params=new URLSearchParams({q:`'${safeDriveId(folder)}' in parents and trashed = false${includeFolders?'':" and mimeType != 'application/vnd.google-apps.folder'"}`,fields:'nextPageToken,files(id,name,createdTime,mimeType,size,webViewLink,appProperties,parents)',pageSize:'100',supportsAllDrives:'true',includeItemsFromAllDrives:'true',...(pageToken?{pageToken}:{})});
  const result=await(await api('files?'+params)).json();
  files.push(...result.files);pageToken=result.nextPageToken;
 }while(pageToken);
 return files.sort((a,b)=>(b.createdTime||'').localeCompare(a.createdTime||'')||a.name.localeCompare(b.name));
}
export async function moveDriveFile(folder,id,destination,expectedName){
 requireFilesAccess();
 const epoch=storageEpoch;
 const response=await api(`files/${safeDriveId(id)}?fields=id,name,parents,trashed,mimeType,appProperties&supportsAllDrives=true`);
 const file=await response.json();
 if(epoch!==storageEpoch)throw new Error('Connection changed.');
 if(file.trashed||!file.parents?.includes(folder)||file.mimeType==='application/vnd.google-apps.folder')throw new Error('This file is no longer in the selected folder.');
 if(expectedName!==undefined){
  if(file.name!==expectedName)throw new Error('The file was renamed. Reopen the folder to review it.');
  if(folder===workspaceFolder||Object.keys(file.appProperties||{}).some(key=>/^bhr/i.test(key)))throw new Error('Protected BHR file.');
 }
 const params=new URLSearchParams({supportsAllDrives:'true',...(destination?{addParents:safeDriveId(destination),removeParents:safeDriveId(folder)}:{})});
 const etag=response.headers.get('etag');
 await api(`files/${safeDriveId(id)}?${params}`,{method:'PATCH',headers:{'Content-Type':'application/json',...(etag?{'If-Match':etag}:{})},body:JSON.stringify(destination?{}:{trashed:true})});
}

// Resolve the actual parent at save time, including for chart attachment references.
export async function uploadImageCopy(source,copy){
 requireFilesAccess();
 const epoch=storageEpoch;
 const response=await api('files/'+safeDriveId(source.id)+'?fields=id,parents,trashed&supportsAllDrives=true');
 const file=await response.json(),parent=file.parents?.[0];
 if(epoch!==storageEpoch)throw Error('Connection changed. Reopen the image.');
 if(file.trashed||!parent||file.parents.length!==1||source.parents?.length&&!source.parents.includes(parent)){
  throw Error('The original folder is unavailable or changed. Reopen the image or download your copy.');
 }
 await uploadPersonFile(parent,copy,epoch);
 return parent;
}

// Check current workspace notes before a destructive file operation. Only read
// formal notes explicitly marked as having file links, never every chart.
export async function attachmentSources(targets){
 requireFilesAccess();
 const root=safeDriveId(workspaceFolder),epoch=storageEpoch;
 const q="trashed = false and (('"+root+"' in parents and name = 'people_directory.json') or appProperties has { key='bhrNoteLinks' and value='"+root+"' })";
 const people=[],formal=[];
 let pageToken;
 const files=[];
 do{
  const params=new URLSearchParams({q,fields:'incompleteSearch,nextPageToken,files(id,name,appProperties)',supportsAllDrives:'true',includeItemsFromAllDrives:'true',pageSize:'100',...(pageToken?{pageToken}:{})});
  const result=await(await api('files?'+params)).json();
  if(result.incompleteSearch||!Array.isArray(result.files)||epoch!==storageEpoch)throw Error('Could not verify note attachments. Try again.');
  files.push(...result.files);pageToken=result.nextPageToken;
 }while(pageToken);
 const matches=ids=>targets.some(target=>ids.has(target.id));
 const candidates=new Map(files.map(file=>[file.id,file]));
 for(const [id,ids] of knownNoteFiles){
  if(!matches(ids))continue;
  if(epoch!==storageEpoch)throw Error('Connection changed.');
  const metadata=await(await api('files/'+safeDriveId(id)+'?fields='+documentFields+'&supportsAllDrives=true')).json();
  if(metadata.trashed||metadata.appProperties?.bhrNoteLinks!==root){
   knownNoteFiles.delete(id);candidates.delete(id);
  }else candidates.set(id,metadata);
 }
 for(const file of candidates.values()){
  if(epoch!==storageEpoch)throw Error('Connection changed.');
  if(file.appProperties?.bhrNoteLinks===root&&file.appProperties.kind==='note'){
   const ids=file.appProperties.bhrLinkIds;
   if(ids&&ids!=='*'&&!matches(new Set(ids.split(','))))continue;
   const value=validateDocument(await(await api('files/'+safeDriveId(file.id)+'?alt=media')).json());
   formal.push({file,value});
  }else if(file.name==='people_directory.json'){
   const directory=await(await api('files/'+safeDriveId(file.id)+'?alt=media&supportsAllDrives=true')).json();
   people.push(...validateDirectory(directory).people);
  }
 }
 if(epoch!==storageEpoch)throw Error('Connection changed.');
 return {people,formal};
}

export async function attachmentLocation(id){
 requireFilesAccess();
 const file=await(await api('files/'+safeDriveId(id)+'?fields=id,parents,trashed,mimeType,appProperties&supportsAllDrives=true')).json();
 if(file.trashed||file.parents?.length!==1||file.mimeType==='application/vnd.google-apps.folder'||file.appProperties?.bhrDesktop)throw Error('Attachment unavailable. Check the file in Drive.');
 return file.parents[0];
}

// Expense archives are separate workspace documents, never part of a resident record.
const expenseFields='id,name,parents,modifiedTime,trashed,appProperties';
function expenseGuard(){
 requireFilesAccess();
 const epoch=storageEpoch,root=workspaceFolder;
 if(!root)throw Error('Sync Infirmary-BHR first.');
 return ()=>{
  if(epoch!==storageEpoch||root!==workspaceFolder)throw Error('Workspace changed. Reopen Expense Reports.');
 };
}
export async function listExpenses(id){
 const check=expenseGuard(),files=[];
 const q=`'${workspaceFolder}' in parents and trashed = false and appProperties has { key='bhrExpense' and value='1' }`+
  (id?` and appProperties has { key='expenseId' and value='${safeDriveId(id)}' }`:'');
 let pageToken;
 do{
  const params=new URLSearchParams({q,fields:`files(${expenseFields}),nextPageToken`,pageSize:'100',...(pageToken?{pageToken}:{})});
  const page=await(await api('files?'+params)).json();
  check();
  files.push(...page.files.filter(f=>f.appProperties?.bhrExpense==='1'&&(!id||f.appProperties.expenseId===id)));
  pageToken=page.nextPageToken;
 }while(pageToken);
 return files;
}
async function expenseMetadata(id){
 const check=expenseGuard();
 const response=await api('files/'+safeDriveId(id)+'?fields='+expenseFields);
 const file=await response.json();
 check();
 if(file.id!==id||file.trashed||file.appProperties?.bhrExpense!=='1'||!file.parents?.includes(workspaceFolder))throw Error('Report unavailable in this workspace.');
 return {...file,etag:response.headers.get('etag')};
}
export async function readExpense(id){
 const check=expenseGuard(),file=await expenseMetadata(id);
 check();
 const report=await(await api('files/'+safeDriveId(id)+'?alt=media')).json();
 check();
 if(report?.id!==file.appProperties.expenseId)throw Error('Report identity mismatch.');
 return {file,report};
}
async function unchangedExpense(baseline){
 const file=await expenseMetadata(baseline.id);
 if(file.modifiedTime!==baseline.modifiedTime||file.appProperties.expenseId!==baseline.appProperties.expenseId)
  throw Error('This report changed in Drive. Reopen it before making changes.');
 return file;
}
export async function saveExpense(report,baseline){
 const check=expenseGuard();
 let file;
 if(baseline){
  file=await unchangedExpense(baseline);
  if(file.appProperties.expenseId!==report.id)throw Error('Report identity mismatch.');
 }else{
  const matches=await listExpenses(report.id);
  check();
  if(matches.length){
   if(matches.length===1){
    const prior=await readExpense(matches[0].id);
    check();
    if(JSON.stringify(prior.report)===JSON.stringify(report))return prior.file;
   }
   throw Error('This report was already saved. Refresh the archive before continuing.');
  }
 }
 check();
 const metadata={name:`Expenses ${report.submitted} — ${report.author.slice(0,100)}.json`,mimeType:'application/json',
  appProperties:{bhrExpense:'1',expenseId:report.id,submitted:report.submitted},...(!file?{parents:[workspaceFolder]}:{})};
 const boundary='expense_'+crypto.randomUUID();
 const body=[metadata,report].map(value=>`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(value)}\r\n`).join('')+`--${boundary}--`;
 const url='https://www.googleapis.com/upload/drive/v3/files'+(file?'/'+safeDriveId(file.id):'')+'?uploadType=multipart&fields='+expenseFields;
 const response=await driveFetch(url,{method:file?'PATCH':'POST',headers:{Authorization:'Bearer '+token,
  'Content-Type':'multipart/related; boundary='+boundary,...(file?.etag?{'If-Match':file.etag}:{})},body});
 check();
 if(!response.ok)throw Error(response.status===412?'Report changed in Drive. Reopen it before editing.':'Could not save the expense report. Your draft is still open.');
 const saved=await response.json();
 check();
 if(!saved.id||saved.appProperties?.expenseId!==report.id)throw Error('Drive did not confirm the saved report. Refresh to check.');
 return saved;
}
export async function trashExpense(baseline){
 const check=expenseGuard(),file=await unchangedExpense(baseline);
 check();
 await api('files/'+safeDriveId(file.id)+'?supportsAllDrives=true',{method:'PATCH',
  headers:{'Content-Type':'application/json',...(file.etag?{'If-Match':file.etag}:{})},body:JSON.stringify({trashed:true})});
 check();
}

// Only explicitly shared public links belong here. No tab/session data.
export async function readWebBookmarks(){
 requireFilesAccess();
 const root=getWorkspaceFolder(),epoch=storageEpoch;
 if(!root)throw Error('Connect to the workspace first.');
 const files=await storageListing(`'${safeDriveId(root)}' in parents and trashed = false and appProperties has { key='bhrWebBookmarks' and value='1' }`);
 if(epoch!==storageEpoch)throw Error('Workspace changed.');
 if(files.length>1)throw Error('Multiple shared bookmark files found. Resolve the duplicates in Drive.');
 if(!files.length)return {root,items:[]};
 const id=safeDriveId(files[0].id);
 const response=await api('files/'+id+'?fields=id,modifiedTime,parents,appProperties,trashed');
 const file=await response.json();
 if(epoch!==storageEpoch||file.trashed||!file.parents?.includes(root)||file.appProperties?.bhrWebBookmarks!=='1')throw Error('Shared bookmarks unavailable.');
 const data=await(await api('files/'+id+'?alt=media')).json();
 if(epoch!==storageEpoch||data.version!==1||!Array.isArray(data.items))throw Error('Cannot read shared bookmarks.');
 return {root,id,modifiedTime:file.modifiedTime,etag:response.headers.get('etag'),items:data.items};
}
export async function writeWebBookmarks(items,baseline){
 const epoch=storageEpoch,current=await readWebBookmarks();
 if(epoch!==storageEpoch||current.root!==baseline.root||current.id!==baseline.id||current.modifiedTime!==baseline.modifiedTime||
    JSON.stringify(current.items)!==JSON.stringify(baseline.items))throw Error('Shared bookmarks changed. Reload before saving.');
 const metadata={name:'BHR Web Bookmarks.json',mimeType:'application/json',appProperties:{bhrWebBookmarks:'1'},...(!current.id?{parents:[current.root]}:{})};
 const boundary='bhr_web_'+crypto.randomUUID();
 const body=[metadata,{version:1,items}].map(value=>`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(value)}\r\n`).join('')+`--${boundary}--`;
 const url='https://www.googleapis.com/upload/drive/v3/files'+(current.id?'/'+safeDriveId(current.id):'')+'?uploadType=multipart&fields=id';
 const result=await driveFetch(url,{method:current.id?'PATCH':'POST',headers:{Authorization:'Bearer '+token,
  'Content-Type':'multipart/related; boundary='+boundary,...(current.etag?{'If-Match':current.etag}:{})},body});
 if(epoch!==storageEpoch||!result.ok)throw Error('Could not save shared bookmarks. Reload and check your Drive access.');
}
