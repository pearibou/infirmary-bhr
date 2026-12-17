import {original,transform,straighten,rectify,render} from './image-transform.js?v=0.31.56';

function dimensions({width,height},limit){
 const scale=Math.min(1,limit/Math.max(width,height));
 return [width,height].map(n=>Math.max(1,Math.round(n*scale)));
}
function read(image,limit=Infinity){
 const canvas=document.createElement('canvas');
 const [w,h]=dimensions({width:image.naturalWidth,height:image.naturalHeight},limit);
 canvas.width=w;canvas.height=h;
 try{
  const ctx=canvas.getContext('2d');
  ctx.drawImage(image,0,0,w,h);
  return ctx.getImageData(0,0,w,h);
 }finally{canvas.width=canvas.height=0;}
}
async function encode(pixels){
 const canvas=document.createElement('canvas');
 canvas.width=pixels.width;canvas.height=pixels.height;
 try{
  canvas.getContext('2d').putImageData(pixels,0,0);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  if(!blob)throw Error('Cannot create a PNG at this size. Try cropping the image.');
  return blob;
 }finally{canvas.width=canvas.height=0;}
}
const tools=`
 <div class="editor-heading"><strong>Edit image</strong><span></span></div>
 <div class="editor-row" data-tools>
  <button data-op="left" aria-label="Rotate left">↶ 90°</button><button data-op="right" aria-label="Rotate right">↷ 90°</button>
  <button data-op="horizontal">Flip ↔</button><button data-op="vertical">Flip ↕</button>
  <button data-area="Crop">Crop</button><button data-area="Perspective">Perspective</button>
  <button data-undo>Undo</button><button data-redo>Redo</button><button data-reset>Reset</button>
 </div>
 <div class="editor-row" data-selection hidden>
  <span></span><button data-apply>Apply</button><button data-back>Cancel selection</button>
 </div>
 <div class="editor-stage">
  <div class="editor-paper">
   <canvas></canvas>
   <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <path fill="#0008" fill-rule="evenodd"/><polygon fill="none" stroke="white" stroke-width="3" vector-effect="non-scaling-stroke"/>
    <polygon fill="none" stroke="#173890" stroke-width="1.5" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>
   </svg>
  </div>
 </div>
 <div class="editor-adjust">
  <label>Brightness <output></output><input type="range" name="brightness" min="-100" max="100"></label>
  <label>Contrast <output></output><input type="range" name="contrast" min="-100" max="100"></label>
  <label>Straighten <output></output><input type="range" name="tilt" min="-45" max="45" step="0.1"></label>
  <label><input type="checkbox" name="gray"> Grayscale</label>
 </div>
 <div role="status"></div>
 <div class="editor-row" data-actions>
  <button data-save>Save as copy…</button><button data-download>↓ Download</button><button data-cancel>Cancel</button>
 </div>
 <form hidden>
  <label>Copy name <input required maxlength="200" autocomplete="off"></label>
  <span>.png</span><button>Save copy</button><button type="button" data-back>Back</button>
 </form>`;

