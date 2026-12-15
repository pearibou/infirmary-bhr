import test from 'node:test';
import assert from 'node:assert/strict';
import {validateDemographics} from '../demographics-model.js';
import {validateDirectory,mergeDirectories,compareDirectoryPeople} from '../model.js';
import {recordChanges} from '../events.js';
const person=(id,lastName,deceased=false)=>({id,name:'Synthetic '+id,firstName:'Synthetic',lastName,deceased,info:'',notes:[],updatedAt:'2026-11-07T12:00:00Z'});
test('optional structured demographics preserve multiple contacts and insurance through sync',()=>{
 const demographics={language:'Synthetic language',raceEthnicity:'Synthetic ethnicity',nationality:'Synthetic nationality',pharmacyAddress:'Synthetic pharmacy address\nSecond line',pharmacyPhone:'555 0100',pharmacyFax:'555 0101',religion:'Synthetic religion',address:'Synthetic address',contacts:[{name:'Synthetic contact',relationship:'Sibling',phone:'+1 555 0100',emergency:true},{name:'Synthetic second',emergency:false}],policies:[{insurer:'Synthetic insurer',policyNumber:'Synthetic member',notes:'Synthetic notes'}]};
 const before={version:1,people:[person('a','Zed')]},after={version:1,people:[{...person('a','Zed'),demographics,updatedAt:'2026-11-07T13:00:00Z'}]};validateDirectory(after);assert.deepEqual(mergeDirectories(before,after).people[0].demographics,demographics);const events=recordChanges(before,after,{id:'synthetic',name:'Synthetic staff'}).eventLog;assert.ok(events.some(e=>e.summary.includes('demographics')));assert.ok(!JSON.stringify(events).includes('Synthetic member'));
});
test('demographics reject malformed contacts and policies without silently dropping records',()=>{
 assert.deepEqual(validateDemographics({}),{});for(const invalid of [{contacts:[{emergency:'yes'}]},{contacts:'bad'},{policies:[{policyNumber:17}]},{address:'x'.repeat(2001)},{policies:Array(21).fill({})},{unexpected:'field'}])assert.throws(()=>validateDemographics(invalid));
});
test('default directory order is living people by surname, independent of storage order',()=>{
 const people=[person('z','Zulu'),person('dead','Aardvark',true),person('a','Alpha')];assert.equal([...people].sort(compareDirectoryPeople)[0].id,'a');assert.equal(people[0].id,'z');
});

test('compact age/sex line preserves custom values, unknown ages and age-at-death meaning',async()=>{const {personAgeLine}=await import('../model.js');const p={birthDate:{year:'1955',month:'1',day:'1'},demographics:{sex:'Male'}};assert.equal(personAgeLine(p,new Date(2026,10,10)),'71 y.o. Male.');assert.equal(personAgeLine({...p,demographics:{}},new Date(2026,10,10)),'71 y.o.');assert.equal(personAgeLine({...p,demographics:{sex:'Custom entry.'}},new Date(2026,10,10)),'71 y.o. Custom entry.');assert.equal(personAgeLine({...p,deceased:true,deathDate:{year:'2026',month:'1',day:'1'}}),'Age at death: 71 y.o. Male.');assert.ok(personAgeLine({demographics:{sex:'Female'}}).includes('Female.'));assert.doesNotThrow(()=>validateDemographics({sex:'Male',ssn:'000-00-0000'}));});
test('insurance references sync per policy without file bodies or names in events',()=>{
 const documents=[{fileId:'front-id',name:'front.png'},{fileId:'back-id',name:'back.pdf'}];
 const before={version:1,people:[person('a','Test')]};
 const policies=[{insurer:'Example',documents},{documents:[{fileId:'third',name:'other.txt'}]}];
 const after={version:1,people:[{...before.people[0],updatedAt:'2026-12-14T12:00:00Z',demographics:{policies}}]};
 assert.deepEqual(mergeDirectories(before,validateDirectory(after)).people[0].demographics.policies,policies);
 assert.ok(!JSON.stringify(recordChanges(before,after,{id:'staff',name:'Staff'}).eventLog).includes('front.png'));
 for(const invalid of [null,'file',[{fileId:'../',name:'x'}],[{fileId:'a',name:''}],[{...documents[0],data:'bytes'}]]){
  assert.throws(()=>validateDemographics({policies:[{documents:invalid}]}));
 }
});

test('advance care links preserve the original attachment and validate additional references',()=>{
 const original={fileId:'abc',name:'order.pdf'};
 const record={codeStatusDocument:original,advanceCareDocuments:[{fileId:'xyz',name:'proxy.png'}]};
 assert.equal(validateDemographics(record).codeStatusDocument,original);
 for(const bad of [null,{},[null],[{fileId:'../bad',name:'bad.pdf'}],[{...original,data:'file bytes'}]]){
  assert.throws(()=>validateDemographics({...record,advanceCareDocuments:bad}),/advance care/);
 }
});
