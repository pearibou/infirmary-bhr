import {templates,views,anatomy} from './anatomy.js?v=0.31.73';

const W=960,H=600,tools=['Pencil','Shade','Ellipse','Arrow','Text','Marker','Eraser','Pan'];
const colors={Red:'#b52331',Blue:'#1455aa',Green:'#167144',Purple:'#74339b',Orange:'#c15502',Black:'#161616'};
const widths=[2,4,8],blank='Blank (freehand)';
const el=(tag,text,cls)=>{
 const n=document.createElement(tag);
 if(text)n.textContent=text;
 if(cls)n.className=cls;
 return n;
};
function surface(height=H,scale=1){
 const canvas=el('canvas');canvas.width=W*scale;canvas.height=height*scale;
 const c=canvas.getContext('2d');c.scale(scale,scale);return c;
}
function stroke(c,{tool,points,color,width,text}){
 const [x,y]=points,[u,v]=points.slice(-2);
 c.save();c.lineCap=c.lineJoin='round';c.lineWidth=width;c.strokeStyle=c.fillStyle=color;
 c.beginPath();
 if(tool==='Text'){
  c.font='bold 23px sans-serif';c.textBaseline='top';c.fillText(text,x,y,W-x);
 }else if(tool==='Ellipse'){
  c.ellipse((u+x)/2,(v+y)/2,Math.abs(u-x)/2,Math.abs(v-y)/2,0,0,Math.PI*2);
 }else if(tool==='Arrow'){
  const a=Math.atan2(v-y,u-x);
  c.moveTo(x,y);c.lineTo(u,v);
  for(const d of [a+.5,a-.5]){c.moveTo(u,v);c.lineTo(u-(14+width)*Math.cos(d),v-(14+width)*Math.sin(d));}
 }else{
  if(tool==='Shade'){c.globalAlpha=.35;c.lineWidth=width*6;}
  if(tool==='Eraser'){c.globalCompositeOperation='destination-out';c.lineWidth=width*5;}
  c.moveTo(x,y);c.lineTo(x+.01,y);
  for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
 }
 c.stroke();c.restore();
}
function pin(c,{color,points:[x,y]},number){
 c.save();c.fillStyle=color;c.strokeStyle='white';c.lineWidth=2;
 c.beginPath();c.arc(x,y,16,0,Math.PI*2);c.fill();c.stroke();
 c.fillStyle='white';c.textAlign='center';c.textBaseline='middle';c.font='bold 19px sans-serif';c.fillText(number,x,y,26);
 c.restore();
}
// Keep a portable, flattened image and its editable source together. A standard
// uncompressed iTXt chunk follows IHDR. Ordinary PNG readers skip the metadata.
const key=new TextEncoder().encode('BHR Illustration\0\0\0\0\0');
const maxSource=2000000;
function crc(bytes){
 let n=-1;
 for(const b of bytes){
  n^=b;
  for(let j=0;j<8;j++)n=(n>>>1)^((n&1)?0xedb88320:0);
 }
 return (n^-1)>>>0;
}
async function exportImage(canvas,model){
 const bytes=new TextEncoder().encode(JSON.stringify(model));
 if(bytes.length>maxSource)throw Error('This illustration is too large. Undo some strokes and use another illustration.');
 const png=await new Promise(resolve=>canvas.toBlob(resolve));
 if(!png)throw Error('Could not create the image. Try again.');
 const block=new Uint8Array(12+key.length+bytes.length),data=new DataView(block.buffer);
 data.setUint32(0,block.length-12);
 block.set([105,84,88,116],4);block.set(key,8);block.set(bytes,8+key.length);
 data.setUint32(block.length-4,crc(block.subarray(4,-4)));
 const date=new Date(),stamp=new Date(date-date.getTimezoneOffset()*60000).toISOString().slice(0,19).replace('T',' - ').replaceAll(':','');
 return new File([png.slice(0,33),block,png.slice(33)],stamp+' - '+model.template+' - Illustration.png',{type:'image/png'});
}
async function source(blob){
 const bytes=new Uint8Array(await blob.slice(0,maxSource+64+key.length).arrayBuffer());
 const data=new DataView(bytes.buffer);
 if(bytes.length<45||data.getUint32(0)!==0x89504e47||data.getUint32(37)!==0x69545874||!key.every((b,i)=>bytes[41+i]===b))return;
 const end=41+data.getUint32(33);
 if(end+4>bytes.length||data.getUint32(end)!==crc(bytes.subarray(37,end)))return;
 const {template,description,items}=JSON.parse(new TextDecoder().decode(bytes.subarray(41+key.length,end)));
 if(typeof template!=='string'||!Object.hasOwn(views,template)||typeof description!=='string'||description.length>200||!Array.isArray(items)||items.length>2500)return;
 const clean=[];
 for(const {tool,width,color,points,text} of items){
  if(!tools.slice(0,-1).includes(tool)||!widths.includes(width)||!Object.values(colors).includes(color)||
    !Array.isArray(points)||points.length<2||points.length%2||points.some((n,i)=>!Number.isFinite(n)||n<0||n>(i%2?H:W))||
    typeof text!=='string'||text.length>160)return;
  clean.push({tool,width,color,points,text});
 }
 if(clean.filter(i=>i.tool==='Marker').length>40)return;
 return {template,description,items:clean};
}

