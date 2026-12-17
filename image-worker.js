import {render} from './image-transform.js?v=0.31.56';
self.onmessage=({data:{source,state}})=>{
 const pixels=render(source,new ImageData(state.width,state.height),state);
 self.postMessage(pixels,[pixels.data.buffer]);
};
