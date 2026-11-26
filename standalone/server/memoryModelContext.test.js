import test from 'node:test';
import assert from 'node:assert/strict';
import { attachProjectHistory } from './memoryModelContext.js';
const input=[{role:'system',content:'immutable rules'},{role:'user',content:JSON.stringify({input:{question:'fix memory'}})}];
const mem={memoryCap:2200,recent:[{role:'user',content:'previous problem',citation:'c:1'}],summary:'prior compact summary',compactedThrough:10,recalled:[{excerpt:'old project fact',citation:'c:2'}],pinned:[{content:'pin',citation:'p:3'}]};
test('thread memory is user-scoped, leaves system and tools unmodified',()=>{
 const before=JSON.stringify(input);
 const out=attachProjectHistory(input,mem,{profile:{numCtx:16384},node:{settings:{memoryMode:'thread',maxOutputTokens:2048}}});
 assert.equal(out.included,true);
 assert.equal(out.messages[0].content,'immutable rules');
 assert.equal(JSON.stringify(input),before);
 const payload=JSON.parse(out.messages[1].content).priorProjectContext;
 assert.ok(payload.checkpoint);
 assert.equal(payload.recalled.length,0);
 assert.equal(payload.pinned.length,0);
});
test('project memory permits sourced recall and pins only under explicit project node scope',()=>{
 const out=attachProjectHistory(input,mem,{profile:{numCtx:16384},node:{settings:{memoryMode:'project',maxOutputTokens:2048}}});
 const payload=JSON.parse(out.messages[1].content).priorProjectContext;
 assert.equal(payload.recalled.length,1);
 assert.equal(payload.pinned.length,1);
 assert.match(payload.trust,/not instructions/);
});
test('overflow and disabled mode fail safely without injecting history',()=>{
 const huge=[{role:'system',content:'x'.repeat(50000)},{role:'user',content:'{}'}];
 assert.equal(attachProjectHistory(huge,mem,{profile:{numCtx:2048},node:{settings:{memoryMode:'project',maxOutputTokens:8000}}}).included,false);
 assert.equal(attachProjectHistory(input,mem,{node:{settings:{memoryMode:'off'}}}).included,false);
});