export function illustrate(box,attach,choose){
 box.classList.add('illustration');
 box.insertAdjacentHTML('beforeend',`
  <div class="ill-row"><label>Template <select aria-label="Template"></select></label>
   <button type="button" data-previous>Start from previous…</button></div>
  <div class="ill-row ill-tools"></div>
  <div class="ill-row ill-options">
   <label>Width <select aria-label="Width"><option>2</option><option selected>4</option><option>8</option></select></label>
   <button type="button" data-undo>Undo</button><button type="button" data-redo>Redo</button>
   <button type="button" data-clear>Clear</button>
   <button type="button" data-out aria-label="Zoom out">−</button><output>100%</output><button type="button" data-in aria-label="Zoom in">+</button>
  </div>
  <div class="ill-stage"></div>
  <div class="ill-legend"></div>
  <label>Description <input maxlength="200" placeholder="Optional"></label>
  <div class="ill-row"><small role="status"></small><button type="button" data-cancel>Cancel</button><button type="button" data-save>Attach illustration</button></div>`);
 const $=s=>box.querySelector(s),picker=$('select'),stage=$('.ill-stage'),legend=$('.ill-legend'),desc=$('input'),status=$('[role=status]');
 const base=surface(),layer=surface(),display=surface(),canvas=display.canvas;
 canvas.setAttribute('aria-label','Clinical drawing area');stage.append(canvas);
 for(const [group,options] of Object.entries(templates)){
  const opt=el('optgroup');opt.label=group;picker.append(opt);
  for(const name of Object.keys(options))opt.append(new Option(name,name));
 }
 let template=blank,tool='Pencil',color=colors.Red,items=[],zoom=1,current=null,busy=false;
 const past=[],future=[];
 const act=(selector,fn)=>$(selector).onclick=fn;
 function choice(parent,label,value,select){
  const b=el('button',label);b.type='button';b.title=value;b.setAttribute('aria-label',value);
  b.onclick=()=>{for(const peer of parent.children)peer.setAttribute('aria-pressed',String(b===peer));select(value);};
  parent.append(b);return b;
 }
 const palette=el('span',null,'ill-palette');$('.ill-options').prepend(palette);
 for(const [name,hex] of Object.entries(colors)){
  const button=choice(palette,'',name,n=>color=colors[n]);button.style.background=hex;
 }
 for(const name of tools)choice($('.ill-tools'),name,name,n=>{
  tool=n;canvas.style.cursor=n==='Pan'?'grab':'crosshair';
  status.textContent=({Pan:'Drag the enlarged page.',Marker:'Tap a location, then enter its legend text.',Text:'Tap where the label should start.',Eraser:'Eraser hides ink. Editable PNGs retain the original strokes.'})[n]||'';
 });
 palette.firstChild.click();$('.ill-tools button').click();
 function state(){return {template,items};}
 function change(next,name=template){
  past.push(state());if(past.length>60)past.shift();future.length=0;
  restore({items:next,template:name});
 }
 function restore(s){
  ({items,template}=s);picker.value=template;current=null;
  base.fillStyle='white';base.fillRect(0,0,W,H);anatomy(base,template);
  layer.clearRect(0,0,W,H);legend.replaceChildren();
  let num=0;
  for(const item of items){
   if(item.tool!=='Marker'){stroke(layer,item);continue;}
   const row=el('div',null,'ill-row'),badge=el('b',String(++num)),input=el('input'),remove=el('button','×');
   badge.style.background=item.color;input.value=item.text;input.maxLength=160;
   input.setAttribute('aria-label','Marker '+num);input.placeholder='Observation';
   input.oninput=()=>{item.text=input.value;};
   remove.type='button';remove.setAttribute('aria-label','Remove marker '+num);remove.onclick=()=>change(items.filter(i=>i!==item));
   row.append(badge,input,remove);legend.append(row);
  }
  $('[data-undo]').disabled=!past.length;$('[data-redo]').disabled=!future.length;
  $('[data-clear]').disabled=$('[data-save]').disabled=!items.length;
  picker.disabled=$('[data-previous]').disabled=!!items.length;
  picker.title=items.length?'Clear drawing to switch templates':'';
  draw();
 }
 function draw(ink=layer){
  display.drawImage(base.canvas,0,0,W,H);
  display.drawImage(ink.canvas,0,0,W,H);
  let number=0;
  for(const item of items)if(item.tool==='Marker')pin(display,item,++number);
 }
 picker.onchange=()=>change([],picker.value);
 act('[data-clear]',()=>change([]));
 act('[data-undo]',()=>{if(past.length){future.push(state());restore(past.pop());}});
 act('[data-redo]',()=>{if(future.length){past.push(state());restore(future.pop());}});
 function size(z){
  zoom=Math.max(1,Math.min(5,z));$('output').value=Math.round(zoom*100)+'%';
  canvas.style.width=Math.floor(Math.min(stage.clientWidth,stage.clientHeight*W/H)*zoom)+'px';
  $('[data-in]').disabled=zoom>=5;$('[data-out]').disabled=zoom===1;
 }
 act('[data-in]',()=>size(zoom+.5));act('[data-out]',()=>size(zoom-.5));
 const observer=new ResizeObserver(()=>size(zoom));
 box.addEventListener('close',()=>observer.disconnect());
 const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
 function location(e){
  const r=canvas.getBoundingClientRect();
  return [clamp(Math.round((e.clientX-r.left)*W/r.width),0,W),clamp(Math.round((e.clientY-r.top)*H/r.height),0,H)];
 }
 function message(title,action,initial=''){
  const popup=el('dialog',null,'attachment-popup'),label=el('label',title),ok=el('button','OK'),cancel=el('button','Cancel');
  const field=el('input');field.maxLength=80;field.value=initial;
  if(initial)label.append(field);
  popup.append(label,cancel,ok);document.body.append(popup);
  popup.onclose=()=>popup.remove();cancel.onclick=()=>popup.close();
  ok.onclick=()=>{popup.close();action(field.value.trim());};
  field.onkeydown=e=>{if(e.key==='Enter')ok.click();};
  popup.showModal();if(initial)field.select();
 }
 canvas.onpointerdown=e=>{
  if(current||busy||e.button!==0)return;
  const [x,y]=location(e),item={tool,color,width:Number($('[aria-label=Width]').value),points:[x,y],text:''};
  if(tool!=='Pan'&&items.length>=2500){status.textContent='Please start another illustration.';return;}
  if(tool==='Text'){
   message('Text label',text=>{if(text)change([...items,{...item,text,points:[Math.min(x,W-100),Math.min(y,H-28)]}]);},'Label');return;
  }
  if(tool==='Marker'){
   if(legend.children.length>=40){status.textContent='Use another illustration for more than 40 markers.';return;}
   item.points=[clamp(x,17,W-17),clamp(y,17,H-17)];
   change([...items,item]);legend.lastChild.querySelector('input').focus();return;
  }
  canvas.setPointerCapture(e.pointerId);
  current={id:e.pointerId,item,x:e.clientX+stage.scrollLeft,y:e.clientY+stage.scrollTop};
 };
 const preview=surface();
 canvas.onpointermove=e=>{
  if(current?.id!==e.pointerId)return;
  const {item}=current;
  if(item.tool==='Pan'){stage.scrollTo(current.x-e.clientX,current.y-e.clientY);return;}
  const p=location(e);
  if(['Ellipse','Arrow'].includes(item.tool))item.points.splice(2,2,...p);
  else item.points.push(...p);
  preview.clearRect(0,0,W,H);preview.drawImage(layer.canvas,0,0,W,H);stroke(preview,item);
  draw(preview);
 };
 canvas.onpointerup=e=>{
  if(current?.id!==e.pointerId)return;
  canvas.onpointermove(e);
  const {item}=current;current=null;
  if(item.tool!=='Pan')change([...items,item]);
 };
 canvas.onlostpointercapture=e=>{if(current?.id===e.pointerId){current=null;draw();}};
 act('[data-previous]',()=>choose(async load=>{
  if(!box.open||busy)return;
  busy=true;box.inert=true;
  try{
   const prior=await source(await load());
   if(!box.open||items.length)return;
   if(!prior)throw Error();
   change(prior.items,prior.template);desc.value=prior.description;
   status.textContent='Working on a copy. The original is unchanged.';
  }catch{status.textContent='Select one original BHR illustration PNG.';}
  finally{box.inert=false;busy=false;}
 }));
 function cancel(){
  if(busy)return;
  if(items.length||desc.value)message('Discard this illustration?',()=>box.close());
  else box.close();
 }
 box.oncancel=e=>{e.preventDefault();cancel();};act('[data-cancel]',cancel);
 act('[data-save]',async()=>{
  if(current||busy||!items.length)return;
  const markers=items.filter(i=>i.tool==='Marker');
  const empty=markers.findIndex(i=>!i.text.trim());
  if(empty!==-1){status.textContent='Enter the observation for marker '+(empty+1)+'.';legend.children[empty].querySelector('input').focus();return;}
  busy=true;box.inert=true;
  try{
   const lines=[];
   function wrap(text,mark){
    display.font='21px sans-serif';let line='';
    for(const ch of text){
     if(display.measureText(line+ch).width>850){lines.push({line,mark});mark=null;line='';}
     line+=ch;
    }
    lines.push({line,mark});
   }
   if(desc.value.trim())wrap(desc.value.trim());
   markers.forEach((item,i)=>wrap(item.text,{...item,number:i+1}));
   const height=H+62+lines.length*40;
   const out=surface(height,height<=2000?2:1);
   out.fillStyle='white';out.fillRect(0,0,W,out.canvas.height);
   // Render again at export resolution. Erasing never affects anatomy.
   anatomy(out,template);
   const ink=surface(H,height<=2000?2:1);
   for(const item of items)if(item.tool!=='Marker')stroke(ink,item);
   out.drawImage(ink.canvas,0,0,W,H);ink.canvas.width=0;
   markers.forEach((m,i)=>pin(out,m,i+1));
   out.fillStyle='#151515';out.font='bold 24px sans-serif';out.fillText(template,25,H+34);
   out.font='21px sans-serif';
   lines.forEach(({line,mark},i)=>{
    const y=H+72+i*40;
    if(mark)pin(out,{...mark,points:[40,y-7]},mark.number);
    out.fillText(line,74,y);
   });
   const file=await exportImage(out.canvas,{template,items,description:desc.value});
   if(box.open){attach(file);box.close();}
  }catch(error){status.textContent=error.message;}
  finally{busy=false;box.inert=false;}
 });
 restore(state());box.showModal();observer.observe(stage);size(1);
}
