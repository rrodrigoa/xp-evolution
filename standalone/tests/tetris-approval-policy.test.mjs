import test from 'node:test';import assert from 'node:assert/strict';
import {allowsTetrisReview} from './tetris-approval-policy.mjs';
const review=(name,args)=>({presentation:{actions:[{name:'code.execute',preview:{authorizedCalls:[{name,arguments:args}]}}]}});
const allows=(name,args)=>allowsTetrisReview(review(name,args),{consent:true});
test('test-only approvals require explicit consent and stay within relative candidate files',()=>{
  assert.equal(allowsTetrisReview(review('workspace.edit',{operation:'write',path:'game.py'})),false);
  for(const p of ['../outside.py','/outside.py','C:/outside.py','C:\\outside.py','tetris/.env','tetris/../outside.py','tetris//core.py','tetris/.git/a.py','script.ps1'])assert.equal(allows('workspace.edit',{operation:'write',path:p}),false,p);
  for(const p of ['tetris/core.py','tetris/__init__.py','tests/test_game.py','README.md'])assert.equal(allows('workspace.edit',{operation:'write',path:p}),true,p);
  assert.equal(allows('workspace.edit',{operation:'delete',path:'game.py'}),false);
  assert.equal(allows('terminal.open',{command:'python game.py'}),false);
  assert.equal(allows('workspace.run',{shell:'bash',command:'python -m unittest discover -v'}),true);
});
test('public research approval rejects credentials, query transmission, alternate hosts and non-HTTPS',()=>{
  for(const url of ['http://tetris.com','https://tetris.com.evil.example','https://user:secret@tetris.com','https://tetris.com?q=private','https://127.0.0.1','https://tetris.com:8443'])assert.equal(allows('web.fetch',{url}),false,url);
  assert.equal(allows('web.fetch',{url:'https://tetris.com/how-to-play-tetris'}),true);
});
