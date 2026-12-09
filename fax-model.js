export const FAX_PARTIES={recipient:'TO:',sender:'FROM:'};
export const FAX_FIELDS={name:'Name',organization:'Organization/Department',fax:'Fax #',phone:'Phone #',email:'E-mail'};
export const FAX_NOTICE='This fax and any accompanying pages may contain confidential information intended only for the named recipient. If you received this fax in error, please make an effort to notify the sender and securely destroy all pages. Please do not copy, use, or forward the information.';

export function faxDateTime(date=new Date()){
 const pad=value=>String(value).padStart(2,'0');
 return [date.getFullYear(),pad(date.getMonth()+1),pad(date.getDate())].join('-')+'T'+pad(date.getHours())+':'+pad(date.getMinutes());
}
export function formatFaxDate(value){
 if(typeof value!=='string')return '';
 const date=new Date(value+'Z');
 if(!Number.isFinite(date.getTime()))return '';
 const day=date.toLocaleDateString('en-GB',{timeZone:'UTC',weekday:'long',day:'2-digit',month:'long',year:'numeric'});
 return day+', '+value.slice(11,16)+' '+(Number(value.slice(11,13))<12?'AM':'PM');
}
export function faxPartyLabel(party,key){
 if(key==='name')return party==='recipient'?'Recipient':'Sender';
 return key==='address'?'Address':FAX_FIELDS[key];
}
export function validateFax(value){
 if(!value||value.kind!=='bhr-fax-cover'||value.version!==1||typeof value.id!=='string'||!/^[-\w]+$/.test(value.id))throw new Error('Invalid fax cover sheet.');
 if(typeof value.dateTime!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value.dateTime)||!Number.isFinite(Date.parse(value.dateTime+'Z'))||new Date(value.dateTime+'Z').toISOString().slice(0,16)!==value.dateTime)throw new Error('Enter a valid date and time.');
 for(const [key,max] of [['pages',4],['subject',180],['message',1800]]){
  if(typeof value[key]!=='string'||value[key].length>max)throw new Error('A fax field is too long.');
 }
 if(value.pages&&!/^[1-9]\d{0,3}$/.test(value.pages))throw new Error('Enter a positive whole number for total pages.');
 for(const party of Object.keys(FAX_PARTIES)){
  const contact=value[party];
  if(!contact||!Object.keys(contact).every(key=>Object.hasOwn(FAX_FIELDS,key)||party==='sender'&&key==='address')||Object.values(contact).some(text=>typeof text!=='string'||text.length>240))throw new Error('Invalid fax contact information.');
 }
 return value;
}
export function faxSections(fax){
 const sections=Object.entries(FAX_PARTIES).map(([party,title])=>({
  title,
  fields:[...Object.keys(FAX_FIELDS),...(party==='sender'?['address']:[])]
   .filter(key=>key==='name'||fax[party][key]?.trim())
   .map(key=>[faxPartyLabel(party,key),fax[party][key]?.trim()||'Not recorded'])
 }));
 const details=[['Date and Time',formatFaxDate(fax.dateTime)],['Total pages, including cover',fax.pages],['Subject',fax.subject]].filter(([,value])=>value);
 sections.push({fullWidth:true,fields:details});
 sections.push({title:'Message',fullWidth:true,lines:fax.message?[fax.message]:[]});
 sections.push({title:'CONFIDENTIALITY NOTICE',fullWidth:true,notice:true,lines:[FAX_NOTICE]});
 return sections;
}
