// Only immutable Drive references belong in a note. Draft File objects stay in memory.
export function validateLinks(value){
 if(value===undefined)return;
 if(!Array.isArray(value)||value.some(f=>!f||typeof f.id!=='string'||!/^[-\w]+$/.test(f.id)||typeof f.name!=='string'||!f.name||typeof f.mimeType!=='string')||
  new Set(value.map(f=>f.id)).size!==value.length)throw Error('Invalid note attachments. The note was not changed.');
}
export function noteLinks(note){
 return note.edits?.findLast(edit=>edit.attachments!==undefined)?.attachments??note.attachments??[];
}
export function sameLinks(a,b){
 return JSON.stringify(a?.map(({id,name,mimeType})=>[id,name,mimeType]))===JSON.stringify(b?.map(({id,name,mimeType})=>[id,name,mimeType]));
}
