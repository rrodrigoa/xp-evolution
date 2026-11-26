import test from 'node:test';import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createGraphEvolutionService} from './graphEvolutionService.js';
import {safeMutation,compareScenarioResults} from '../shared/graphEvolution.js';
const base=()=>({schemaVersion:5,name:'coding',maxSteps:120,nodes:[
 {id:'start',handler:'start',operationVersion:2,label:'Start',position:{x:0,y:0},settings:{input:{path:'entry'}}},
 {id:'reason',handler:'llm',operationVersion:2,label:'Code',position:{x:200,y:0},settings:{input:{path:'payload'},systemPrompt:'Implement with evidence.',toolNames:['workspace.read'],maxModelCalls:10,maxRepeatedCalls:3,approvalRisks:[]}},
 {id:'verify',handler:'llm',operationVersion:2,label:'Verify',position:{x:400,y:0},settings:{input:{path:'payload'},systemPrompt:'Verify behavior.',toolNames:[],maxModelCalls:10,maxRepeatedCalls:3}},
 {id:'end',handler:'end',operationVersion:2,label:'End',position:{x:600,y:0},settings:{input:{path:'payload'}}}],
 edges:[{id:'begin',source:'start',target:'reason',name:'Begin'},{id:'next',source:'reason',target:'verify',name:'Next',kind:'success'},{id:'finish',source:'verify',target:'end',name:'Finish',kind:'success'}],resources:{skills:[]}});
const check=d=>d.nodes.some(n=>n.id==='reviewer')?[]:[];
test('retune creates clone, does not change tools or original graph',()=>{
 const original=base();const c=safeMutation(original,{kind:'retune_prompt',nodeId:'reason',systemPrompt:'Try a new recovery route.'},{validate:check});
 assert.equal(original.nodes[1].settings.systemPrompt,'Implement with evidence.');
 assert.equal(c.definition.nodes[1].settings.systemPrompt,'Try a new recovery route.');
 assert.deepEqual(c.definition.nodes[1].settings.toolNames,['workspace.read']);
 assert.notEqual(c.candidateHash,c.parentHash);
});
test('insert isolated reasoning node with no tools, preserve original policy',()=>{
 const c=safeMutation(base(),{kind:'insert_reasoning_node',edgeId:'next',prototypeNodeId:'verify',newNodeId:'reviewer',newEdgeId:'review_result',systemPrompt:'Compare previous observation with request.'},{validate:check});
 assert.equal(c.definition.edges.find(x=>x.id==='next').target,'reviewer');
 assert.equal(c.definition.nodes.find(x=>x.id==='reviewer').settings.toolNames.length,0);
 assert.ok(c.definition.edges.some(x=>x.id==='review_result'&&x.target==='verify'));
});
test('cannot insert across human approval or privilege edges',()=>{
 const graph=base();graph.nodes[2].handler='human';
 assert.throws(()=>safeMutation(graph,{kind:'insert_reasoning_node',edgeId:'next',prototypeNodeId:'reason',newNodeId:'extra',newEdgeId:'new',systemPrompt:'Do it'}),/cannot bypass/);
});
test('cannot expand tool scope or switch to arbitrary model profile',()=>{
 assert.throws(()=>safeMutation(base(),{kind:'retune_prompt',nodeId:'reason',systemPrompt:'Retuned.',profileId:'external'}),/not preapproved/);
});
test('comparison needs matched trials, must prevent regressions',()=>{
 const a=[1,2,3].map(i=>({caseId:String(i),score:.5,passed:true,critical:i===2}));
 const b=[1,2,3].map(i=>({caseId:String(i),score:.8,passed:i!==2,critical:i===2}));
 assert.equal(compareScenarioResults(a,b).better,false);
 assert.equal(compareScenarioResults(a,b.map(x=>({...x,passed:true}))).better,true);
 assert.throws(()=>compareScenarioResults(a.slice(0,2),b.slice(0,2)),/matched/);
});
function fixture(evaluator=null){const db=new DatabaseSync(':memory:');let graph=base();let version=1;let saved=null;
 const service=createGraphEvolutionService({db,loadBase:()=>({id:'coding',version,definition:graph}),validate:check,evaluator,
 saveDraft:(id,value,expected)=>{if(expected!==0)throw new Error('stale draft');saved=structuredClone(value);return {id,draftVersion:1}}});
 return {db,service,getSaved:()=>saved,setGraph:v=>{graph=v},bump:()=>version++};}
test('disabled blocks proposals, enabled creates candidate, evaluator required',async()=>{
 const f=fixture();
 assert.throws(()=>f.service.propose('p',{kind:'retune_prompt',nodeId:'reason',systemPrompt:'Rethink.'}),/Enable/);
 f.service.setEnabled('p',true);
 const c=f.service.propose('p',{kind:'retune_prompt',nodeId:'reason',systemPrompt:'Rethink.'});
 assert.equal(f.service.list('p').length,1);
 assert.equal(f.service.list('different-project').length,0);
 await assert.rejects(f.service.evaluate('p',c.id,[{id:'a'},{id:'b'},{id:'c'}]),/No isolated/);
 assert.throws(()=>f.service.promoteToDraft('p',c.id),/Only an objectively/);
 f.db.close();
});
test('measured trial gate allows creating a DRAFT only and never activates',async()=>{
 const evaluator=async ({scenario})=>({baseline:{score:.6,passed:true},candidate:{score:.9,passed:true}});
 const f=fixture(evaluator);f.service.setEnabled('p',true);
 const c=f.service.propose('p',{kind:'retune_prompt',nodeId:'reason',systemPrompt:'Better evidence.'});
 const result=await f.service.evaluate('p',c.id,[{id:'a'},{id:'b'},{id:'c',critical:true}]);
 assert.equal(result.comparison.better,true);
 const drafted=f.service.promoteToDraft('p',c.id);
 assert.equal(drafted.activated,false);assert.equal(f.getSaved().nodes[1].settings.systemPrompt,'Better evidence.');f.db.close();
});
test('stale base refuses promotion, failed score blocks promotion',async()=>{
 const f=fixture(async()=>({baseline:{score:.6,passed:true},candidate:{score:.5,passed:false}}));f.service.setEnabled('p',true);
 const c=f.service.propose('p',{kind:'retune_prompt',nodeId:'reason',systemPrompt:'New.'});
 const result=await f.service.evaluate('p',c.id,[{id:'a'},{id:'b'},{id:'c'}]);assert.equal(result.comparison.better,false);
 assert.throws(()=>f.service.promoteToDraft('p',c.id),/objectively/);f.db.close();
});
test('failure observation off stays off; shadow yields suggestion only when project opted in',()=>{
 const f=fixture();const graph={id:'coding',version:1,definition:base()};
 assert.equal(f.service.observeFailure('p',graph,{runMode:'shadow'}),null);
 f.service.setEnabled('p',true);assert.equal(f.service.observeFailure('p',graph,{runMode:'off'}),null);
 assert.equal(f.service.observeFailure('p',graph,{runMode:'shadow'}).status,'proposed');f.db.close();
});
