import test from 'node:test';
import assert from 'node:assert/strict';
import {original,transform,straighten,rectify,render} from '../image-transform.js';

function pixels(width,height){
 return {width,height,data:new Uint8ClampedArray(width*height*4)};
}
function sample(source,state){
 const {width,height}=straighten(state);
 return render(source,pixels(width,height),state);
}
test('rotation and flips preserve pixels, dimensions and original state',()=>{
 const s=original(3,2),src=pixels(3,2);
 for(let i=0;i<6;i++)src.data.set([i,2,3,255],i*4);
 const values=state=>[...sample(src,state).data.filter((_,i)=>i%4===0)];
 assert.deepEqual(values(transform(s,'right')),[3,0,4,1,5,2]);
 assert.deepEqual(values(transform(s,'left')),[2,5,1,4,0,3]);
 assert.deepEqual(values(transform(s,'horizontal')),[2,1,0,5,4,3]);
 assert.deepEqual(values(transform(s,'vertical')),[3,4,5,0,1,2]);
 assert.deepEqual(values(s),[0,1,2,3,4,5]);
 assert.deepEqual(s,original(3,2));
});
test('perspective maps all four corners, rejects crossed or collapsed edges',()=>{
 const s=original(800,600),quad=[[.15,.1],[.9,.05],[.75,.8],[.25,.9]];
 const {matrix:m}=rectify(s,quad);
 [[0,0],[1,0],[1,1],[0,1]].forEach(([x,y],i)=>{
  const z=m[6]*x+m[7]*y+m[8];
  assert.ok(Math.abs((m[0]*x+m[1]*y+m[2])/z-quad[i][0])<1e-9);
  assert.ok(Math.abs((m[3]*x+m[4]*y+m[5])/z-quad[i][1])<1e-9);
 });
 assert.throws(()=>rectify(s,[quad[0],quad[2],quad[1],quad[3]]));
 assert.throws(()=>rectify(s,[quad[0],quad[1],quad[1],quad[3]]));
});
test('straightening a cropped image keeps the corners clear even after a flip',()=>{
 const src=pixels(20,20);src.data.fill(255);
 const crop=rectify(original(20,20),[[.25,.25],[.75,.25],[.75,.75],[.25,.75]]);
 assert.equal(crop.width,10);
 const out=sample(src,transform({...crop,tilt:45},'vertical'));
 assert.equal(out.data[3],0);
 assert.equal(out.data.at(-1),0);
 assert.equal(out.data[4*(out.width*7+7)+3],255);
});
test('tone controls preserve transparency and grayscale matches channels',()=>{
 const src=pixels(1,1);src.data.set([255,0,0,128]);
 const gray={...original(1,1),gray:true};
 assert.deepEqual([...sample(src,gray).data],[54,54,54,128]);
 assert.deepEqual([...sample(src,{...gray,brightness:20}).data],[105,105,105,128]);
 assert.deepEqual([...sample(src,{...gray,contrast:50}).data],[0,0,0,128]);
});
