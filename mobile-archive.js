// Switch panes without rebuilding the editor or bypassing its unsaved-change checks.
export function archiveSwitch(app){
 const dialog=document.getElementById(app+'-dialog');
 const button=document.createElement('button');
 button.type='button';
 button.id=app+'-switch-pane';
 button.className='archive-switch';
 button.setAttribute('aria-controls',app+'-archive');
 document.getElementById(app+'-new').before(button);
 const pane=dialog.querySelector('.'+app+'-workspace > :last-child');
 function show(archive){
  dialog.classList.toggle('archive-open',archive);
  button.textContent=archive?'← Return':'Archive';
  button.setAttribute('aria-expanded',String(archive));
  if(document.documentElement.dataset.interface==='mobile')dialog.scrollTop=0;
 }
 button.onclick=()=>show(!dialog.classList.contains('archive-open'));
 button.hidden=true;
 show(true);
 return hasDocument=>{
  button.hidden=!hasDocument;
  show(!hasDocument);
  if(hasDocument&&document.documentElement.dataset.interface==='mobile')pane.scrollTop=0;
 };
}
