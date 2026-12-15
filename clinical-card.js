// CSS limits disclosure to mobile, so resizing never hides desktop details.
export function clinicalCard(card,fields=[]){
 const heading=card.querySelector('h3');
 const toggle=document.createElement('button');
 toggle.type='button';
 toggle.className='clinical-toggle';
 toggle.setAttribute('aria-label','Details for '+heading.textContent);
 toggle.setAttribute('aria-expanded','false');
 toggle.onclick=()=>{
  const expanded=card.classList.toggle('clinical-expanded');
  toggle.setAttribute('aria-expanded',String(expanded));
 };
 heading.append(toggle);
 const summary=fields.filter(Boolean).join(' · ');
 if(summary){
  const line=document.createElement('div');
  line.className='clinical-summary';
  line.textContent=summary;
  heading.after(line);
 }
 card.classList.add('clinical-card');
}
