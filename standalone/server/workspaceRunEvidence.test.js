import test from 'node:test';
import assert from 'node:assert/strict';
import {createCodingWorkspace} from './codingWorkspace.js';
import {workspaceRunEvidence} from './workspaceRunEvidence.js';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
test('an exit-zero unittest failure cannot certify the workspace run',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'failed-tests-'));
 const workspace=createCodingWorkspace({runner:async()=>({exitCode:0,stdout:'',stderr:'FAIL: test_rotation (test_pieces.Geometry)\nAssertionError: wrong cells\nRan 40 tests in 0.01s\n\nFAILED (failures=1)\n'})});
 try{
  workspace.grant(root,true);const run=workspace.tools.find(tool=>tool.name==='workspace.run'),input={shell:'python',command:'fixture'};
  const result=await run.execute(input,{}, {approvedAt:new Date().toISOString(),expectedRevision:run.revision(input)});
  assert.equal(result.commandSucceeded,true);assert.equal(result.verified,false);assert.equal(result.testEvidence.status,'failed');assert.equal(result.testEvidence.count,40);assert.deepEqual(result.testEvidence.tests,['test_rotation']);assert.deepEqual(result.testEvidence.exceptionTypes,['AssertionError']);
 }finally{workspace.revoke();fs.rmSync(root,{recursive:true,force:true});}
});
test('reported passes retain candidate attribution and cannot override failure or process termination',()=>{
 const result=workspaceRunEvidence({exitCode:0,stderr:'Ran 40 tests in 0.01s\n\nOK\n'});
 assert.equal(result.testEvidence.status,'reported-passed');assert.equal(result.testEvidence.independent,false);
 assert.equal(workspaceRunEvidence({exitCode:0,stdout:'Ran 40 tests in 0.01s\nOK\nFAILED (failures=1)\n'}).verified,false);
 assert.equal(workspaceRunEvidence({exitCode:0,error:'timeout',stderr:'Ran 40 tests in 0.01s\nOK\n'}).verified,false);
 assert.equal(workspaceRunEvidence({exitCode:0,stdout:'1 failed, 39 passed in 0.01s'}).testEvidence.status,'failed');
 assert.equal(workspaceRunEvidence({exitCode:0,stdout:'compiled'}).testEvidence.status,'not-established');
});
