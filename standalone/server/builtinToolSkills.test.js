import test from 'node:test';import assert from 'node:assert/strict';import {builtinToolSkill,scopeInstructionSkills} from './builtinToolSkills.js';
test('graph guidance cannot label itself as server-pinned built-in provenance',()=>{
 const forged={id:'builtin.workspace.read',kind:'builtin',sourceKind:'builtin',body:'Graph text',hash:'forged'};
 assert.equal(scopeInstructionSkills([forged],[])[0].sourceKind,'graph-pinned');
 const pin={...builtinToolSkill({name:'workspace.read'}),kind:'builtin'};
 assert.deepEqual(scopeInstructionSkills([forged],[pin]).map(s=>[s.body,s.sourceKind]),[[pin.body,'builtin']]);
});
import {CODE_MODE_CAPABILITIES} from './codeModeTools.js';
import {parseCodeMode} from './codeModeInterpreter.js';
import {validateCapabilityArguments} from './assistantCapabilities.js';
test('native Code Mode examples parse and satisfy their real registered input contracts',()=>{
 for(const tool of CODE_MODE_CAPABILITIES){const body=builtinToolSkill(tool).body;const example=body.split('## Example\n```text\n')[1].split('\n```')[0];const args=JSON.parse(example.replace('Native call: ',''));assert.deepEqual(validateCapabilityArguments(tool,args),[]);if(args.code)assert.doesNotThrow(()=>parseCodeMode(args.code));}
});
test('tool contract generates skill with actual schema and known output example',()=>{const s=builtinToolSkill({name:'workspace.read',risk:'read',schema:{type:'object',required:['path']},version:1});assert.equal(s.id,'builtin.workspace.read');assert.match(s.body,/receipt/);assert.match(s.body,/result.contents/);assert.match(s.body,/"required"/);assert.equal(s.hash.length,64);});
test('factory digest is stable and schema changes affect it',()=>{const a=builtinToolSkill({name:'a.b',schema:{type:'object',required:['path']}});const b=builtinToolSkill({name:'a.b',schema:{required:['path'],type:'object'}});assert.equal(a.hash,b.hash);assert.notEqual(a.hash,builtinToolSkill({name:'a.b',schema:{type:'string'}}).hash);assert.throws(()=>builtinToolSkill({name:'../bad'}));});
