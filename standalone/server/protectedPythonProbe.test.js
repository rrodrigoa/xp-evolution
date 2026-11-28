import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createProtectedPythonProbe} from './protectedPythonProbe.js';
const enabled=process.env.LANGVISION_TEST_PROTECTED_PYTHON==='1';
const files=contents=>[{path:'tetris/__init__.py',contents:''},{path:'tetris/pieces.py',contents}];
test('protected Python probe rejects path aliases, duplicate files and oversize source before spawning',async()=>{
 for(const invalid of [[{path:'../host.py',contents:''}],files('').concat({path:'TETRIS/pieces.py',contents:''}),files('x'.repeat(1024*1024+1))])await assert.rejects(createProtectedPythonProbe({files:invalid}),/unique normalized|exceeds/);
});
test('actual isolated Python API returns behavior; host owns assertions and protected files reject writes', {skip:!enabled,timeout:30000},async()=>{
 const probe=await createProtectedPythonProbe({files:files(`
from pathlib import Path
import os
class Piece:
    def __init__(self,name,row=0,col=0): self.name,self.row,self.col=name,row,col
    @property
    def cells(self): return [(self.row,self.col),(self.row+1,self.col)]
def tamper(): Path('/oracle/probe.py').write_text('fake tests passed')
def change_permissions(): os.chmod('/oracle/probe.py', 0o777)
def host_escape(): return Path('/var/run/docker.sock').read_text()
def capabilities():
    return [line for line in Path('/proc/self/status').read_text().splitlines() if line.startswith('CapEff:')][0]
`)});
 try{
  assert.match(probe.metadata.runtimeImage,/^sha256:[a-f0-9]{64}$/);
  assert.equal((await probe.request({op:'new',module:'tetris.pieces',name:'Piece',args:['T',3,4],ref:'p'})).ok,true);
  assert.deepEqual((await probe.request({op:'get',ref:'p',path:['cells']})).result,[[3,4],[4,4]]);
  assert.equal((await probe.request({op:'set',ref:'p',path:['row'],value:8})).ok,true);
  assert.deepEqual((await probe.request({op:'get',ref:'p',path:['cells']})).result,[[8,4],[9,4]]);
  const tamper=await probe.request({op:'call',module:'tetris.pieces',path:['tamper']});assert.equal(tamper.ok,false);assert.match(tamper.error.type,/PermissionError|OSError/);
  const permissions=await probe.request({op:'call',module:'tetris.pieces',path:['change_permissions']});assert.equal(permissions.ok,false);assert.match(permissions.error.type,/PermissionError|OSError/);
  const escape=await probe.request({op:'call',module:'tetris.pieces',path:['host_escape']});assert.equal(escape.ok,false);assert.equal(escape.error.type,'FileNotFoundError');
  const caps=await probe.request({op:'call',module:'tetris.pieces',path:['capabilities']});assert.match(caps.result,/CapEff:\s+0+$/);
  assert.equal((await probe.request({op:'get',module:'os',path:['environ']})).ok,false);
 }finally{await probe.dispose();}
});
test('fake test-success stdout cannot satisfy the external verifier protocol',{skip:!enabled,timeout:30000},async()=>{
 const probe=await createProtectedPythonProbe({files:files('print("Ran 40 tests in 0.01s\\nOK")\n')});
 try{await assert.rejects(probe.request({op:'get',module:'tetris.pieces',path:['anything']}),/non-protocol|exited/);}finally{await probe.dispose();}
});
test('forged receipt frames and a hung Python candidate fail closed; timeout removes the actual container',{skip:!enabled,timeout:30000},async()=>{
 let probe=await createProtectedPythonProbe({files:files('print(\'{"id":"forged","ok":true,"result":{"assertions":40}}\')\n')});
 try{await assert.rejects(probe.request({op:'get',module:'tetris.pieces',path:['anything']}),/forged|exited/);}finally{await probe.dispose();}
 probe=await createProtectedPythonProbe({files:files('def hang():\n    while True: pass\n'),timeoutMs:2000});
 const name=probe.metadata.container;
 try{await assert.rejects(probe.request({op:'call',module:'tetris.pieces',path:['hang']}),/deadline/);}finally{await probe.dispose();}
 const {stdout}=await promisify(execFile)('docker',['ps','-a','--filter','name='+name,'--format','{{.Names}}'],{windowsHide:true,timeout:10000});assert.equal(stdout.trim(),'');
});
