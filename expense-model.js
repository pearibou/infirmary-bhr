export const columns=['Date','Business name','Description of purchase(s)','Category','Amount'];
export const money=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
export const displayDate=date=>date.slice(5,7)+'/'+date.slice(8)+'/'+date.slice(0,4);

function validDate(date){
 return typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().startsWith(date);
}
export function parseAmount(value){
 const match=/^\$?(-?)(\d{1,3}(?:,\d{3})+|\d+|)(?:\.(\d{1,2}))?$/.exec(value.trim());
 if(!match||(!match[2]&&!match[3]))throw Error('Enter a dollar amount with up to two decimal places.');
 const cents=Number(match[2].replaceAll(',',''))*100+Number((match[3]||'').padEnd(2,'0'));
 if(!Number.isSafeInteger(cents)||cents>1e14)throw Error('Amount is too large.');
 return match[1]?-cents:cents;
}
export function checkEntry(row){
 if(!row||!validDate(row.date))throw Error('Enter a valid expense date.');
 if(!['business','description','category'].every(k=>typeof row[k]==='string')||!(row.business.trim()||row.description.trim()))throw Error('Enter a business name or purchase description.');
 if(!Number.isSafeInteger(row.cents)||Math.abs(row.cents)>1e14)throw Error('Invalid expense amount.');
}
export function summarize(rows){
 let total=0;
 for(const row of rows){
  total+=row.cents;
  if(Math.abs(total)>1e14)throw Error('Report total is too large.');
 }
 return {total,first:rows[0]?.date,last:rows.at(-1)?.date};
}
export function validateReport(report){
 if(report?.type!=='bhr-expense-report'||report.version!==1||typeof report.id!=='string'||!/^[-\w]+$/.test(report.id)||
    !['author','department','notes'].every(k=>typeof report[k]==='string')||!Array.isArray(report.rows))throw Error('Invalid expense report.');
 if(!report.author.trim()||!validDate(report.submitted))throw Error('Enter an author and submission date.');
 if(!report.rows.length)throw Error('Add at least one expense.');
 report.rows.forEach(checkEntry);
 report.rows.sort((a,b)=>a.date.localeCompare(b.date));
 summarize(report.rows);
 return report;
}
export const rowValues=row=>[displayDate(row.date),row.business,row.description,row.category,money(row.cents)];
export function expenseSections(report){
 const {first,last,total}=summarize(report.rows);
 return [
  {fields:[['Author',report.author],['Department',report.department||'Not recorded'],['Submission date',displayDate(report.submitted)],['Beginning date',displayDate(first)],['Ending date',displayDate(last)]]},
  {columns,widths:[14,19,34,19,14],rows:report.rows.map(rowValues)},
  {title:'Grand total   '+money(total)},
  ...(report.notes.trim()?[{title:'Notes',lines:[report.notes]}]:[])
 ];
}
