// Schematic clinical landmarks. Each drawing uses a 200 × 440 local box.
// Orientation labels always refer to the patient's anatomy.
const front=['Anterior','Posterior'],profiles=['Left profile','Right profile'];
const limb=['Anterior','Posterior','Medial','Lateral'];
const paired=(names,views)=>Object.fromEntries(names.flatMap(name=>['Left','Right'].map(side=>[side+' '+name,views])));
export const templates={
 General:{'Blank (freehand)':[],'Whole body':['Left profile',...front,'Right profile'],'Head and neck':[...front,...profiles],Face:['Frontal',...profiles],Scalp:['Superior','Posterior',...profiles]},
 'Upper extremities':{...paired(['arm','elbow'],limb),...paired(['shoulder'],[...front,'Lateral']),...paired(['hand'],['Palmar','Dorsal'])},
 Trunk:{Torso:[...front,...profiles],Chest:['Anterior',...profiles],Abdomen:['Anterior',...profiles],Back:['Posterior'],'Pelvis and groin':front,'Sacral region':['Posterior']},
 'Lower extremities':{...paired(['leg','knee'],limb),...paired(['ankle'],['Medial','Lateral']),...paired(['foot'],['Dorsal','Plantar','Medial','Lateral']),...paired(['heel'],['Posterior','Plantar','Lateral'])},
 Detail:{...paired(['eye'],['External','Iris']),...paired(['ear'],['External']),Mouth:['Open'],Teeth:['Upper arch','Lower arch']}
};
export const views=Object.assign({},...Object.values(templates));
function figure(c,name,view,panelWidth){
 const back=view==='Posterior',side=view.includes('profile')||['Medial','Lateral'].includes(view);
 const part=name.replace(/^(Left|Right) /,'');
 const path=d=>c.stroke(new Path2D(d));
 function oval(x,y,w,h){c.beginPath();c.ellipse(x,y,w,h,0,0,Math.PI*2);c.stroke();}
 function flip(){c.translate(200,0);c.scale(-1,1);}
 function both(draw){c.save();draw();flip();draw();c.restore();}
 function fit(x,y,w,h){
  const s=Math.min((panelWidth-32)/1.1/w,426/h);
  c.translate(100,220);c.scale(s,s);c.translate(-x-w/2,-y-h/2);c.lineWidth/=s;
 }
 if(view==='Right profile'||(name.startsWith('Right ')!== (view==='Medial')))flip();
 if(part==='Whole body'){
  if(side){
   path('M85 51 L74 53 Q70 53 70 40 L66 36 L70 30 Q70 4 93 5 C118 5 122 26 110 48 L110 66 Q134 95 114 157 Q150 171 121 226 L111 301 Q125 337 108 373 L108 406 Q112 418 105 418 L54 418 Q48 413 66 409 L91 396 L89 364 Q82 343 90 316 L87 273 Q74 235 71 199 L66 174 Q58 116 62 104 L64 99 Q69 89 89 73Z');
   path('M99 33 Q112 25 102 43 L95 47 M106 111 Q113 137 104 165 L77 215 L73 237 Q67 254 58 233 L58 222 L66 210 L88 154 L85 111 M62 114 Q70 119 75 114 M72 155 L76 168 M87 305 L91 311');
   return;
  }
  both(()=>{
   path('M100 5 Q80 5 81 28 Q76 32 84 43 L88 51 L87 64 Q77 74 60 77 C40 79 43 105 41 118 Q32 157 40 194 L44 216 L42 236 Q44 254 56 250 L60 243 L54 223 L51 215 L60 173 L60 159 L64 125 Q73 145 67 171 C57 210 61 237 73 285 Q77 305 72 324 Q69 342 85 395 L84 404 L72 416 Q73 419 97 418 L99 405 L96 382 Q100 339 94 323 Q97 310 94 290 L100 226');
   path('M65 105 Q65 118 64 125 M68 173L76 177 M88 64L90 70 M85 312L89 317');
   if(back)path('M72 215Q76 224 85 225 M93 94V101 M89 287L85 298 M82 357L86 384');
   else path('M72 191L80 200 M88 51Q91 56 100 56 M65 111 Q78 128 95 116 M90 209Q96 226 100 226');
  });
  if(!back)path('M97 84Q100 87 103 84');
 }else if(['Head and neck','Face','Scalp'].includes(part)){
  fit(4,40,192,part==='Head and neck'?310:234);
  if(view==='Superior'){oval(100,155,79,101);path('M84 56L100 43L116 56');both(()=>oval(15,170,6,22));return;}
  if(side){
   path('M42 148 Q32 57 114 60 Q212 70 153 200 L146 221 L149 259 M42 148 L22 178 L43 182 L40 201 L46 207 Q40 238 91 226 L94 256 M42 149l21 -4 M41 199h20');oval(122,165,10,18);
   if(part==='Head and neck')path('M94 256L84 310L15 337 M149 259L167 321L190 332');
  }else{
   path('M24 148 Q17 57 100 56 Q183 57 176 148 Q170 225 126 251 Q100 271 74 251 Q30 225 24 148Z');
   both(()=>{oval(20,172,9,21);if(!back){oval(67,150,17,6);path('M46 134Q69 123 84 136');}
    if(part==='Head and neck')path('M64 245L57 302L8 326');});
   if(!back)path('M99 151 L88 186 Q100 194 111 186 M77 211 Q100 221 123 211');
  }
 }else if(['Torso','Chest','Abdomen','Back','Pelvis and groin','Sacral region'].includes(part)){
  const pelvis=part==='Pelvis and groin'||part==='Sacral region';
  if(part==='Chest')fit(4,10,192,129);
  else if(part==='Abdomen')fit(25,120,150,133);
  else if(pelvis)fit(16,207,168,127);
  else fit(2,10,196,318);
  if(side){
   path('M76 16L80 44 Q36 81 52 135 Q32 208 58 245 L57 324 M132 16 Q122 52 151 74 Q140 155 150 219 Q186 241 143 318');
   if(part!=='Chest')path('M58 245 Q106 288 151 253');
  }else{
   both(()=>{
    if(!pelvis)path('M76 12 L71 41 Q8 52 7 70 L6 116 M26 70 Q27 119 42 162 Q46 196 30 221');
    if(part!=='Chest')path('M30 221 Q13 250 29 326 M91 326 L100 274');
    if(pelvis)path('M36 207 L30 221');
    if(back){
     if(!pelvis)path('M33 75 Q72 61 83 85 L62 132Z');
     path('M28 269 Q76 298 100 265');
    }else{
     if(!pelvis&&part!=='Abdomen')path('M32 95 Q61 126 94 106 M38 57L93 68');
     path('M30 221 Q82 244 100 274');
    }
   });
   if(back)path(pelvis?'M100 216V265':'M100 53V265');
   else if(part!=='Chest')oval(100,183,4,5);
  }
 }else if(part==='hand'){
  fit(3,35,191,348);
  if(view==='Palmar')flip();
  path('M66 378L62 319 Q50 286 27 248 L8 207 Q16 181 53 236 L37 96 Q47 67 60 92 L78 196 L77 55 Q89 34 100 57 L105 194 L117 77 Q128 59 137 81 L131 205 L163 127 Q181 110 183 136 L162 233 Q160 282 137 319 L139 378 M62 319Q103 329 137 319');
  if(view==='Palmar')path('M57 222 Q94 248 86 293 M74 217Q106 238 151 220');
  else path('M76 232L87 303 M106 220V303 M138 232L121 303');
 }else if(['arm','elbow','shoulder'].includes(part)){
  if(part==='shoulder')fit(20,12,160,116);
  else if(part==='elbow')fit(42,112,116,142);
  else fit(36,12,128,414);
  if(part==='shoulder'&&side){path('M35 75Q63 33 114 44Q163 59 146 118 M61 122Q56 56 106 60Q144 66 128 121');return;}
  if(part==='shoulder'&&back){path('M26 18L36 47Q181 42 151 123 M101 122L91 91 M32 67Q55 54 90 72L52 110Z');return;}
  if(part==='shoulder'){path('M26 18L36 47Q181 42 151 123 M101 122L91 91 M42 63Q92 75 117 59');return;}
  path('M58 84 Q48 19 104 19 Q155 19 135 96 L121 175 Q137 204 112 332 L130 382 L119 408 L84 411 L72 372 L78 331 Q52 213 71 174Z M78 331L112 332');
  if(side)path('M114 114 Q99 172 122 176 Q103 186 105 226 M77 173L89 171');else if(back)oval(98,181,18,18);else path('M71 174Q90 185 121 175');
 }else if(['leg','knee','ankle'].includes(part)){
  if(part==='knee')fit(44,130,112,134);
  if(part==='ankle')fit(26,316,142,122);
  if(side)path('M57 10 Q43 80 71 166 Q51 196 76 218 L85 366 L29 406 Q24 426 137 415 L134 374 Q123 340 137 286 Q149 243 120 206 Q163 32 134 10 M80 369Q105 353 134 374');
  else path('M47 13 Q30 80 71 177 L68 202 Q47 264 84 365 L64 409 Q92 434 136 409 L116 365 Q153 261 132 202 L129 177 Q170 80 153 13 M84 365Q100 355 116 365');
  if(part!=='ankle'&&back)path('M70 181Q100 210 128 181');else if(part!=='ankle')oval(side?80:100,189,16,22);
  if(side)oval(108,371,10,11);
 }else if(part==='foot'||part==='heel'){
  if(side){
   fit(5,120,190,160);path('M102 120 Q109 203 16 238 Q-4 268 61 259 Q100 243 134 261 Q199 276 164 204 L156 120');oval(137,201,12,13);
  }else if(part==='heel'&&view==='Plantar'){
   fit(34,172,133,213);path('M38 172 Q68 240 53 320 Q48 399 111 383 Q161 374 145 289 Q139 239 162 172');oval(100,327,33,35);
  }else if(part==='heel'){
   fit(33,90,134,237);path('M63 94 Q78 159 45 210 Q22 309 100 319 Q178 309 155 210 Q122 159 137 94');oval(100,255,45,49);
  }else{
   if(view==='Dorsal')flip();
   fit(16,48,168,347);
   path('M38 120 Q14 154 46 211 Q68 240 53 320 Q48 399 111 383 Q161 374 145 289 Q139 239 173 155 Q179 132 165 120 Q107 83 38 120Z');
   for(let i=0;i<5;i++)oval(43+i*31,80+i*6,19-i*2,26-i*3);
   if(view==='Plantar')oval(100,327,33,35);
  }
 }else if(part==='eye'){
  if(view==='External')path('M9 220Q94 139 191 220Q100 300 9 220Z M24 192Q89 138 174 190');
  const r=view==='External'?35:85;oval(100,220,r,r);oval(100,220,r*.4,r*.4);
 }else if(part==='ear'){
  fit(30,70,140,260);path('M48 247 C-7 45 195 32 162 171 Q141 219 126 284 Q69 364 48 247Z M63 190 Q54 83 131 124 Q160 150 105 204 Q77 220 97 264');oval(76,219,15,21);
 }else if(part==='Mouth'){
  oval(100,220,90,64);oval(100,220,75,48);path('M34 196Q100 218 166 196 M39 248Q100 202 161 248');
 }else{
  fit(10,125,180,190);
  // Universal permanent dentition, patient right on viewer left.
  // Keep the original oval positions so copied annotations stay aligned.
  const upper=view==='Upper arch';
  c.fillStyle='#65727a';c.font='7px sans-serif';c.textBaseline='middle';
  for(const right of [true,false])for(let i=0;i<8;i++){
   const a=(i+.5)*Math.PI/16,dx=(right?-1:1)*Math.sin(a),dy=Math.cos(a);
   const y=upper?293:147,sign=upper?-1:1;
   oval(100+74*dx,y+sign*150*dy,7+i*.5,8+i*.65);
   const number=upper?(right?8-i:9+i):(right?25+i:24-i);
   c.fillText(String(number),100+92*dx,y+sign*168*dy);
  }
 }
}
export function anatomy(c,name){
 const panels=views[name],width=960/panels.length;
 panels.forEach((view,i)=>{
  c.save();c.translate(width*i,0);
  c.fillStyle='#526069';c.font='bold 19px sans-serif';c.textAlign='center';
  const armLabel=['Ventral (Anterior)','Dorsal (Posterior)'][i];
  const label=name==='Whole body'?['LEFT','FRONT','BACK','RIGHT'][i]:name.endsWith(' arm')&&armLabel?armLabel:view;
  c.fillText(label,width/2,581);
  const paired=/^(Left|Right) /.test(name);
  if(paired)c.fillText(name.split(' ')[0],width/2,33);
  else if(!view.includes('profile')){
   const rear=view==='Posterior';
   c.fillText(rear?'L':'R',28,33);c.fillText(rear?'R':'L',width-28,33);
  }
  c.beginPath();c.rect(0,52,width,497);c.clip();c.translate(width/2-110,60);c.scale(1.1,1.1);
  c.strokeStyle='#abb4b8';c.lineWidth=2.2;c.lineJoin='round';
  figure(c,name,view,width);c.restore();
 });
}