export function editImage({image,name,angle,upload,download,finish}){
 const preview=read(image,1024);
 const initial=original(image.naturalWidth,image.naturalHeight);
 let state=initial;
 for(let n=0;n<angle;n+=90)state=transform(state,'right');
 const history=[state];
 let index=0,mode='',points,drag,worker,job,busy=false,closed=false;
 const dialog=document.createElement('dialog');
 dialog.id='image-editor';
 dialog.dataset.simple='true';
 dialog.setAttribute('aria-label','Edit image');
 dialog.innerHTML=tools;
 const find=q=>dialog.querySelector(q);
 const paper=find('.editor-paper'),stage=find('.editor-stage'),canvas=find('canvas'),svg=find('svg');
 const status=find('[role=status]'),form=find('form'),filename=find('form input');
 const ranges=[...dialog.querySelectorAll('[type=range]')];
 const base=name.replace(/[\\/]/g,'-').replace(/\.[^.]*$/,'').slice(0,185)+' - edited';
 filename.value=base;
 find('.editor-heading span').textContent=name;
 function fit(){
  const ratio=Math.min((stage.clientWidth-48)/canvas.width,(stage.clientHeight-48)/canvas.height);
  paper.style.width=canvas.width*ratio+'px';
  paper.style.height=canvas.height*ratio+'px';
 }
 function draw(s=state){
  const result=straighten(s);
  [canvas.width,canvas.height]=dimensions(result,1024);
  canvas.getContext('2d').putImageData(render(preview,new ImageData(canvas.width,canvas.height),result),0,0);
  status.textContent=result.width+' × '+result.height+' px · PNG · Original unchanged';
  fit();
 }
 function update(){
  const selecting=mode==='Crop'||mode==='Perspective';
  find('[data-tools]').hidden=selecting;
  find('.editor-adjust').hidden=selecting;
  find('[data-selection]').hidden=!selecting;
  find('[data-actions]').hidden=!!mode;
  form.hidden=mode!=='save';
  svg.style.display=selecting?'block':'none';
  for(const handle of handles)handle.hidden=!selecting;
  for(const control of dialog.querySelectorAll('input,button')){
   control.disabled=busy||!!mode&&!!control.closest('[data-tools],.editor-adjust');
  }
  find('[data-undo]').disabled||=index===0;
  find('[data-redo]').disabled||=index===history.length-1;
  for(const range of ranges){
   range.value=state[range.name];
   range.previousElementSibling.value=range.value+(range.name==='tilt'?'°':'');
  }
  find('[name=gray]').checked=state.gray;
 }
 function commit(next){
  if(next!==state){
   history.splice(++index,Infinity,next);
   state=next;
  }
  mode='';update();draw();
 }
 function revisit(offset){state=history[index+=offset];update();draw();}
 find('[data-undo]').onclick=()=>revisit(-1);
 find('[data-redo]').onclick=()=>revisit(1);
 find('[data-reset]').onclick=()=>commit(initial);
 for(const b of dialog.querySelectorAll('[data-op]'))b.onclick=()=>commit(transform(state,b.dataset.op));
 for(const range of ranges){
  range.oninput=()=>{
   range.previousElementSibling.value=range.value+(range.name==='tilt'?'°':'');
   cancelAnimationFrame(job);
   job=requestAnimationFrame(()=>draw({...state,[range.name]:Number(range.value)}));
  };
  range.onchange=()=>{cancelAnimationFrame(job);commit({...state,[range.name]:Number(range.value)});};
 }
 find('[name=gray]').onchange=e=>commit({...state,gray:e.target.checked});

 function outline(){
  const coords=points.map(([x,y])=>[100*x,100*y].join(',')).join(' ');
  svg.querySelector('path').setAttribute('d','M0 0H100V100H0Z M'+coords+'Z');
  for(const polygon of svg.querySelectorAll('polygon'))polygon.setAttribute('points',coords);
  handles.forEach((b,i)=>{b.style.left=points[i][0]*100+'%';b.style.top=points[i][1]*100+'%';});
 }
 function move(i,x,y){
  const clamp=n=>Math.max(0,Math.min(1,n));
  x=clamp(x);y=clamp(y);
  if(mode==='Crop'){
   const [ox,oy]=points[(i+2)%4];
   x=i===0||i===3?Math.min(x,ox-.01):Math.max(x,ox+.01);
   y=i<2?Math.min(y,oy-.01):Math.max(y,oy+.01);
   points[3-i][0]=x;points[i^1][1]=y;
  }
  points[i]=[x,y];outline();
 }
 const handles=['Top left','Top right','Bottom right','Bottom left'].map((corner,i)=>{
  const b=document.createElement('button');
  b.className='editor-corner';b.setAttribute('aria-label',corner+' corner');
  b.onpointerdown=e=>{
   if(drag||e.button!==0)return;
   b.setPointerCapture(e.pointerId);
   drag={id:e.pointerId,x:e.clientX,y:e.clientY,start:points[i],rect:paper.getBoundingClientRect()};
  };
  b.onpointermove=e=>{
   if(drag?.id!==e.pointerId)return;
   move(i,drag.start[0]+(e.clientX-drag.x)/drag.rect.width,drag.start[1]+(e.clientY-drag.y)/drag.rect.height);
  };
  b.onlostpointercapture=e=>{if(drag?.id===e.pointerId)drag=null;};
  b.onkeydown=e=>{
   const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
   if(!delta)return;
   e.preventDefault();
   const step=e.shiftKey ? .05 : .005;
   move(i,...points[i].map((n,j)=>n+delta[j]*step));
  };
  paper.append(b);return b;
 });
 for(const button of dialog.querySelectorAll('[data-area]'))button.onclick=()=>{
  mode=button.dataset.area;
  points=[[0,0],[1,0],[1,1],[0,1]];
  find('[data-selection] span').textContent=mode==='Crop'?'Drag corners to crop.':'Drag each handle to a document corner.';
  update();outline();
 };
 find('[data-apply]').onclick=()=>{
  try{commit(rectify(state,points));}catch(error){status.textContent=error.message;}
 };
 for(const button of dialog.querySelectorAll('[data-back]'))button.onclick=()=>commit(state);
 const observer=new ResizeObserver(fit);
 function close(){
  if(closed)return;
  closed=true;worker?.terminate();observer.disconnect();cancelAnimationFrame(job);
  dialog.close();dialog.remove();finish();
 }
 dialog.oncancel=e=>{e.preventDefault();if(!busy){if(mode)commit(state);else close();}};
 dialog.onclose=close;
 find('[data-cancel]').onclick=close;
 async function exportImage(toDrive){
  if(busy)return;
  const stem=toDrive?filename.value.trim().replace(/\.png$/i,''):base;
  if(!stem||/[\\/]/.test(stem)){status.textContent='Enter a copy name without slashes.';return;}
  if(toDrive&&stem+'.png'===name){status.textContent='Choose a different name for your copy.';return;}
  busy=true;update();status.textContent='Preparing full-size PNG…';
  try{
   const result=straighten(state);
   if(result.width*result.height>64000000)throw Error('Image too large to export. Crop or reduce straightening first.');
   const source=read(image);
   let pixels;
   if(window.Worker){
    worker=new Worker(new URL('./image-worker.js?v=0.31.56',import.meta.url),{type:'module'});
    pixels=await new Promise((resolve,reject)=>{
     worker.onmessage=e=>resolve(e.data);
     worker.onerror=()=>reject(Error('Unable to process this image. Try a smaller image.'));
     worker.postMessage({source,state:result},[source.data.buffer]);
    });
    worker.terminate();worker=null;
   }else pixels=render(source,new ImageData(result.width,result.height),result);
   const blob=await encode(pixels);
   if(closed)return;
   const file=new File([blob],stem+'.png',{type:'image/png'});
   if(toDrive){
    status.textContent='Saving a copy in the original folder…';
    await upload(file);close();
   }else{
    download({blob:file,name:file.name});
    status.textContent='Download requested. The original is unchanged.';
   }
  }catch(error){status.textContent=error.message||'Could not export this image.';}
  finally{worker?.terminate();worker=null;busy=false;if(!closed)update();}
 }
 find('[data-download]').onclick=()=>exportImage(false);
 find('[data-save]').onclick=()=>{
  mode='save';update();status.textContent='Save a PNG in the same Drive folder as the original.';
  filename.focus();filename.select();
 };
 form.onsubmit=e=>{e.preventDefault();exportImage(true);};
 document.body.append(dialog);
 update();dialog.showModal();observer.observe(stage);draw();
 return close;
}
