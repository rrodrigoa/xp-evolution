import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createConversationMemory, safeFtsQuery, redactMemoryText, estimateMemoryTokens, memoryBudget } from './conversationMemory.js';

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE ai_conversations(conversation_id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, title TEXT NOT NULL, archived INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT);
    CREATE TABLE ai_messages(message_id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL,sequence INTEGER,role TEXT,content TEXT,payload_json TEXT,created_at TEXT);
    CREATE TABLE ai_conversation_summaries(conversation_id TEXT PRIMARY KEY,through_sequence INTEGER,summary TEXT,updated_at TEXT);`);
  const addThread = (id, project, archive = false) => db.prepare('INSERT INTO ai_conversations VALUES(?,?,?, ?, ?, ?)').run(id, project, `Thread ${id}`, +archive, '2026-01-01','2026-01-02');
  const add = (id, cid, sequence, role, content, payload = null) => db.prepare('INSERT INTO ai_messages VALUES(?,?,?,?,?,?,?)')
    .run(id,cid,sequence,role,content,payload ? JSON.stringify(payload) : null,'2026-01-02');
  const memory = createConversationMemory({ db, now: () => '2026-01-02' });
  return { db, memory, addThread, add };
}

test('FTS escape forbids operators, truncated syntax and query injection', () => {
  assert.equal(safeFtsQuery('LangGraph OR 3.5 "foo*'), '"langgraph" OR "or" OR "foo"');
  assert.equal(safeFtsQuery('a b .'), '');
  assert.throws(() => safeFtsQuery('x'.repeat(241)), /240/);
});
test('secondary index redacts common API secrets', () => {
  const value = redactMemoryText('api_key=abcdef123456789 xyz ghp_' + 'x'.repeat(40) + ' bearer abcdefghijklmnop');
  assert.doesNotMatch(value, /abcdef|ghp_x|ijklmnop/);
});
test('same-project RAG results include source citations without disclosing cross-project', () => {
  const f = fixture();
  f.addThread('A','project-a'); f.addThread('B','project-b'); f.addThread('C','project-a');
  f.add('a1','A',1,'user','Fix the Kafka stream timeout in data ingestion');
  f.add('a2','A',2,'assistant','Fixed Kafka retry by reducing window size', {finalAnswer:true});
  f.add('b1','B',1,'user','Secret project data Kafka stream');
  f.add('c1','C',1,'user','Current Kafka task');
  assert.equal(f.memory.indexWorkspace('project-a').indexed,3);
  assert.equal(f.memory.indexWorkspace('project-b').indexed,1);
  const a = f.memory.search({workspaceId:'project-a',query:'Kafka',excludeConversationId:'C'});
  assert.ok(a.some(v => v.conversationId === 'A'));
  assert.ok(a.every(v => v.conversationId === 'A'));
  assert.ok(a.every(v => v.citation.includes('message:')));
  assert.throws(() => f.memory.openConversation({workspaceId:'project-a',conversationId:'B'}), /not found/);
  f.db.close();
});
test('archived threads are excluded unless operator opts in', () => {
  const f=fixture(); f.addThread('X','project-a',true); f.add('x1','X',1,'user','archived spectral pipeline');
  f.memory.indexWorkspace('project-a');
  assert.equal(f.memory.search({workspaceId:'project-a',query:'spectral'}).length,0);
  assert.throws(() => f.memory.openConversation({workspaceId:'project-a',conversationId:'X'}), /excluded/);
  f.memory.setSettings('project-a',{includeArchived:true});
  assert.equal(f.memory.search({workspaceId:'project-a',query:'spectral'}).length,1);
  f.db.close();
});
test('compaction is incremental, maintains source history, and is stable', async () => {
  const f=fixture(); f.addThread('A','project-a');
  for(let i=1;i<=24;i++)f.add(`a${i}`,'A',i,i%2?'user':'assistant',`Outcome ${i}: server migration plan with regression tests and complete acceptance ${'repeat '.repeat(40)}`,i%2?null:{finalAnswer:true});
  const first=await f.memory.compact({workspaceId:'project-a',conversationId:'A',force:true,keepMessages:4});
  assert.ok(first.compacted);assert.equal(first.throughSequence,20);
  assert.match(f.memory.getCheckpoint('project-a','A').summary,/server migration plan/);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM ai_messages').get().n,24);
  const repeat=await f.memory.compact({workspaceId:'project-a',conversationId:'A',force:true,keepMessages:4});
  assert.equal(repeat.compacted,false);
  f.add('a25','A',25,'user','Followup after tests');
  const update=await f.memory.compact({workspaceId:'project-a',conversationId:'A',force:true,keepMessages:4});
  assert.equal(update.throughSequence,21);
  f.db.close();
});
test('context contains recent chat + compacted summary + selective past threads and bounded budget', async () => {
  const f=fixture(); f.addThread('A','project-a');f.addThread('B','project-a');
  for(let i=1;i<=26;i++)f.add(`a${i}`,'A',i,i%2?'user':'assistant',`First repo changes and tests for Kafka ${'sample'.repeat(34)} ${i}`,i%2?null:{finalAnswer:true});
  f.add('b1','B',1,'user','Kafka flakiness root cause was missing retry backoff');
  await f.memory.compact({workspaceId:'project-a',conversationId:'A',force:true});
  const context=await f.memory.prepareContext({workspaceId:'project-a',conversationId:'A',request:'How do we handle Kafka retries?',profile:{numCtx:16384}});
  assert.ok(context.summary);
  assert.ok(context.recent.length > 0);
  assert.ok(context.recalled.some(x=>x.citation.includes('conversation:B')));
  assert.ok(context.usedTokens <= context.memoryCap);
  assert.ok(context.sources.every(x=>!x.includes('project-b')));
  f.db.close();
});
test('pins can be inserted, searched, removed and purged only within their project', () => {
  const f=fixture(); f.addThread('A','project-a');
  const note=f.memory.addPin('project-a',{title:'Build policy',content:'Always use integration tests for compaction'});
  assert.equal(f.memory.listPins('project-a').length,1);
  assert.equal(f.memory.search({workspaceId:'project-a',query:'compaction'}).length,1);
  assert.equal(f.memory.removePin('project-b',note.id),false);
  assert.equal(f.memory.listPins('project-a').length,1);
  f.memory.purgeWorkspace('project-a');
  assert.equal(f.memory.search({workspaceId:'project-a',query:'compaction'}).length,0);
  f.db.close();
});
test('memory disabled blocks indexing and retrieval; budget never exceeds chosen context window', async()=>{
  const f=fixture(); f.addThread('A','project-a'); f.add('a1','A',1,'user','Design a websocket service');
  f.memory.setSettings('project-a',{enabled:false});
  assert.equal(f.memory.indexWorkspace('project-a').indexed,0);
  assert.equal(f.memory.search({workspaceId:'project-a',query:'websocket'}).length,0);
  const context=await f.memory.prepareContext({workspaceId:'project-a',conversationId:'A'});
  assert.equal(context.disabled,true);
  const budget=memoryBudget({numCtx:2048},{maxOutputTokens:1536},{contextTokens:8192});
  assert.equal(budget.memoryCap,0);
  assert.ok(estimateMemoryTokens('hello')>0);
  f.db.close();
});
test('history.open filters tool messages and blocks retrieving a different project',()=>{
  const f=fixture();f.addThread('A','project-a');f.addThread('B','project-b');
  f.add('a1','A',1,'user','new user request');f.add('a2','A',2,'tool','Secret provider response');f.add('a3','A',3,'assistant','Working',{messageKind:'progress'});f.add('a4','A',4,'assistant','Final shipped',{finalAnswer:true});
  const opened=f.memory.openConversation({workspaceId:'project-a',conversationId:'A'});
  assert.equal(opened.messages.length,2);
  assert.ok(!JSON.stringify(opened).includes('Secret provider response'));
  assert.throws(()=>f.memory.openConversation({workspaceId:'project-b',conversationId:'A'}),/not found/);
  f.db.close();
});

test('memory disabled cannot open or enumerate primary conversations through history tools', () => {
  const f=fixture(); f.addThread('A','project-a'); f.add('a1','A',1,'user','A confidential previous decision');
  f.memory.setSettings('project-a',{enabled:false});
  assert.deepEqual(f.memory.listConversations('project-a'),[]);
  assert.throws(()=>f.memory.openConversation({workspaceId:'project-a',conversationId:'A'}),/disabled/);
  f.db.close();
});
test('repeated identical user requests remain as history, and pin metrics are not messages',async()=>{
  const f=fixture(); f.addThread('A','project-a');
  f.add('a1','A',1,'user','Review the failing test');
  f.add('a2','A',2,'assistant','Earlier analysis',{finalAnswer:true});
  f.add('a3','A',3,'user','Review the failing test');
  f.memory.addPin('project-a',{title:'Test process',content:'Always run the regression suite'});
  const context=await f.memory.prepareContext({workspaceId:'project-a',conversationId:'A',request:'Review the failing test',profile:{numCtx:16384}});
  assert.ok(context.recent.some(item=>item.citation.endsWith('/message:a1')));
  assert.ok(!context.recent.some(item=>item.citation.endsWith('/message:a3')));
  assert.equal(f.memory.stats('project-a').indexedMessages,3);
  f.db.close();
});

test('deleting a project clears its secondary index, checkpoint and memory settings', async()=>{
  const f=fixture();f.addThread('A','project-a');
  for(let i=1;i<=10;i++)f.add(`a${i}`,'A',i,'user','Project root decisions '+('history '.repeat(20)));
  f.memory.setSettings('project-a',{includeArchived:true,contextTokens:4000});
  f.memory.indexWorkspace('project-a');
  f.memory.addPin('project-a',{title:'Root',content:'Approved local root policy'});
  await f.memory.compact({workspaceId:'project-a',conversationId:'A',force:true,keepMessages:2});
  assert.ok(f.memory.getCheckpoint('project-a','A'));
  f.memory.forgetProject('project-a');
  assert.equal(f.memory.stats('project-a').indexedMessages,0);
  assert.equal(f.memory.stats('project-a').pins,0);
  assert.equal(f.memory.getCheckpoint('project-a','A'),null);
  assert.deepEqual(f.memory.getSettings('project-a').contextTokens,2600);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM ai_messages').get().n,10);
  f.db.close();
});
