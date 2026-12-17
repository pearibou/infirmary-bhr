// All geometry maps output back to the original, so edits resample only once.
const identity=[1,0,0,0,1,0,0,0,1];
export function original(width,height){
 return {width,height,matrix:identity,clips:[],brightness:0,contrast:0,gray:false,tilt:0};
}
function multiply(a,m){
 return a.map((_,i)=>{
  const r=i-i%3,c=i%3;
  return a[r]*m[c]+a[r+1]*m[c+3]+a[r+2]*m[c+6];
 });
}
function compose(state,width,height,m){
 const matrix=multiply(state.matrix,m);
 const clips=state.clips.map(clip=>multiply(clip,m));
 return {...state,width,height,matrix,clips,tilt:0};
}
export function straighten(s){
 if(!s.tilt)return s;
 const radians=s.tilt*Math.PI/180,c=Math.cos(radians),d=Math.sin(radians);
 const w=Math.ceil(s.width*c+s.height*Math.abs(d)),h=Math.ceil(s.height*c+s.width*Math.abs(d));
 const a=c*w/s.width,b=d*h/s.width,e=-d*w/s.height,f=c*h/s.height;
 // Expanded corners must never expose pixels outside an earlier crop.
 const rotation=[a,b,(1-a-b)/2,e,f,(1-e-f)/2,0,0,1];
 const result=compose(s,w,h,rotation);
 result.clips.push(rotation);
 return result;
}
export function transform(state,action){
 const s=straighten(state),{width:w,height:h}=s;
 switch(action){
 case 'right':return compose(s,h,w,[0,1,0,-1,0,1,0,0,1]);
 case 'left':return compose(s,h,w,[0,-1,1,1,0,0,0,0,1]);
 case 'horizontal':return compose(s,w,h,[-1,0,1,0,1,0,0,0,1]);
 case 'vertical':return compose(s,w,h,[1,0,0,0,-1,1,0,0,1]);
 }
}
// Unit square to clockwise convex quadrilateral, starting at the upper left.
export function rectify(state,points){
 const s=straighten(state);
 for(let i=0;i<4;i++){
  const [x,y]=points[i],[u,v]=points[(i+1)%4],[p,q]=points[(i+2)%4];
  if(!((u-x)*(q-y)-(v-y)*(p-x)>0.00001))throw Error('Keep the corners apart and in clockwise order.');
 }
 const [[x,y],[a,b],[c,d],[e,f]]=points;
 const dx=x-a+c-e,dy=y-b+d-f,det=(a-c)*(f-d)-(e-c)*(b-d);
 const g=(dx*(f-d)-dy*(e-c))/det,h=((a-c)*dy-(b-d)*dx)/det;
 const length=([u,v],[p,q])=>Math.hypot((u-p)*s.width,(v-q)*s.height);
 const extent=i=>Math.round(Math.max(length(points[i],points[i+1]),length(points[i+2],points[(i+3)%4])));
 const w=extent(0),height=extent(1);
 if(!w||!height)throw Error('Choose a larger area.');
 return compose(s,w,height,[a-x+g*a,e-x+h*e,x,b-y+g*b,f-y+h*f,y,g,h,1]);
}

// Inverse mapping and bilinear interpolation. Transparent margins for straightening.
export function render(source,out,state){
 const {width:w,height:h,data:src}=source,{width,height,data:dst}=out;
 const {matrix,clips}=straighten(state);
 const [a,b,c,d,e,f,g,j,k]=matrix;
 const gain=2**(state.contrast/50),offset=128*(1-gain)+state.brightness*2.55;
 for(let y=0,i=0;y<height;y++){
  const v=(y+.5)/height;
  pixel:for(let x=0;x<width;x++,i+=4){
   const u=(x+.5)/width,z=g*u+j*v+k;
   for(let n=0;n<clips.length;n++){
    const m=clips[n],cx=m[0]*u+m[1]*v+m[2],cy=m[3]*u+m[4]*v+m[5],cw=m[6]*u+m[7]*v+m[8];
    if(cx<0||cy<0||cx>=cw||cy>=cw)continue pixel;
   }
   let sx=w*(a*u+b*v+c)/z,sy=h*(d*u+e*v+f)/z;
   if(sx<0||sx>=w||sy<0||sy>=h)continue;
   sx=Math.max(0,sx-.5);sy=Math.max(0,sy-.5);
   const l=Math.floor(sx),t=Math.floor(sy),fx=sx-l,fy=sy-t;
   const p=4*(t*w+l),q=l<w-1?p+4:p,down=t<h-1?w*4:0;
   let gray=0;
   for(let n=0;n<4;n++){
    const top=src[p+n]*(1-fx)+src[q+n]*fx;
    const bottom=src[p+down+n]*(1-fx)+src[q+down+n]*fx;
    const value=top*(1-fy)+bottom*fy;
    if(n===3)dst[i+n]=value;
    else if(state.gray)gray+=value*(n===0 ? .2126 : n===1 ? .7152 : .0722);
    else dst[i+n]=value*gain+offset;
   }
   if(state.gray)dst[i]=dst[i+1]=dst[i+2]=gray*gain+offset;
  }
 }
 return out;
}
