// Protected observations live in Google Sheets. Repository data is synthetic only.
import {validMedDate} from './medications-model.js?v=0.31.1';
export const VITAL_FIELDS=['id','measuredAt','systolic','diastolic','pulse','respirations','temperature','temperatureUnit','oxygenSaturation','oxygenMethod','height','heightUnit','weight','weightUnit','comment','enteredBy','enteredById','enteredAt','updatedBy','updatedById','updatedAt','revision','gcsEye','gcsVerbal','gcsMotor','temperatureLocation'];
export const VITAL_HEADERS=['Observation ID','Measured at (UTC)','Systolic (mmHg)','Diastolic (mmHg)','Pulse (bpm)','Respirations (/min)','Temperature','Temperature unit','Oxygen saturation (%)','Oxygen delivery','Height','Height unit','Weight','Weight unit','Comment','Entered by','Entered by ID','Entered at (UTC)','Updated by','Updated by ID','Updated at (UTC)','Revision','GCS Eye','GCS Verbal','GCS Motor','Temperature location'];
export const EDITABLE_VITAL_FIELDS=[...VITAL_FIELDS.slice(1,15),'gcsEye','gcsVerbal','gcsMotor','temperatureLocation'];
export const MEASUREMENTS=['systolic','diastolic','pulse','respirations','temperature','oxygenSaturation','height','weight'];
const validStamp=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;
export function validateVital(entry){
 if(!entry||VITAL_FIELDS.some(k=>typeof entry[k]!=='string'||entry[k].length>5000)||!entry.id)throw new Error('Invalid vital-sign observation.');
 if(!validStamp(entry.measuredAt)||!validStamp(entry.enteredAt)||!validStamp(entry.updatedAt))throw new Error('Enter a valid measurement date and time.');
 if(entry.temperatureLocation&&!['Oral', 'Rectal', 'Axillary', 'Forehead', 'Ear (tympanic)', 'Other'].includes(entry.temperatureLocation))throw new Error('Choose a valid temperature location.');
 const gcs=gcsTotal(entry);
 if(!MEASUREMENTS.some(k=>entry[k]!=='')&&gcs===null)throw new Error('Enter at least one vital-sign measurement or a complete GCS assessment.');
 if(Boolean(entry.systolic)!==Boolean(entry.diastolic))throw new Error('Enter both blood pressure numbers, or leave both blank.');
 if(!['F','C'].includes(entry.temperatureUnit)||!['in','cm'].includes(entry.heightUnit)||!['lb','kg'].includes(entry.weightUnit))throw new Error('Choose valid measurement units.');
 const ranges={systolic:[1,500,true],diastolic:[1,500,true],pulse:[1,400,true],respirations:[1,150,false],temperature:entry.temperatureUnit==='F'?[68,122,false]:[20,50,false],oxygenSaturation:[0,100,false],height:entry.heightUnit==='in'?[8,120,false]:[20,305,false],weight:entry.weightUnit==='lb'?[.2,1600,false]:[.1,725,false]};
 for(const [key,[min,max,integer]] of Object.entries(ranges))if(entry[key]!==''&&(!/^\d+(?:\.\d+)?$/.test(entry[key])||!Number.isFinite(Number(entry[key]))||Number(entry[key])<min||Number(entry[key])>max||integer&&!Number.isInteger(Number(entry[key]))))throw new Error('Check '+({oxygenSaturation:'oxygen saturation',systolic:'systolic blood pressure',diastolic:'diastolic blood pressure'}[key]||key)+' and its units (allowed '+min+'–'+max+').');
 if(!entry.oxygenMethod.trim()||entry.oxygenMethod.length>200)throw new Error('Enter an oxygen delivery method, or use RA.');
 for(const key of ['enteredBy','enteredById','updatedBy','updatedById'])if(!entry[key].trim())throw new Error('Reconnect to identify the observation editor.');
 if(!/^\d+$/.test(entry.revision)||!Number.isSafeInteger(Number(entry.revision))||Number(entry.revision)<1)throw new Error('Invalid observation revision.');return entry;
}
export const vitalToRow=entry=>VITAL_FIELDS.map(k=>entry[k]);
export function parseVitalRows(values,markers){
 if(!VITAL_HEADERS.slice(0,22).every((label,i)=>values[0]?.[i]===label)||values[0]?.slice(22).some((label,i)=>label!==''&&label!==VITAL_HEADERS[22+i]))throw new Error('Vital Signs sheet headings do not match the BHR template. Existing cells were left unchanged.');
 const seen=new Set(),rows=[];for(const raw of values.slice(1)){const baseline=VITAL_FIELDS.map((_,i)=>String(raw[i]??''));if(baseline.every(v=>!v.trim()))continue;const entry=validateVital(Object.fromEntries(VITAL_FIELDS.map((k,i)=>[k,baseline[i]])));if(seen.has(entry.id)||!Number.isInteger(markers.get(entry.id)))throw new Error('An observation has a duplicate ID or missing stable row marker. Existing cells were left unchanged.');seen.add(entry.id);rows.push({...entry,baseline,metadataId:markers.get(entry.id)});}return rows;
}
export function newVital(fields,user,id=crypto.randomUUID(),now=new Date()){
 const stamp=now.toISOString(),entry=Object.fromEntries(VITAL_FIELDS.map(k=>[k,'']));Object.assign(entry,{temperatureUnit:'F',heightUnit:'in',weightUnit:'lb',oxygenMethod:'RA'},Object.fromEntries(EDITABLE_VITAL_FIELDS.filter(k=>fields[k]!==undefined).map(k=>[k,String(fields[k]).trim()])),{id,enteredBy:user.name,enteredById:user.id,enteredAt:stamp,updatedBy:user.name,updatedById:user.id,updatedAt:stamp,revision:'1'});if(!entry.oxygenMethod)entry.oxygenMethod='RA';return validateVital(entry);
}
export function reviseVital(before,fields,user,now=new Date()){const after={...Object.fromEntries(VITAL_FIELDS.map(k=>[k,before[k]])),...Object.fromEntries(EDITABLE_VITAL_FIELDS.map(k=>[k,String(fields[k]??before[k]).trim()])),updatedBy:user.name,updatedById:user.id,updatedAt:now.toISOString(),revision:String(Number(before.revision)+1)};if(!after.oxygenMethod)after.oxygenMethod='RA';return validateVital(after);}
export const compareVitals=(a,b)=>b.measuredAt.localeCompare(a.measuredAt)||b.enteredAt.localeCompare(a.enteredAt)||a.id.localeCompare(b.id);
export function latestDimensions(rows){const ordered=[...rows].sort(compareVitals);return {height:ordered.find(r=>r.height!==''),weight:ordered.find(r=>r.weight!=='')};}
// Display-only BMI uses the independently latest height and weight; never persisted.
export function bodyMassIndex(height,weight){
 if(!height||!weight||!['in','cm'].includes(height.heightUnit)||!['lb','kg'].includes(weight.weightUnit))return null;
 const meters=Number(height.height)*(height.heightUnit==='in'?.0254:.01),kg=Number(weight.weight)*(weight.weightUnit==='lb'?.45359237:1);
 if(!Number.isFinite(meters)||!Number.isFinite(kg)||meters<=0||kg<=0)return null;
 const bmi=kg/(meters*meters);return Number.isFinite(bmi)?bmi:null;
}
// Replay measurements in chart order, oldest first. Never use a later reading.
export function runningBmi(rows){
 const values=new Map();
 let height,weight;
 for(const entry of rows.filter(r=>r.height||r.weight).sort(compareVitals).reverse()){
  if(entry.height)height=entry;
  if(entry.weight)weight=entry;
  const bmi=bodyMassIndex(height,weight);
  if(bmi!==null)values.set(entry,bmi.toFixed(1));
 }
 return values;
}
const decimal=n=>String(Math.round(n*10)/10);
export function heightText(value,unit){const inches=unit==='in'?Number(value):Number(value)/2.54,cm=unit==='cm'?Number(value):Number(value)*2.54,rounded=Math.round(inches*10)/10,feet=Math.floor(rounded/12),remainder=decimal(rounded-feet*12);return unit==='in'?`${feet}′ ${remainder}″ (${decimal(cm)} cm)`:`${decimal(cm)} cm (${feet}′ ${remainder}″)`;}
export function weightText(value,unit){return unit==='lb'?`${value} lb (${decimal(Number(value)*.45359237)} kg)`:`${value} kg (${decimal(Number(value)/.45359237)} lb)`;}
export function vitalDetails(entry){const rows=[];if(entry.systolic)rows.push(['Blood pressure',entry.systolic+'/'+entry.diastolic+' mmHg']);if(entry.pulse)rows.push(['Pulse',entry.pulse+' bpm']);if(entry.respirations)rows.push(['Respirations',entry.respirations+' /min']);if(entry.temperature)rows.push(['Temperature',entry.temperature+' °'+entry.temperatureUnit+(entry.temperatureLocation?' · '+entry.temperatureLocation:'')]);if(entry.oxygenSaturation!=='')rows.push(['Oxygen saturation',entry.oxygenSaturation+'% · '+entry.oxygenMethod]);if(entry.oxygenSaturation===''&&entry.oxygenMethod!=='RA')rows.push(['Oxygen delivery',entry.oxygenMethod]);if(entry.height)rows.push(['Height',heightText(entry.height,entry.heightUnit)]);if(entry.weight)rows.push(['Weight',weightText(entry.weight,entry.weightUnit)]);const score=gcsTotal(entry);if(score!==null)rows.push(['GCS',score+'/15 · E'+entry.gcsEye+' V'+entry.gcsVerbal+' M'+entry.gcsMotor+' · '+gcsMeaning(score)]);return rows;}
export function localVitalInput(iso){const d=new Date(iso),pad=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;}
export function vitalInputUtc(value){if(!value||!validMedDate(value,true)||!value.includes('T'))throw new Error('Enter a valid measurement date and time.');const iso=new Date(value).toISOString();if(localVitalInput(iso)!==(value.length===16?value+':00':value))throw new Error('This local time does not exist. Check the date and time.');return iso;}

