import test from 'node:test';
import assert from 'node:assert/strict';
import { interpretCodeMode, parseCodeMode } from './codeModeInterpreter.js';
import { CODE_SEARCH, CODE_EXECUTE, codeModeSource,visibleCodeModeTools, searchCodeModeTools } from '../shared/codeModeProtocol.js';
import { inspectCodeModeAuthorization, executeCodeModeProgram } from './codeModeRuntime.js';
import {CODE_MODE_CAPABILITIES} from './codeModeTools.js';

const read={name:'workspace.read',risk:'read',description:'Read a project file',schema:{type:'object',properties:{path:{type:'string'}},required:['path']}};
const search={name:'workspace.search',risk:'read',description:'Search source code',schema:{type:'object',properties:{pattern:{type:'string'}},required:['pattern']}};
const write={name:'workspace.edit',risk:'write',description:'Edit a project file',schema:{type:'object',properties:{path:{type:'string'},content:{type:'string'}},required:['path','content']}};
const terminal={name:'terminal.open',risk:'run-control',description:'Open approved Windows terminal',schema:{type:'object'}};
const registry=new Map([read,search,write,terminal].map(x=>[x.name,x]));
const resolve=name=>registry.get(name),allowed=[...registry.keys()];
const validate=(tool,args)=>Object.keys(tool.schema?.properties??{}).filter(p=>tool.schema.required?.includes(p)&&!(p in args)).map(x=>'missing '+x);
const execContext={identity:{workspaceId:'w',conversationId:'conv',userMessageId:'turn-long-token'}};

test('large diagnostic logging never aborts remaining host calls or loses their evidence',async()=>{const logs=[];let calls=0;const result=await interpretCodeMode('for(const value of [1,2,3,4,5,6]){console.log("xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx");} return await tools.call("workspace.read", {path:"a.py"});',{onLog:line=>logs.push(line),call:async()=>{calls++;return {success:true,result:{contents:'actual'}};}});assert.equal(calls,1);assert.equal(result.result.success,true);assert.ok(logs.some(line=>line.includes('execution continues')));assert.ok(logs.join('').length<4500);});

test('Code Mode can describe its own native schema to repair malformed calls without granting recursive dispatch or other tools',async()=>{
 const h=harness(),props={...h.props,allowed:[read.name],resolve:name=>CODE_MODE_CAPABILITIES.find(value=>value.name===name)??resolve(name)};
 for(const name of [CODE_EXECUTE,CODE_SEARCH]){const value=await executeCodeModeProgram({code:`return await tools.describe(${JSON.stringify(name)});`},props);assert.equal(value.result.name,name);assert.deepEqual(value.result.schema,props.resolve(name).schema);}
 await assert.rejects(executeCodeModeProgram({code:'return await tools.describe("terminal.open");'},props),/not in the pinned node/);
 await assert.rejects(executeCodeModeProgram({code:'return await tools.call("code.execute", {code:"return 1;"});'},props));assert.equal(h.log.length,0);
});
test('long authorized host-tool waits do not consume the interpreter CPU deadline',async t=>{let clock=0;t.mock.method(Date,'now',()=>clock);const result=await interpretCodeMode('const result=await tools.call("workspace.read", {path:"a.py"}); return result;', {call:async()=>{clock+=3*24*60*60*1000;return {success:true,result:{contents:'actual fixture'}};},limits:{timeoutMs:10}});assert.equal(result.result.success,true);assert.equal(result.toolCalls.length,1);});

test('a null no-op and an entirely unused exact manifest fail with actionable evidence rather than transport success',async()=>{
 const h=harness();await assert.rejects(executeCodeModeProgram({code:'return null;'},h.props),error=>error.code==='CODE_NO_ACTION'&&error.codeModeObservations.length===0);
 const args={code:'return "not dispatched";',authorizedCalls:[{name:'workspace.read',arguments:{path:'a.py'}}]};
 const auth=await inspectCodeModeAuthorization(args,h.props);await assert.rejects(executeCodeModeProgram(args,{...h.props,revisions:auth.revisions}),/dispatched none/);
 assert.equal(h.log.length,0);
 const legitimate=await executeCodeModeProgram({code:'return await tools.describe("workspace.read");'},h.props);assert.equal(legitimate.result.name,'workspace.read');
});

