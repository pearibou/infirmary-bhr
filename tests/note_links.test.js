import test from 'node:test';
import assert from 'node:assert/strict';
import {noteLinks} from '../note-links.js';
import {mergeDirectories,validateDirectory,editNote} from '../model.js';
import {validateDocument} from '../documents-model.js';
const date='2026-11-06T18:00:00Z',author={id:'user',name:'Test'};
const note={id:'quick',createdAt:date,text:'Legacy observation',authorId:author.id,authorName:author.name};
const directory=n=>({version:1,people:[{id:'p',name:'Test',info:'',updatedAt:date,notes:[n]}]});
const refs=[{id:'file-1',name:'A.pdf',mimeType:'application/pdf'}];
test('legacy quick notes keep IDs and history through attachment-only changes and repeated sync',()=>{
 const legacy=directory(note),before=structuredClone(legacy);
 const added=editNote(note,author,note.text);
 added.edits[0].attachments=refs;
 const changed=editNote(added,author,'New observation');
 assert.deepEqual(noteLinks(changed),refs);
 const synced=mergeDirectories(legacy,directory(changed));
 assert.deepEqual(mergeDirectories(synced,structuredClone(synced)),synced);
 const detached=editNote(changed,author,'New observation');
 detached.edits.at(-1).attachments=[];
 const next=mergeDirectories(synced,directory(detached)).people[0].notes[0];
 assert.deepEqual(noteLinks(next),[]);
 assert.deepEqual(next.edits[0].attachments,refs);
 assert.equal(next.id,note.id);assert.equal(next.text,note.text);
 assert.deepEqual(legacy,before);
 const conflict=structuredClone(changed);
 conflict.edits[0].attachments=[];
 assert.throws(()=>mergeDirectories(synced,directory(conflict)),/Conflicting/);
});
test('formal and quick references reject malformed IDs and duplicate links',()=>{
 const rich={...note,kind:'bhr-rich-note',version:1,html:'Note',noteAt:date,updatedAt:date};
 assert.equal(validateDocument(rich),rich);
 for(const attachments of [[...refs,...refs],[{...refs[0],id:'../invalid'}]]){
  assert.throws(()=>validateDirectory(directory({...note,attachments})));
  assert.throws(()=>validateDocument({...rich,attachments}));
 }
});