export const GCS_OPTIONS={gcsEye:[[4,'Spontaneous'],[3,'To sound'],[2,'To pressure'],[1,'None']],gcsVerbal:[[5,'Oriented'],[4,'Confused'],[3,'Words'],[2,'Sounds'],[1,'None']],gcsMotor:[[6,'Obeys commands'],[5,'Localizes'],[4,'Normal flexion (withdrawal)'],[3,'Abnormal flexion'],[2,'Extension'],[1,'None']]};
export function gcsTotal(entry){const keys=Object.keys(GCS_OPTIONS),values=keys.map(k=>entry[k]??'');if(values.every(v=>v===''))return null;if(values.some((v,i)=>!GCS_OPTIONS[keys[i]].some(([n])=>String(n)===v)))throw new Error('Select all three GCS responses, or clear GCS.');return values.reduce((total,v)=>total+Number(v),0);}
export function gcsMeaning(score){return score===15?'Highest score':score>=13?'Mild impairment range':score>=9?'Moderate impairment range':'Severe impairment range';}

export function estimatedMap(entry){const systolic=Number(entry.systolic),diastolic=Number(entry.diastolic);if(!String(entry.systolic??'').trim()||!String(entry.diastolic??'').trim()||!Number.isFinite(systolic)||!Number.isFinite(diastolic)||systolic<=0||diastolic<=0||systolic<diastolic)return null;return Math.round((systolic+2*diastolic)/3);}