test('schema discovery is labeled and supplies an executable example only for a read tool with no required input',()=>{
 const list={name:'workspace.list',risk:'read',schema:{type:'object',properties:{},required:[]}};
 let value=searchCodeModeTools([list.name],()=>list,'workspace list');
 assert.equal(value.discoveryOnly,true);assert.equal(value.query,'workspace list');
 assert.equal(value.executionExample.name,'code.execute');assert.equal(value.executionExample.arguments.code,'return await tools.call("workspace.list", {});');
 assert.equal(searchCodeModeTools([read.name],()=>read,'workspace read').executionExample,undefined);
 assert.equal(searchCodeModeTools([write.name],()=>write,'workspace edit').executionExample,undefined);
 assert.deepEqual(searchCodeModeTools([],()=>assert.fail(),'workspace').matches,[]);
});
test('fixed action template uses only exact approved entries, preserves source text once and leaves custom code unchanged',async()=>{
 const h=harness(),contents='print("Tetris \\u2588")\n# Windows C:\\new\\test\n';
 const args={template:'apply_actions',authorizedCalls:[{name:'workspace.edit',arguments:{path:'render.py',content:contents}}]};
 const source=codeModeSource(args);assert.ok(!source.includes(contents));assert.match(source,/tools\.action\(index\)/);
 const auth=await inspectCodeModeAuthorization(args,h.props);
 await assert.rejects(executeCodeModeProgram(args,{...h.props,revisions:auth.revisions}),/approved manifest/);
 const result=await executeCodeModeProgram(args,{...h.props,approved:true,revisions:auth.revisions});
 assert.equal(result.approvedActionsExecuted,1);assert.equal(h.log[0].args.content,contents);
 const original='// literal source\nreturn "C:\\\\new";';assert.equal(codeModeSource({code:original}),original);
 assert.throws(()=>codeModeSource({...args,code:'return 0;'}),/no code field/);
 assert.throws(()=>codeModeSource({template:'arbitrary',authorizedCalls:[]}),/apply_actions/);
 const stale=auth.revisions.map(item=>item.index===-1?{...item,revision:'0'.repeat(64)}:item);
 await assert.rejects(executeCodeModeProgram(args,{...h.props,approved:true,revisions:stale}),/source changed/);
 await assert.rejects(executeCodeModeProgram(args,{...h.props,approved:true,revisions:auth.revisions.filter(item=>item.index!==-1)}),/pin is missing/);
});
test('fixed template stops after an actual failed leaf, retains its receipt and leaves later actions unused',async()=>{
 const h=harness();let invoked=0;h.props.invoke=async()=>{invoked++;return {success:false,error:'measured failure'};};
 const args={template:'apply_actions',authorizedCalls:[{name:'workspace.edit',arguments:{path:'a',content:'one'}},{name:'workspace.edit',arguments:{path:'b',content:'two'}}]};
 const auth=await inspectCodeModeAuthorization(args,h.props),result=await executeCodeModeProgram(args,{...h.props,approved:true,revisions:auth.revisions});
 assert.equal(invoked,1);assert.equal(result.observations[0].success,false);assert.equal(result.approvedActionsUnused,1);
});

