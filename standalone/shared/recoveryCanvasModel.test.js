import test from 'node:test';import assert from 'node:assert/strict';import {recoveryCanvasModel,layoutRecoveryTree} from './recoveryCanvasModel.js';
const opts={workspaceId:'p',conversationId:'c'};
const cp=(id,parentId,messageId,status='neutral')=>({id,parentId,messageId,status,workspaceId:'p',conversationId:'c'});
test('chat is actual activity projection, never falsely verified',()=>{const items=[{id:'m1',message:{role:'user'}},{id:'m2',message:{role:'assistant'},actions:[{status:'completed'}]}];const n=recoveryCanvasModel({...opts,items});assert.equal(n.length,3);assert.equal(n[1].item,items[0]);assert.equal(n[2].status,'neutral');assert.equal(n[2].parentId,n[1].id);});
test('attempts preserve ancestry and isolated scopes',()=>{const n=recoveryCanvasModel({...opts,checkpoints:[cp('a',null,'m1'),cp('b','a','m2','failed'),cp('c','a','m2','passed'),{...cp('secret',null,'m3'),workspaceId:'other'}]});assert.equal(n.length,4);assert.equal(n[2].parentId,'a');assert.equal(n[3].parentId,'a');const p=layoutRecoveryTree(n);assert.notEqual(p.get('b').x,p.get('c').x);assert.equal(p.get('b').y,p.get('c').y);});
test('partial historical page marks missing parent',()=>{const n=recoveryCanvasModel({...opts,checkpoints:[cp('b','a','m2')]});assert.equal(n[1].missingParent,true);});
test('invalid cyclic topology fails instead of inventing ancestry',()=>{assert.throws(()=>layoutRecoveryTree([{id:'a',parentId:'b'},{id:'b',parentId:'a'}]),/cyclic/);});
test('one branch card groups nested durable boundaries without duplicating its chat markup',()=>{
 const records=[{...cp('a',null,'m1'),branchId:'run',sequence:1},{...cp('b','a','m1'),branchId:'run',sequence:2},{...cp('c','b','m2'),branchId:'run',sequence:3}];
 const nodes=recoveryCanvasModel({...opts,checkpoints:records});assert.equal(nodes.length,3);assert.equal(nodes[1].id,'card:run:m1');assert.equal(nodes[1].checkpoints.length,2);assert.equal(nodes[2].parentId,nodes[1].id);
 const positions=layoutRecoveryTree(nodes,{heights:{[nodes[0].id]:130,[nodes[1].id]:350,[nodes[2].id]:76}});assert.ok(positions.get(nodes[2].id).y-positions.get(nodes[1].id).y>=350);
 const updated=recoveryCanvasModel({...opts,checkpoints:[...records,{...cp('d','c','m2'),branchId:'run',sequence:4}]});assert.equal(updated[2].id,nodes[2].id,'live checkpoint additions preserve selection identity');
});
