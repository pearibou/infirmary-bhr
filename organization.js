import {ORGANIZATION_CONTACT_FIELDS,DEFAULT_ORGANIZATION_NAME,validateOrganization,organizationVersion} from './organization-model.js?v=0.31.20';
import {getCurrentUser,getWorkspaceFolder,readPersonPhoto,uploadPersonFile,hasDriveAccess} from './drive.js?v=0.31.26';
import {validatePhoto} from './photos.js?v=0.31.1';
const $=s=>document.querySelector(s),fallback=new URL('./icons/icon.svg',import.meta.url).href,printFallback=new URL('./icons/icon-512.png',import.meta.url).href;
let hooks,current,generation=0,logoPromise,logoUrl,previewUrl,busy=false,baseline='',openGeneration=0;
function logoTargets(){return [$('.abbey-mark'),$('#organization-logo-preview')];}
export function organizationPhone(value){
 const phone=value?.phone?.trim(),extension=value?.extension?.trim();
 return phone?(extension?phone+' (ext. '+extension+')':phone):'';
}
function paint(){
 const about=$('#about-organization');
 const lines=[
  current?.name,current?.address,
  current?.phone&&'Phone: '+organizationPhone(current),
  current?.fax&&'Fax: '+current.fax,current?.email
 ].filter(Boolean);
 about.textContent=lines.join('\n');about.hidden=!lines.length;
 const name=current?.name||DEFAULT_ORGANIZATION_NAME;$('#app-menu-toggle strong').textContent=name;$('#app-menu').setAttribute('aria-label',name+' menu');$('#workspace-organization').textContent=name;for(const image of logoTargets()){image.src=fallback;image.alt=current?.name?current.name+' logo':'BHR icon';}if(current?.logo){const stamp=generation;loadLogo().then(url=>{if(stamp===generation)for(const image of logoTargets())if(image.id!=='organization-logo-preview'||!previewUrl&&!$('#organization-remove-logo').checked)image.src=url;}).catch(()=>{if(stamp===generation)$('#organization-logo-status').textContent='Saved logo unavailable. Check Google Drive access or choose a replacement.';});}}
function loadLogo(){if(!current?.logo)return Promise.resolve(printFallback);if(!logoPromise){const stamp=generation;logoPromise=readPersonPhoto(current.logo.fileId).then(blob=>{if(stamp!==generation)throw new Error('Organization connection changed.');logoUrl=URL.createObjectURL(blob);return logoUrl;}).catch(error=>{if(stamp===generation)logoPromise=null;throw error;});}return logoPromise;}
export function setOrganization(value){validateOrganization(value);if(organizationVersion(value)===organizationVersion(current))return;generation++;if(logoUrl)URL.revokeObjectURL(logoUrl);logoUrl=null;logoPromise=null;current=value?structuredClone(value):undefined;paint();}
export async function organizationBranding(){const stamp=generation,name=current?.name||DEFAULT_ORGANIZATION_NAME,url=await loadLogo();if(stamp!==generation)throw new Error('Organization changed. Reopen the document before printing.');return {name,logo:url};}
export function openOrganizationPreferences(){if(busy)return;openGeneration++;baseline=organizationVersion(hooks.directory().organization);$('#organization-name').value=hooks.directory().organization?.name||'';for(const key of Object.keys(ORGANIZATION_CONTACT_FIELDS))$('#organization-'+key).value=hooks.directory().organization?.[key]||'';$('#organization-logo').value='';$('#organization-remove-logo').checked=false;$('#organization-error').textContent='';$('#organization-logo-status').textContent='';if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=null;paint();}
export function organizationBusy(){return busy;}
function controls(){for(const input of document.querySelectorAll('#organization-form input,#organization-form textarea,#alert-preferences-dialog button'))input.disabled=busy;}
export function clearOrganization(){openGeneration++;busy=false;baseline='';hooks?.busy(false);if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=null;setOrganization(undefined);$('#organization-form').reset();$('#organization-error').textContent='';$('#organization-logo-status').textContent='';controls();paint();}
export function initOrganization(options){hooks=options;
 for(const [key,text] of Object.entries(ORGANIZATION_CONTACT_FIELDS)){
  const label=document.createElement('label'),input=document.createElement(key==='address'?'textarea':'input');
  if(key==='address')input.rows=3;
  label.textContent=text;input.id='organization-'+key;input.maxLength=240;
  if(['phone','fax','extension'].includes(key))input.type='tel';
  label.append(input);$('#organization-contacts').append(label);
 }

 $('#organization-logo').onchange=async()=>{const file=$('#organization-logo').files[0],stamp=++openGeneration;if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=null;$('#organization-error').textContent='';if(!file){paint();return;}try{await validatePhoto(file);if(stamp!==openGeneration)return;previewUrl=URL.createObjectURL(file);$('#organization-logo-preview').src=previewUrl;$('#organization-remove-logo').checked=false;}catch(error){if(stamp===openGeneration){$('#organization-logo').value='';$('#organization-error').textContent=error.message;paint();}}};
 $('#organization-remove-logo').onchange=()=>{if($('#organization-remove-logo').checked){$('#organization-logo').value='';$('#organization-logo-preview').src=fallback;}else paint();};
 $('#organization-form').onsubmit=async event=>{event.preventDefault();if(busy||!hasDriveAccess())return;const stamp=openGeneration,name=$('#organization-name').value.trim(),file=$('#organization-logo').files[0],remove=$('#organization-remove-logo').checked;try{if(!name||name.length>160)throw new Error('Enter an organization name, up to 160 characters.');busy=true;hooks.busy(true);controls();$('#organization-error').textContent='Saving organization information…';await hooks.sync();if(stamp!==openGeneration)return;if(organizationVersion(hooks.directory().organization)!==baseline)throw new Error('Organization information changed. Close and reopen Preferences to review it.');let logo=remove?null:hooks.directory().organization?.logo||null;if(file){await validatePhoto(file);if(stamp!==openGeneration)return;const uploaded=await uploadPersonFile(getWorkspaceFolder(),file);if(stamp!==openGeneration)return;logo={fileId:uploaded.id};await hooks.sync();if(stamp!==openGeneration)return;if(organizationVersion(hooks.directory().organization)!==baseline)throw new Error('Organization information changed during upload. Reopen Preferences before retrying.');}const user=getCurrentUser();if(!user)throw new Error('Reconnect before saving.');const old=hooks.directory().organization,updatedAt=new Date(Math.max(Date.now(),(old?Date.parse(old.updatedAt)+1:0))).toISOString(),value={version:1,name,logo,...Object.fromEntries(Object.keys(ORGANIZATION_CONTACT_FIELDS).map(key=>[key,$('#organization-'+key).value.trim()])),updatedAt,updatedById:user.id,updatedByName:user.name};validateOrganization(value);await hooks.commit(value);if(stamp!==openGeneration)return;baseline=organizationVersion(value);$('#organization-error').textContent='Organization information saved.';$('#organization-logo').value='';if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=null;paint();}catch(error){if(stamp===openGeneration)$('#organization-error').textContent=error.message;}finally{if(stamp===openGeneration){busy=false;hooks.busy(false);controls();}}};paint();
}
