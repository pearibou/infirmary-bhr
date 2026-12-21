import test from 'node:test';
import assert from 'node:assert/strict';
import {parseAmount,validateReport,expenseSections,summarize} from '../expense-model.js';
test('USD amounts preserve cents and reject partial input',()=>{
 assert.equal(parseAmount('$1,234.50'),123450);
 assert.equal(parseAmount('-.25'),-25);
 for(const value of ['','$','-','3.234','5.0x','0,20'])assert.throws(()=>parseAmount(value));
});
test('expense periods use entry dates and preserve same-day order',()=>{
 const rows=['2026-06-04','2026-01-01','2026-01-01'].map((date,i)=>({date,business:'Store',description:'',category:'',cents:10+i}));
 const report=validateReport({type:'bhr-expense-report',version:1,id:'id',author:'Test',department:'',submitted:'2026-12-01',rows,notes:' '});
 assert.deepEqual(rows.map(row=>row.cents),[11,12,10]);
 assert.deepEqual(summarize(rows),{first:'2026-01-01',last:'2026-06-04',total:33});
 assert.equal(expenseSections(report).length,3);
 assert.throws(()=>validateReport({...report,submitted:'2026-02-29'}));
});
