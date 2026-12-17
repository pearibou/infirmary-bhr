import {readCodeStatusFile} from './drive.js?v=0.31.58';

const pdfBase=new URL('./vendor/pdfjs/',import.meta.url);
const limit=25*1024*1024;
export function validateCodeStatusFile(file){
 if(!['application/pdf','image/jpeg','image/png'].includes(file.type)||!file.size||file.size>limit){
  throw new Error('Choose a PDF, JPEG, or PNG up to 25 MB.');
 }
}
export async function appendCodeStatusPages(doc,attachment,check){
 const blob=await readCodeStatusFile(attachment.fileId);
 check();
 validateCodeStatusFile(blob);
 return appendDocumentPages(doc,blob,check);
}
export async function appendDocumentPages(doc,blob,check){
 function append(image){
  const page=doc.createElement('section');
  page.className='code-status-print-page';
  page.append(image);
  doc.body.append(page);
 }
 if(blob.type!=='application/pdf'){
  const image=doc.createElement('img'),url=URL.createObjectURL(blob);
  try{
   image.src=url;
   await image.decode();
   check();
   // Keep the pixels in the print frame without retaining a blob URL.
   const canvas=doc.createElement('canvas');
   canvas.width=image.naturalWidth;
   canvas.height=image.naturalHeight;
   canvas.getContext('2d').drawImage(image,0,0);
   append(canvas);
  }finally{URL.revokeObjectURL(url);}
  return;
 }
 const pdfjs=await import('./vendor/pdfjs/build/pdf.min.mjs');
 check();
 pdfjs.GlobalWorkerOptions.workerSrc=new URL('build/pdf.worker.min.mjs',pdfBase).href;
 const data=await blob.arrayBuffer();
 check();
 const task=pdfjs.getDocument({
  data,ownerDocument:doc,isEvalSupported:false,enableXfa:false,stopAtErrors:true,
  cMapUrl:new URL('cmaps/',pdfBase).href,cMapPacked:true,
  standardFontDataUrl:new URL('standard_fonts/',pdfBase).href,
  wasmUrl:new URL('wasm/',pdfBase).href
 });
 try{
  const pdf=await task.promise;
  for(let number=1;number<=pdf.numPages;number++){
   check();
   const page=await pdf.getPage(number);
   const natural=page.getViewport({scale:1});
   const viewport=page.getViewport({scale:Math.min(3,2100/Math.max(natural.width,natural.height))});
   const canvas=doc.createElement('canvas');
   canvas.width=Math.ceil(viewport.width);
   canvas.height=Math.ceil(viewport.height);
   await page.render({canvas,viewport,intent:'print'}).promise;
   check();
   append(canvas);
   page.cleanup();
  }
 }finally{await task.destroy();}
}
