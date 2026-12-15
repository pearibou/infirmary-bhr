export const DEMOGRAPHIC_FIELDS={sex:'Sex',codeStatus:'Code status',ssn:'Social Security Number',language:'Primary language',primaryCareProvider:'Primary care provider',email:'Patient e-mail address',religion:'Religion',raceEthnicity:'Race/ethnicity',nationality:'Nationality',origin:'Originally from',address:'Patient address',homePhone:'Main Phone',homePhoneType:'Main Phone type',secondaryPhone:'Secondary Phone',secondaryPhoneType:'Secondary Phone type',cellPhone:'Cell phone number',pharmacy:'Preferred pharmacy',pharmacyAddress:'Pharmacy address',pharmacyPhone:'Pharmacy phone number',pharmacyPhoneType:'Pharmacy phone type',pharmacyFax:'Pharmacy fax number'};
export const CONTACT_FIELDS={name:'Name',relationship:'Relationship to patient',phone:'Phone number',phoneType:'Phone type'};
export const POLICY_FIELDS={insurer:'Insurance company',plan:'Plan / policy name',policyNumber:'Policy / member number',groupNumber:'Group number',policyholder:'Policyholder',phone:'Insurance phone number',phoneType:'Insurance phone type',notes:'Policy notes'};
export function validateDemographics(value){
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid additional information.');
 for(const key of Object.keys(value))if(![...Object.keys(DEMOGRAPHIC_FIELDS),'contacts','policies','codeStatusDocument','advanceCareDocuments'].includes(key))throw new Error('Unknown additional information field.');
 for(const key of Object.keys(DEMOGRAPHIC_FIELDS))if(value[key]!==undefined&&(typeof value[key]!=='string'||value[key].length>2000))throw new Error('Invalid additional information field.');
 if(value.advanceCareDocuments!==undefined&&(!Array.isArray(value.advanceCareDocuments)||value.advanceCareDocuments.some(doc=>
  !doc||typeof doc.fileId!=='string'||!/^[-\w]+$/.test(doc.fileId)||typeof doc.name!=='string'||!doc.name.trim()||doc.name.length>255||
  Object.keys(doc).some(k=>!['fileId','name'].includes(k)))))throw new Error('Invalid advance care document reference.');
 const document=value.codeStatusDocument;
 if(document!==undefined&&(!document||typeof document.fileId!=='string'||!/^[-\w]+$/.test(document.fileId)
  ||typeof document.name!=='string'||!document.name.trim()||document.name.length>255)){
  throw new Error('Invalid code status document reference.');
 }
 for(const [key,fields,limit] of [['contacts',CONTACT_FIELDS,50],['policies',POLICY_FIELDS,20]]){
  if(value[key]===undefined)continue;if(!Array.isArray(value[key])||value[key].length>limit)throw new Error('Too many '+key+'.');
  for(const item of value[key]){if(!item||typeof item!=='object'||Array.isArray(item))throw new Error('Invalid '+key+'.');for(const [field,entry] of Object.entries(item)){if(key==='policies'&&field==='documents'){
    if(!Array.isArray(entry)||entry.some(doc=>!doc||typeof doc.fileId!=='string'||!/^[-\w]+$/.test(doc.fileId)
     ||typeof doc.name!=='string'||!doc.name.trim()||doc.name.length>255
     ||Object.keys(doc).some(k=>!['fileId','name'].includes(k))))throw new Error('Invalid insurance document reference.');
   }else if(key==='contacts'&&field==='emergency'){if(typeof entry!=='boolean')throw new Error('Invalid emergency contact flag.');}else if(!Object.hasOwn(fields,field)||typeof entry!=='string'||entry.length>2000)throw new Error('Invalid '+key+' field.');}}
 }
 return value;
}
