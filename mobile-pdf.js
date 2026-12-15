// Loaded only for PDFs opened in Mobile mode.
import * as pdfjs from './vendor/pdfjs/build/pdf.min.mjs';
const base=new URL('./vendor/pdfjs/',import.meta.url);
pdfjs.GlobalWorkerOptions.workerSrc=new URL('build/pdf.worker.min.mjs',base).href;

export async function showMobilePdf(data,stage,toolbar,request){
 const task=pdfjs.getDocument({
  data,isEvalSupported:false,enableXfa:false,
  cMapUrl:new URL('cmaps/',base).href,cMapPacked:true,
  standardFontDataUrl:new URL('standard_fonts/',base).href,
  wasmUrl:new URL('wasm/',base).href
 });
 let closed=false,rendering,number=1,zoom=1;
 const paper=document.createElement('canvas');
 request.dispose=()=>{
  closed=true;
  rendering?.cancel();
  paper.width=paper.height=0;
  task.destroy().catch(()=>{});
 };
 const pdf=await task.promise;
 if(closed)return;
 const label=document.createElement('span');
 label.setAttribute('aria-live','polite');
 function button(text,title,action){
  const el=document.createElement('button');
  el.type='button';el.textContent=text;el.title=title;el.setAttribute('aria-label',title);
  el.style.cssText='min-width:40px;min-height:40px;padding:4px 8px';
  el.onclick=action;
  return el;
 }
 const prev=button('‹','Previous page',()=>paint(number-1));
 const next=button('›','Next page',()=>paint(number+1));
 function resize(factor){
  zoom=factor;paper.style.width=zoom*100+'%';
  if(zoom===1)stage.scrollLeft=0;
  smaller.disabled=zoom<=1;larger.disabled=zoom>=4;
 }
 const smaller=button('−','Zoom out',()=>resize(zoom-.5));
 const larger=button('+','Zoom in',()=>resize(zoom+.5));
 const fit=button('Fit','Fit to width',()=>resize(1));
 const controls=document.createElement('div');
 controls.style.cssText='display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:4px';
 controls.append(prev,label,next,smaller,larger,fit);
 toolbar.replaceChildren(controls);
 paper.style.cssText='display:block;height:auto;max-width:none';
 resize(1);
 async function paint(n){
  prev.disabled=next.disabled=true;
  label.textContent='Loading…';
  stage.replaceChildren();
  paper.width=paper.height=0;
  let page;
  try{
   page=await pdf.getPage(n);
   if(closed)return;
   const {width,height}=page.getViewport({scale:1});
   const viewport=page.getViewport({scale:Math.min(1800/width,3000/height,Math.sqrt(3600000/(width*height)))});
   paper.width=Math.ceil(viewport.width);
   paper.height=Math.ceil(viewport.height);
   rendering=page.render({canvas:paper,viewport});
   await rendering.promise;
   if(closed)return;
   number=n;
   paper.setAttribute('aria-label','PDF page '+n+' of '+pdf.numPages);
   stage.replaceChildren(paper);
   stage.scrollTop=stage.scrollLeft=0;
   label.textContent=n+' / '+pdf.numPages;
  }catch{
   if(!closed){
    label.textContent=number+' / '+pdf.numPages;
    stage.textContent='Unable to show this page. Try Download or Open in Drive.';
   }
  }finally{
   if(!closed){
    rendering=null;
    page?.cleanup();
    prev.disabled=number===1;
    next.disabled=number===pdf.numPages;
   }
  }
 }
 await paint(1);
}