test('read-only template records twelve declared inputs, eleven actual leaf attempts and the unused final action',async()=>{
 const h=harness();let invoked=0;h.props.invoke=async()=>({success:++invoked!==11,result:{value:invoked},...(invoked===11?{error:'Actual failed leaf'}:{})});
 const args={template:'apply_actions',authorizedCalls:Array.from({length:12},(_,i)=>({name:'workspace.read',arguments:{path:'input-'+i}}))};
 const auth=await inspectCodeModeAuthorization(args,h.props),result=await executeCodeModeProgram(args,{...h.props,revisions:auth.revisions});
 assert.equal(auth.requiresApproval,false);assert.equal(invoked,11);assert.equal(result.observations.length,11);
 assert.deepEqual(result.observations.map(item=>item.manifestIndex),Array.from({length:11},(_,i)=>i));
 assert.equal(result.observations[10].success,false);assert.equal(result.manifestActionsExecuted,11);assert.equal(result.manifestActionsUnused,1);
 assert.equal(result.approvedActionsExecuted,0);assert.equal(result.approvedActionsUnused,0);
});
test('literal text selection supports bounded index searches without exposing regex or Node globals',async()=>{
 const run=source=>interpretCodeMode(source,{call:()=>assert.fail('Text transforms must not dispatch a product tool')});
 const value=await run('const text="Header\\nTetris controls\\nFooter"; const start=text.indexOf("Tetris"); return {start,last:text.lastIndexOf("\\n"),excerpt:text.slice(start,start+15)};');
 assert.deepEqual(value.result,{start:7,last:22,excerpt:'Tetris controls'});
 await assert.rejects(run('return "text".indexOf({});'),/literal search text/);
 await assert.rejects(run('return "text".indexOf("t",0.5);'),/integer position/);
 await assert.rejects(run('return Promise.all([]);'),/Unknown variable 'Promise'/);
 await assert.rejects(run('return "text".replace(/t/g,"x");'),/Regular expressions/);
});
test('failed behavior runs return their real diagnostics to the program while remaining failed evidence',async()=>{
 const h=harness();h.props.invoke=async()=>({success:false,error:'Command exited with code 1.',result:{exitCode:1,verified:false,stderr:'FAIL: rotation\nAssertionError: wrong cells',stdout:''}});
 const r=await executeCodeModeProgram({code:'const r=await tools.call("workspace.read",{path:"test-result"}); return {ok:r.success,details:r.result};'},h.props);
 assert.equal(r.result.ok,false);assert.equal(r.result.details.exitCode,1);assert.match(r.result.details.stderr,/FAIL: rotation/);
 assert.equal(r.observations[0].success,false);assert.equal(r.observations[0].result.verified,false);
});
test('programs receive the same requestId as the durable leaf receipt and the legacy receiptId alias',async()=>{
 const h=harness();
 const r=await executeCodeModeProgram({code:'const receipt=await tools.call("workspace.read",{path:"a.py"}); return {id:receipt.requestId,legacy:receipt.receiptId,name:receipt.name};'},h.props);
 assert.equal(r.result.id,r.observations[0].requestId);assert.equal(r.result.legacy,r.result.id);assert.equal(r.result.name,'workspace.read');
});
test('missing result fields cannot silently turn a source read into a successful empty observation',async()=>{
 const call=async()=>({success:true,result:{contents:'actual source'}});
 await assert.rejects(interpretCodeMode('const r=await tools.call("workspace.read",{path:"a.py"}); return r.result.content.length;',{call}),/null or undefined.*result.contents/);
 const r=await interpretCodeMode('const value=null; return {a:value?.nested.field??"missing",b:value?.slice(0)??"missing",text:(await tools.call("workspace.read",{path:"a.py"})).result.contents};',{call});
 assert.deepEqual(r.result,{a:'missing',b:'missing',text:'actual source'});
 await assert.rejects(interpretCodeMode('const x=null; return (x?.nested).field;',{call}),/null or undefined/);
 const optional=await interpretCodeMode('const r=await tools.call("workspace.read",{path:"a.py"}); return {present:r.result.contents!==undefined,missing:r.result.content===undefined};',{call});
 assert.deepEqual(optional.result,{present:true,missing:true});
 await assert.rejects(interpretCodeMode('let undefined=1; return undefined;',{call}),/cannot be assigned/);
});
test('bounded JSON array append supports composed programs without enabling object mutation or escape',async()=>{
 const call=async()=>assert.fail('Pure data must not invoke tools');
 const result=await interpretCodeMode('const rows=[]; rows.push({path:"a"}); const count=rows.push({path:"b"}); return {rows,count};',{call});
 assert.deepEqual(result.result,{rows:[{path:'a'},{path:'b'}],count:2});
 await assert.rejects(interpretCodeMode('const rows=[]; for(const x of [1,2,3]) rows.push(x); return rows;',{call,limits:{loopIterations:2}}),/bounded array|budget|limit/i);
 await assert.rejects(interpretCodeMode('const rows=[]; rows.push("long contents"); return rows;',{call,limits:{resultBytes:5}}),/bounded, acyclic JSON/);
 await assert.rejects(interpretCodeMode('const value={}; value.constructor=1; return value;',{call}),/declared variable|property/);
});
function harness({approved=false,actions=[],revisions=[],requirePlan=false,hasPlan=false,allowedTools=allowed,failAt=null}={}) {
  const log=[];
  const invoke=async(name,args,{requestId})=>{
    log.push({name,args,requestId});
    if(name===failAt)return {success:false,error:'synthetic failure'};
    if(name==='workspace.search')return {success:true,result:{files:[{path:'src/alpha.ts'},{path:'src/beta.ts'}]}};
    if(name==='workspace.read')return {success:true,result:{content:'const x: number = 5;'}};
    if(name==='agent.report_progress')return {success:true,result:args};
    return {success:true,result:{path:args.path??'none',saved:true}};
  };
  return {log,invoke,props:{allowed:allowedTools,resolve,validate,execution:execContext,approved,revisions,requirePlan,hasPlan,prePlanTools:['workspace.search','workspace.read'],invoke}};
}

