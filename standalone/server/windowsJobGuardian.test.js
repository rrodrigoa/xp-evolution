import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {createWindowsJobGuardFactory} from './windowsJobGuardian.js';
const enabled=process.platform==='win32'&&process.env.LANGVISION_TEST_CONPTY==='1';
const alive=pid=>{try{process.kill(pid,0);return true;}catch{return false;}};
async function until(check,message,timeout=10000){const end=Date.now()+timeout;while(Date.now()<end){if(check())return;await delay(25);}assert.fail(message);}
async function start(onGuardian=()=>{}){
 const {spawn}=await import('node-pty');
 const shell=path.join(process.env.SystemRoot??'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
 const guard=createWindowsJobGuardFactory({onGuardian}),pty=guard(spawn(shell,['-NoLogo','-NoProfile'],{cwd:process.env.XP_EVOLUTION_TEST_ROOT,env:process.env,cols:100,rows:30,name:'xterm-256color',useConpty:true}));
 let output='';pty.onData(text=>{output=(output+text).slice(-131072);});await pty.ready;
 const command=Buffer.from('Start-Sleep -Seconds 120','utf16le').toString('base64');
 pty.write(`$xpGuardianChild=Start-Process -FilePath '${shell.replaceAll("'","''")}' -ArgumentList @('-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand','${command}') -WindowStyle Hidden -PassThru;Write-Output ('XP_CHILD='+$xpGuardianChild.Id)\r`);
 await until(()=>/XP_CHILD=(\d+)/.test(output),'Owned shell did not report its actual background child');
 const childPid=Number(/XP_CHILD=(\d+)/.exec(output)[1]);assert.ok(alive(childPid));return {pty,childPid};
}
test('real Windows job guardian verifies zero active processes after closing a ConPTY shell with a background child',{skip:!enabled,timeout:40000},async()=>{
 const {pty,childPid}=await start();try{
  const result=await pty.closeTree();assert.equal(result.verified,true);assert.equal(result.activeProcesses,0);assert.match(result.sourceHash,/^[a-f0-9]{64}$/);
  await until(()=>!alive(pty.pid)&&!alive(childPid),'Owned terminal process tree survived job termination');
 }finally{await pty.closeTree().catch(()=>{});}
});
test('natural parent exit also terminates its background descendants',{skip:!enabled,timeout:40000},async()=>{
 const {pty,childPid}=await start();try{pty.write('exit\r');assert.equal((await pty.processTreeClosed).verified,true);await until(()=>!alive(childPid),'Background child survived natural parent exit');}
 finally{await pty.closeTree().catch(()=>{});}
});
test('guardian crash kills its owned tree through job handle closure and never claims verified cleanup',{skip:!enabled,timeout:40000},async()=>{
 let helper;const {pty,childPid}=await start(process=>helper=process);try{
  helper.kill();await assert.rejects(pty.processTreeClosed,/without verified tree cleanup/);
  await until(()=>!alive(pty.pid)&&!alive(childPid),'Owned process survived guardian crash');
 }finally{await pty.closeTree().catch(()=>{});}
});
