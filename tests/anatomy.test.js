import test from 'node:test';
import assert from 'node:assert/strict';
import {anatomy} from '../anatomy.js';

test('Universal permanent teeth follow the patient-right to patient-left chart orientation',()=>{
 const arches=[[],[]];
 let panel=-1;
 const c={
  save(){},restore(){},translate(){},scale(){},beginPath(){},rect(){},clip(){},ellipse(){},stroke(){},
  fillText(label,x,y){
   if(label.endsWith('arch'))panel++;
   if(/^\d+$/.test(label))arches[panel].push({number:+label,x,y});
  }
 };
 anatomy(c,'Teeth');
 // Screen left is patient right. Check every position plus the posterior ends.
 for(const arch of arches)arch.sort((a,b)=>a.x-b.x);
 assert.deepEqual(arches[0].map(t=>t.number),[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16]);
 assert.deepEqual(arches[1].map(t=>t.number),[32,31,30,29,28,27,26,25,24,23,22,21,20,19,18,17]);
 assert.ok(arches[0][0].y>arches[0][7].y);
 assert.ok(arches[1][0].y<arches[1][7].y);
});