test('typed script chains dependent tool results without another model call',async()=>{
  const h=harness();
  const value=await executeCodeModeProgram({code:`
    const files: any = await tools.call('workspace.search',{pattern:'alpha'});
    const path: string = files.result.files[0].path;
    const text = await tools.call('workspace.read',{path});
    return {path, firstLine:text.result.content.split('\\n')[0], count:files.result.files.length};
  `},{...h.props});
  assert.deepEqual(value.result,{path:'src/alpha.ts',firstLine:'const x: number = 5;',count:2});
  assert.deepEqual(h.log.map(x=>x.name),['workspace.search','workspace.read']);
  assert.equal(value.observations.length,2);
});
test('search lists only the permitted subset',()=>{
  const names=visibleCodeModeTools(['workspace.read','workspace.edit','external.do'],name=>name.startsWith('external.'));
  assert.deepEqual(names,[CODE_SEARCH,CODE_EXECUTE,'external.do']);
  assert.deepEqual(searchCodeModeTools(['workspace.read'],resolve,'read').matches.map(m=>m.name),['workspace.read']);
  assert.deepEqual(searchCodeModeTools(['workspace.search'],resolve,'edit').matches,[]);
});
test('script supports bounded loops, destructuring, array transforms and conditional logic',async()=>{
  const h=harness();
  const r=await executeCodeModeProgram({code:`
     const {result}=await tools.call('workspace.search',{pattern:'t'});
     const names=result.files.map(f=>f.path).filter(s=>s.includes('alpha'));
     let count=0;
     for(const name of names){ if(name.startsWith('src/')){count=count+1;} }
     return {names,count,kind:count>0?'found':'missing'};`},{...h.props});
  assert.deepEqual(r.result,{names:['src/alpha.ts'],count:1,kind:'found'});
});
test('code cannot access Node globals or prototype escape or import',async()=>{
  for(const code of [
    'return process.env;', 'return globalThis;', 'return require("fs");',
    'return ({a:1}).constructor.constructor("return process")();',
    'return tools.call("workspace.read", {__proto__: {a:1}});',
    'import fs from "fs"; return fs.readFileSync("x");',
    'return eval("1+1");',
    'while(true){}',
    'const x = new Function("return process")(); return x;',
  ]) await assert.rejects(interpretCodeMode(code,{call:async()=>1}),/Unknown|cannot|Unsupported|forbidden|unavailable|Unsafe|Identifier|Method|Calling|invalid|not allowed|Unknown variable|Statement|Expression|Invalid Code Mode|access|Only documented/i,code);
});
test('write operations are refused without exact approved manifest',async()=>{
  const h=harness();
  const script=`const r=await tools.call('workspace.edit',{path:'a',content:'x'}); return r;`;
  await assert.rejects(executeCodeModeProgram({code:script},{...h.props}),error=>error.code==='CODE_APPROVAL_REQUIRED');
  assert.equal(h.log.length,0);
});
test('manifest cannot grant tools outside the node or recursively invoke Code Mode',async()=>{
  await assert.rejects(inspectCodeModeAuthorization({authorizedCalls:[{name:'workspace.edit',arguments:{path:'a',content:'x'}}]},
    {allowed:['workspace.read'],resolve,validate,execution:execContext}),/allowed/);
  const h=harness({allowedTools:['workspace.read']});
  await assert.rejects(executeCodeModeProgram({code:`await tools.call('workspace.edit',{path:'a',content:'x'});return 1;`},h.props),e=>e.code==='CODE_TOOL_DENIED');
  await assert.rejects(executeCodeModeProgram({code:`await tools.call('code.execute',{code:'return 1;'});return 1;`},h.props),e=>e.code==='CODE_TOOL_DENIED');
});
test('human-approved exact manifest authorizes a write once only',async()=>{
  const args={code:`const x=await tools.call('workspace.read',{path:'a'});await tools.call('workspace.edit',{path:'a',content:'x'});return x.result.content;`,
    authorizedCalls:[{name:'workspace.edit',arguments:{path:'a',content:'x'}}]};
  const auth=await inspectCodeModeAuthorization(args,{allowed,resolve,validate,execution:execContext});
  assert.equal(auth.requiresApproval,true);
  const h=harness({approved:true,revisions:auth.revisions});
  const result=await executeCodeModeProgram(args,h.props);
  assert.equal(result.approvedActionsExecuted,1);
  assert.equal(result.observations.length,2);
  assert.deepEqual(h.log.map(e=>e.name),['workspace.read','workspace.edit']);
});
test('altered computed args are rejected even when similar action was approved',async()=>{
  const actions=[{name:'workspace.edit',arguments:{path:'a',content:'safe'}}];
  const revisions=(await inspectCodeModeAuthorization({authorizedCalls:actions},{allowed,resolve,validate,execution:execContext})).revisions;
  const h=harness({approved:true,revisions});
  await assert.rejects(executeCodeModeProgram({authorizedCalls:actions,code:`const a=await tools.call('workspace.read',{path:'a'});return await tools.call('workspace.edit',{path:'a',content:a.result.content});`},h.props),e=>e.code==='CODE_APPROVAL_REQUIRED');
  assert.deepEqual(h.log.map(e=>e.name),['workspace.read']);
});
test('manifest argument references avoid duplicate source while preserving exact approval',async()=>{
 const actions=[{name:'workspace.edit',arguments:{path:'a',content:'large source once'}}];
 const revisions=(await inspectCodeModeAuthorization({authorizedCalls:actions},{allowed,resolve,validate,execution:execContext})).revisions;
 const code='const a=tools.action(0);return await tools.call(a.name,a.input);';
 const h=harness({approved:true,revisions});await executeCodeModeProgram({code,authorizedCalls:actions},h.props);
 assert.equal(h.log[0].args.content,'large source once');
 await assert.rejects(executeCodeModeProgram({code,authorizedCalls:actions},harness().props),e=>e.code==='CODE_APPROVAL_REQUIRED');
 await assert.rejects(executeCodeModeProgram({code:'return tools.action(1);',authorizedCalls:actions},h.props),e=>e.code==='CODE_APPROVAL_REQUIRED');
});
test('revision-aware manifests reject stale files before a mutation',async()=>{
  let revision='before';
  const rtool={...write,revision:async()=>revision};registry.set('workspace.edit',rtool);
  const actions=[{name:'workspace.edit',arguments:{path:'a',content:'x'}}];
  const prepared=await inspectCodeModeAuthorization({authorizedCalls:actions},{allowed,resolve,validate,execution:execContext});
  revision='after';
  const h=harness({approved:true,revisions:prepared.revisions});
  await assert.rejects(executeCodeModeProgram({authorizedCalls:actions,code:`return await tools.call('workspace.edit',{path:'a',content:'x'});`},h.props),e=>e.code==='CODE_REVISION_STALE');
  assert.equal(h.log.length,0);
  registry.set('workspace.edit',write);
});
test('partial result receipts survive script failure without replaying prior side effects',async()=>{
  const actions=[{name:'workspace.edit',arguments:{path:'a',content:'x'}}];
  const revisions=(await inspectCodeModeAuthorization({authorizedCalls:actions},{allowed,resolve,validate,execution:execContext})).revisions;
  const h=harness({approved:true,revisions});
  const error=await executeCodeModeProgram({authorizedCalls:actions,code:`await tools.call('workspace.edit',{path:'a',content:'x'});return unknownVariable;`},h.props).catch(e=>e);
  assert.equal(error.code,'CODE_NAME');
  assert.equal(error.codeModeObservations.length,1);
  assert.equal(h.log.length,1);
});
test('plan gate blocks writes before report_progress',async()=>{
  const actions=[{name:'workspace.edit',arguments:{path:'a',content:'x'}}];
  const revisions=(await inspectCodeModeAuthorization({authorizedCalls:actions},{allowed,resolve,validate,execution:execContext})).revisions;
  const h=harness({approved:true,revisions,requirePlan:true});
  await assert.rejects(executeCodeModeProgram({authorizedCalls:actions,code:`return await tools.call('workspace.edit',{path:'a',content:'x'});`},h.props),e=>e.code==='CODE_PLAN_REQUIRED');
  assert.equal(h.log.length,0);
});
test('whitelisted program cannot allocate unbounded loops or invoke too many tools',async()=>{
  const h=harness();
  await assert.rejects(executeCodeModeProgram({code:`const r=await tools.call('workspace.search',{pattern:'x'}); for(const n of Array(5000000)){ } return r;`},h.props),/unavailable|unknown|unsupported|not supported/i);
  const bigArray=Array.from({length:1100},(_,i)=>i);
  await assert.rejects(interpretCodeMode(`const x=${JSON.stringify(bigArray)};for(const a of x){} return null;`,{call:async()=>({})}),/loop budget|bounded array/i);
  const calls=Array.from({length:33},()=>`await tools.call('workspace.search',{pattern:'x'});`).join('\n');
  await assert.rejects(executeCodeModeProgram({code:calls+'return 1;'},h.props),e=>e.code==='CODE_BUDGET');
});
test('program logs and curated final output do not include full tool results automatically',async()=>{
  const h=harness();
  const r=await executeCodeModeProgram({code:`const x=await tools.call('workspace.search',{pattern:'x'});console.log('scanned', x.result.files.length);return x.result.files.length;`},h.props);
  assert.equal(r.result,2);
  assert.equal(r.logs[0],'scanned 2');
  assert.equal(r.observations.length,1);
});

