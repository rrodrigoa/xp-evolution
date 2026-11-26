import test from 'node:test';import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';import {createAgentExperienceStore,createExperienceCapabilities} from './agentExperienceStore.js';
function fixture(){const db=new DatabaseSync(':memory:');db.exec(`CREATE TABLE ai_conversations(conversation_id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL);
CREATE TABLE ai_tool_calls(tool_call_id TEXT PRIMARY KEY,conversation_id TEXT,tool_name TEXT,status TEXT,error TEXT,result_json TEXT);`);
 db.prepare('INSERT INTO ai_conversations VALUES(?,?)').run('c1','p1');db.prepare('INSERT INTO ai_conversations VALUES(?,?)').run('c2','p2');
 db.prepare('INSERT INTO ai_tool_calls VALUES(?,?,?,?,?,?)').run('fail','c1','workspace.run','failed','CUDA: oom token=GHp_123456789abcdef',null);
 db.prepare('INSERT INTO ai_tool_calls VALUES(?,?,?,?,?,?)').run('fixed','c1','workspace.run','completed',null,JSON.stringify({exitCode:0,verified:true}));
 db.prepare('INSERT INTO ai_tool_calls VALUES(?,?,?,?,?,?)').run('other','c2','workspace.run','completed',null,JSON.stringify({verified:true}));
 return {db,store:createAgentExperienceStore({db})};}
test('experiences are per project and backed by actual receipts',()=>{
 const f=fixture();
 assert.throws(()=>f.store.capture('p1','other'),/not in this project/);
 const failure=f.store.capture('p1','fail');assert.equal(failure.kind,'failure');
 assert.equal(f.store.capture('p1','fail').id,failure.id);
 const fix=f.store.capture('p1','fail',{repairCallId:'fixed',resolution:'Use smaller model, test again'});
 assert.equal(fix.kind,'verified-repair');assert.equal(fix.evidence.length,2);
 assert.equal(f.store.search('p1','smaller').length,1);
 assert.equal(f.store.search('p2','smaller').length,0);
 assert.equal(f.store.list('p1').length,2);
 assert.equal(f.store.purge('p1'),2);assert.equal(f.store.list('p1').length,0);
 f.db.close();
});
test('read tool is restricted, recording requires write approval classification',()=>{
 const f=fixture();const tools=createExperienceCapabilities(f.store);assert.equal(tools[0].risk,'read');assert.equal(tools[1].risk,'write');
 assert.throws(()=>tools[0].execute({query:'old'},{}),/Project-bound/);
 assert.equal(tools[0].execute({query:'something'},{identity:{workspaceId:'p2'}}).results.length,0);f.db.close();
});
test('never treat successful unverified edit as verified behavior',()=>{
 const f=fixture();f.db.prepare('INSERT INTO ai_tool_calls VALUES(?,?,?,?,?,?)').run('edit','c1','workspace.edit','completed',null,JSON.stringify({path:'src/main.js'}));
 assert.throws(()=>f.store.capture('p1','edit'),/Only actual failures/);f.db.close();
});

test('a completed file edit cannot masquerade as repair verification',()=>{
 const f=fixture();f.db.prepare('INSERT INTO ai_tool_calls VALUES(?,?,?,?,?,?)').run('bare-write','c1','workspace.edit','completed',null,JSON.stringify({path:'src/run.js'}));
 assert.throws(()=>f.store.capture('p1','fail',{repairCallId:'bare-write'}),/needs a successful behavior-verification/);
 f.db.close();
});
