import * as drive from './drive.js?v=0.31.58';
import {printDocument} from './printing.js?v=0.31.58';
import {showWindow} from './windows.js?v=0.31.31';
import {archiveSwitch} from './mobile-archive.js?v=0.31.49';
import {parseAmount,checkEntry,validateReport,summarize,expenseSections,money,displayDate} from './expense-model.js?v=0.31.66';

const el=id=>document.getElementById('expense-'+id);
const dialog=el('dialog'),form=el('form'),fields=form.elements,showDocument=archiveSwitch('expense');
const line=['date','business','description','category','amount'];
let active=false,busy=false,epoch=0,notify,archive=[],selected,draft,rowIndex=-1;
const status=text=>el('status').textContent=text;
function node(tag,text){
 const result=document.createElement(tag);
 result.textContent=text??'';
 return result;
}
function button(text,action){
 const result=node('button',text);
 result.type='button';
 result.onclick=action;
 return result;
}
function controls(){
 for(const control of dialog.querySelectorAll('button,input,textarea'))control.disabled=busy;
 el('actions').hidden=!selected&&!draft;
 for(const id of ['signature-option','edit','delete','print'])el(id).hidden=!!draft;
 for(const id of ['discard','save'])el(id).hidden=!draft;
}
async function run(work){
 if(!active||busy)return;
 const stamp=epoch;
 const check=()=>{
  if(!active||epoch!==stamp||!drive.hasDriveAccess())throw Error('Reconnect Google Drive.');
  if(!drive.listExpenses)throw Error('Reload BHR to finish updating Expense Reports.');
 };
 busy=true;notify(true);controls();status('');
 try{check();await work(check);}
 catch(error){if(stamp===epoch)status(error.message);}
 finally{if(stamp===epoch){busy=false;notify(false);controls();}}
}
function canSwitch(){
 if(draft)status('Save or discard this draft before switching reports.');
 return !draft&&!busy;
}
function renderArchive(){
 const list=el('archive');
 list.replaceChildren();
 archive.sort((a,b)=>b.name.localeCompare(a.name)||b.modifiedTime.localeCompare(a.modifiedTime));
 for(const file of archive){
  const item=button(file.name.replace(/^Expenses /,'').replace(/\.json$/,''),()=>openExpenseFile(file));
  if(selected?.file.id===file.id)item.setAttribute('aria-current','true');
  list.append(item);
 }
 if(!archive.length)list.append(node('p','No saved reports.'));
}
function refresh(){
 run(async check=>{
  status('Loading reports…');
  const files=await drive.listExpenses();
  check();archive=files;renderArchive();status('');
 });
}
function resetLine(){
 rowIndex=-1;
 for(const key of line)fields[key].value='';
 el('add').textContent='Add';el('reset').hidden=true;
}
function render(){
 const report=draft||selected?.report;
 form.hidden=el('notes-label').hidden=!draft;
 el('empty').hidden=!!report;
 const view=el('view');
 view.replaceChildren();
 controls();
 if(!report)return;
 const {total,first,last}=summarize(report.rows);
 if(!draft){
  const header=node('dl');
  for(const [label,value] of expenseSections(report)[0].fields)header.append(node('dt',label),node('dd',value));
  view.append(header);
 }else if(first)view.append(node('p',displayDate(first)+' – '+displayDate(last)));
 if(first){
  const table=node('table'),head=table.createTHead().insertRow(),body=table.createTBody();
  const {columns,rows}=expenseSections(report)[1];
  for(const label of columns)head.append(node('th',label));
  if(draft)head.append(node('th','Actions'));
  rows.forEach((values,i)=>{
   const row=body.insertRow();
   for(const value of values)row.insertCell().textContent=value;
   if(!draft)return;
   const actions=row.insertCell();
   actions.append(button('Edit',()=>editRow(i)),button('Remove',()=>confirmAction('Remove this expense from the draft?','Remove',()=>{
    draft.rows.splice(i,1);
    if(rowIndex===i)resetLine();else if(rowIndex>i)rowIndex--;
    render();
   })));
   if(i===rowIndex)row.className='editing';
  });
  const wrap=node('div');wrap.className='expense-scroll';wrap.append(table);view.append(wrap);
 }
 const sum=node('p','Grand total   '+money(total));sum.className='expense-total';view.append(sum);
 if(!draft&&report.notes.trim())view.append(node('h3','Notes'),node('p',report.notes));
}
function start(report){
 if(!canSwitch())return;
 const now=new Date();
 draft=report?structuredClone(report):{type:'bhr-expense-report',version:1,id:crypto.randomUUID(),rows:[],
  submitted:new Date(+now-now.getTimezoneOffset()*60000).toISOString().slice(0,10),
  author:drive.getCurrentUser()?.name||'',department:'',notes:''};
 if(!report)selected=null;
 for(const key of ['author','department','submitted'])fields[key].value=draft[key];
 el('notes').value=draft.notes;resetLine();status('');renderArchive();render();showDocument(true);
 fields[report?'date':'department'].focus();
}
function pending(){
 return rowIndex>=0||line.some(key=>fields[key].value.trim()||fields[key].validity.badInput);
}
function editRow(i){
 if(pending()){status('Finish the current entry first.');return;}
 const row=draft.rows[i];rowIndex=i;
 for(const key of line)fields[key].value=key==='amount'?(row.cents/100).toFixed(2):row[key];
 el('add').textContent='Update';el('reset').hidden=false;status('');render();fields.date.focus();
}
function commitRow(){
 const values=Object.fromEntries(line.map(key=>[key,fields[key].value.trim()]));
 try{
  const {amount,...row}=values;
  row.cents=parseAmount(amount);checkEntry(row);
  const rows=draft.rows.slice();
  if(rowIndex<0)rows.push(row);else rows[rowIndex]=row;
  rows.sort((a,b)=>a.date.localeCompare(b.date));
  summarize(rows);
  draft.rows=rows;resetLine();status('');render();fields.date.focus();
  return true;
 }catch(error){status(error.message);return false;}
}
function finish(){
 draft=null;form.reset();resetLine();el('notes').value='';status('');renderArchive();render();showDocument(!!selected);
}
function save(){
 if(!form.reportValidity()||(pending()&&!commitRow()))return;
 run(async check=>{
  for(const key of ['author','department','submitted'])draft[key]=fields[key].value.trim();
  draft.notes=el('notes').value.trim();
  const report=validateReport(draft);
  const file=await drive.saveExpense(report,selected?.file);
  check();selected={file,report};
  archive=[file,...archive.filter(item=>item.id!==file.id)];
  finish();status('Report saved.');
 });
}
export function openExpenseFile(file){
 showWindow(dialog);
 if(canSwitch())run(async check=>{
  const loaded=await drive.readExpense(file.id);
  check();validateReport(loaded.report);selected=loaded;finish();
 });
 return true;
}
function confirmAction(message,label,action){
 const box=el('confirm');
 box.querySelector('p').textContent=message;
 el('yes').textContent=label;
 el('yes').onclick=()=>{box.close();action();};
 box.showModal();
}
export function initExpenses(setBusy){
 notify=setBusy;
 el('open').onclick=()=>{showWindow(dialog);if(!draft)refresh();};
 el('close').onclick=()=>dialog.close();
 el('new').onclick=()=>start();
 el('refresh').onclick=refresh;
 el('edit').onclick=()=>start(selected.report);
 el('discard').onclick=()=>confirmAction('Discard unsaved report changes?','Discard',finish);
 el('delete').onclick=()=>confirmAction('Move '+selected.file.name+' to Drive trash?','Delete',()=>run(async check=>{
  await drive.trashExpense(selected.file);
  check();archive=archive.filter(file=>file.id!==selected.file.id);selected=null;finish();
 }));
 el('add').onclick=commitRow;
 el('reset').onclick=()=>{resetLine();status('');render();};
 form.onsubmit=event=>event.preventDefault();
 form.onkeydown=event=>{
  if(event.key!=='Enter'||event.isComposing||event.target.tagName!=='INPUT')return;
  event.preventDefault();
  if(!event.repeat){
   if(line.includes(event.target.name))commitRow();else fields.date.focus();
  }
 };
 el('save').onclick=save;
 el('print').onclick=()=>run(()=>printDocument({title:'Expense Report',layout:'expenses',signature:el('signature').checked,sections:expenseSections(selected.report)}));
 dialog.oncancel=event=>{if(busy)event.preventDefault();};
}
export function expenseSession(ready){
 if(active===ready)return;
 active=ready;epoch++;
 if(ready)return;
 el('signature').checked=true;
 busy=false;notify(false);selected=null;archive=[];finish();
 el('confirm').close();el('confirm').querySelector('p').textContent='';el('yes').onclick=null;
 dialog.close();document.querySelector('#window-dock [data-window="expense-dialog"]')?.remove();
}