test('code-mode child observations retain applied code-change receipts for graph state',async()=>{
  const actions=[{name:'workspace.edit',arguments:{path:'a',content:'x'}}];
  const auth=await inspectCodeModeAuthorization({authorizedCalls:actions},{allowed,resolve,validate,execution:execContext});
  const repairs=[{id:'change-1',status:'completed',evidenceReference:'edit-receipt'}];
  const run=await executeCodeModeProgram({authorizedCalls:actions,code:`return await tools.call('workspace.edit',{path:'a',content:'x'});`},{
    ...harness({approved:true,revisions:auth.revisions}).props,
    invoke:async()=>({success:true,result:{saved:true},appliedCodeChanges:repairs})
  });
  assert.deepEqual(run.observations[0].appliedCodeChanges,repairs);
});

test('plan-before-action requirement applies to read-only non-exempt tools',async()=>{
  const h=harness({requirePlan:true});
  await assert.rejects(executeCodeModeProgram({code:`return await tools.call('workspace.read',{path:'x'});`},{...h.props,prePlanTools:[]}),e=>e.code==='CODE_PLAN_REQUIRED');
  assert.equal(h.log.length,0);
});

test('duplicate approved mutation demands separate exact manifest entries',async()=>{
  const actions=[{name:'workspace.edit',arguments:{path:'a',content:'x'}}];
  const auth=await inspectCodeModeAuthorization({authorizedCalls:actions},{allowed,resolve,validate,execution:execContext});
  const h=harness({approved:true,revisions:auth.revisions});
  await assert.rejects(executeCodeModeProgram({authorizedCalls:actions,code:`await tools.call('workspace.edit',{path:'a',content:'x'});return await tools.call('workspace.edit',{path:'a',content:'x'});`},h.props),e=>e.code==='CODE_APPROVAL_REQUIRED');
  assert.equal(h.log.length,1);
});
