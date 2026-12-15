// Safari can snapshot an empty subframe and signal afterprint before preview ends.
// Keep a top-level print surface alive until explicit dismissal or session cleanup.
let active;
export function dismissIOSPrint(owner){
 if(active?.owner===owner)active.close(false);
}

export async function printIOS(owner,doc,release){
 active?.close();
 const host=document.createElement('div');
 host.id='ios-paper';
 const root=host.attachShadow({mode:'open'});
 const sheet=document.createElement('style');
 const pages=[];
 const css=[...doc.querySelectorAll('style')].map(s=>s.textContent).join('\n');
 sheet.textContent=css.replace(/@page\s*\{[^}]*\}/g,rule=>{pages.push(rule);return '';});
 const paper=document.createElement('body');
 paper.style.cssText=doc.body.style.cssText;
 // Import only BHR-generated pages. Canvas pixels are not included by cloneNode.
 for(const child of doc.body.childNodes)paper.append(document.importNode(child,true));
 const originals=doc.querySelectorAll('canvas');
 paper.querySelectorAll('canvas').forEach((copy,i)=>copy.getContext('2d').drawImage(originals[i],0,0));
 root.append(sheet,paper);
 const rules=document.createElement('style');
 rules.textContent=`
 @media screen {#ios-paper{position:fixed;inset:0;background:white;overflow:auto;z-index:10001;padding:14px}}
 @media print {
  ${pages.join('\n')}
  html,html body{display:block!important;position:static!important;width:auto!important;height:auto!important;max-height:none!important;overflow:visible!important;margin:0!important;padding:0!important;background:white!important}
  html body>:not(#ios-paper),dialog::backdrop{display:none!important}
  #ios-paper{display:block!important;position:static!important;overflow:visible!important}
 }`;
 const controls=document.createElement('dialog');
 controls.id='ios-print-controls';
 controls.style.cssText='min-height:0;width:fit-content;resize:none;padding:12px;text-align:center';
 controls.dataset.simple='true';
 controls.setAttribute('aria-label','Printing');
 const retry=document.createElement('button'),done=document.createElement('button');
 retry.textContent='Print again…';
 retry.style.minHeight=done.style.minHeight='44px';
 done.textContent='Done';
 retry.disabled=true;
 controls.append(retry,' ',done);
 function close(notify=true){
  if(active?.close!==close)return;
  active=null;
  controls.close();
  controls.remove();host.remove();rules.remove();
  if(notify)release();
 }
 active={owner,close};
 done.onclick=controls.onclose=()=>close();
 retry.onclick=()=>window.print();
 document.head.append(rules);
 document.body.append(host,controls);
 controls.showModal();
 try{
  await Promise.all([...paper.querySelectorAll('img')].map(img=>img.decode()));
  await document.fonts.ready;
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  if(active?.close!==close)return;
  retry.disabled=false;
  window.print();
 }catch(error){
  if(active?.close===close){close();throw error;}
 }
}
