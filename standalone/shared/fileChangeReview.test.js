import test from 'node:test';
import assert from 'node:assert/strict';
import { diffText, isFileChange, presentFileChange, summarizeChanges, reviewReference, MAX_RENDER_SOURCE_BYTES } from './fileChangeReview.js';

const call = (overrides = {}) => ({ id:'tool-42',name:'workspace.edit',status:'completed',risk:'write',expectedRevision:'sha',
  arguments:{operation:'write',path:'src/engine.ts',contents:'one\nTWO\nthree\n'},
  preview:{summary:'write src/engine.ts',before:'one\ntwo\nthree\n',after:'one\nTWO\nthree\n'}, ...overrides });

test('actual modified line numbers are paired old/new', () => {
  const result = diffText('one\ntwo\nthree\n', 'one\nTWO\nthree\n');
  assert.equal(result.available,true);assert.equal(result.additions,1);assert.equal(result.deletions,1);
  assert.deepEqual(result.hunks[0].rows.filter(x=>x.kind!=='context'),[
    {kind:'remove',text:'two',oldLine:2,newLine:null},
    {kind:'add',text:'TWO',oldLine:null,newLine:2}]);
});
test('new file counts first line at 1, not phantom blank', () => {
  const result=diffText('', 'first\nsecond\n');
  assert.equal(result.additions,2);assert.equal(result.deletions,0);
  assert.deepEqual(result.hunks[0].rows.filter(x=>x.kind==='add').map(x=>x.newLine),[1,2]);
});
test('deleting a file shows removed lines',()=>{
  const result=diffText('old\nline\n','');assert.equal(result.additions,0);assert.equal(result.deletions,2);
});
test('single trailing newline does not create a phantom diff',()=>{
  const result=diffText('a\n','a\n');assert.equal(result.unchanged,true);assert.deepEqual(result.hunks,[]);
});
test('CRLF and LF normalize in the display',()=>{
  const result=diffText('a\r\nb\r\n','a\nb\n');assert.equal(result.crlfChanged,true);assert.equal(result.unchanged,false);
});
test('multiple distant replacements have independent hunks',()=>{
  const old=Array.from({length:60},(_,i)=>`line ${i+1}`).join('\n');
  const next=old.replace('line 4','new line 4').replace('line 55','new line 55');
  assert.equal(diffText(old,next).hunks.length,2);
});
test('unicode content renders without throwing',()=>{
  const result=diffText('Café\n','Café à 💜\n');assert.equal(result.additions,1);
});
test('binary content refused',()=>assert.equal(diffText('hello\0','hi').available,false));
test('large source refused to protect browser memory',()=>assert.equal(diffText('a'.repeat(MAX_RENDER_SOURCE_BYTES+1),'B').available,false));
test('very large diff uses a bounded fallback',()=>{
  const old=Array.from({length:800},(_,i)=>`old-${i}`).join('\n');
  const next=Array.from({length:800},(_,i)=>`new-${i}`).join('\n');
  const result=diffText(old,next,{maxRows:70});assert.equal(result.coarse,true);assert.equal(result.truncated,true);
  assert.ok(result.hunks[0].rows.length<=70);
});
test('change status comes only from persisted row',()=>{
  assert.equal(presentFileChange(call({status:'pending'})).status,'proposed');
  assert.equal(presentFileChange(call({status:'completed'})).status,'applied');
  assert.equal(presentFileChange(call({status:'failed'})).status,'failed');
});
test('writing tool has filename, real hunks and revision flag',()=>{
  const r=presentFileChange(call());assert.equal(r.path,'src/engine.ts');assert.equal(r.diff.additions,1);assert.equal(r.revision,'Revision bound');
});
test('new file null before becomes empty file',()=>{
  const r=presentFileChange(call({preview:{before:null,after:'NEW\n'},arguments:{operation:'write',path:'src/new.ts',contents:'NEW\n'}}));
  assert.equal(r.diff.additions,1);
});
test('patch without full saved snapshot does not invent absolute lines',()=>{
  const r=presentFileChange(call({name:'workspace.patch',arguments:{path:'src/a.ts'},preview:{hunks:[{find:'x',replace:'y'}]}}));
  assert.equal(r.diff.available,false);assert.equal(r.partialHunks.length,1);
});
test('non editing tools omitted',()=>assert.equal(presentFileChange(call({name:'workspace.grep'})),null));
test('mkdir has no fake line count',()=>assert.equal(presentFileChange(call({arguments:{operation:'mkdir',path:'src/new'}})).diff.available,false));
test('total counts only applied edits, not pending approval',()=>{
  const x=summarizeChanges([call(),call({id:'tool-43',status:'pending'}),call({id:'tool-44',status:'failed'})]);
  assert.equal(x.files,1);assert.equal(x.applied,1);assert.equal(x.pending,1);assert.equal(x.failed,1);
  assert.equal(x.additions,1);assert.equal(x.deletions,1);
});
test('review comment is a text draft and never a tool invocation',()=>{
  const note=reviewReference(presentFileChange(call()),'Please add a regression test.',{newLine:2});
  assert.match(note,/src\/engine.ts new:2/);assert.match(note,/tool tool-42/);assert.match(note,/regression test/);
});
test('display limits requested comment to 2000 characters',()=>{
  const note=reviewReference(presentFileChange(call()),'z'.repeat(4000));assert.ok(note.length<2100);
});
test('diff rendering is stable with repeated lines',()=>{
  const r=diffText('x\nx\na\nx\n','x\na\nx\n');assert.equal(r.deletions,1);
});
test('no snapshots returns unavailable not zero changed lines',()=>{
  const r=presentFileChange(call({preview:{summary:'write src/engine.ts'},arguments:{operation:'delete',path:'src/engine.ts'}}));
  assert.equal(r.diff.available,false);
});

test('final newline change is surfaced and never called unchanged',()=>{const r=diffText('a','a\n');assert.equal(r.newlineChanged,true);assert.equal(r.unchanged,false);});
test('CRLF-only conversion is explicit metadata',()=>{const r=diffText('a\r\n','a\n');assert.equal(r.crlfChanged,true);assert.equal(r.unchanged,false);});

test('incomplete conversation counts are flagged explicitly',()=>{const x=summarizeChanges([call(),call({id:'tool-45',name:'workspace.patch',arguments:{path:'src/file'},preview:{hunks:[{find:'a',replace:'b'}]}})]);assert.equal(x.incompleteCounts,true);});
