import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
const fail=message=>Object.assign(new Error(message),{code:'PTY_PROCESS_GUARD'});
/** Captured once by the trusted driver. This is process lifetime management,
 * not a Windows account/filesystem sandbox or a new model capability. */
export function createWindowsJobGuardFactory({onGuardian=()=>{}}={}){
 if(process.platform!=='win32')throw fail('Windows Job Objects require Windows.');
 const source=fs.readFileSync(new URL('./native/WindowsJobGuardian.cs',import.meta.url),'utf8');
 const sourceHash=createHash('sha256').update(source).digest('hex');
 const ptyVersion=JSON.parse(fs.readFileSync(new URL('../node_modules/node-pty/package.json',import.meta.url),'utf8')).version;
 if(ptyVersion!=='1.1.0')throw fail('The reviewed process cleanup adapter requires node-pty 1.1.0.');
 const executable=path.join(process.env.SystemRoot??'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
 if(!fs.existsSync(executable))throw fail('Windows PowerShell is required for the process guardian.');
 const tempRoot=path.join(process.env.XP_EVOLUTION_TEST_ROOT??process.env.LANGVISION_DATA_DIR??fileURLToPath(new URL('../data/',import.meta.url)),'.langvision-job-guardian');fs.mkdirSync(tempRoot,{recursive:true});
 const program='$ErrorActionPreference="Stop";[Console]::InputEncoding=[Text.Encoding]::UTF8;[Console]::OutputEncoding=[Text.Encoding]::UTF8;$request=ConvertFrom-Json ([Console]::ReadLine());Add-Type -TypeDefinition $request.source;exit ([XPEvolution.WindowsJobGuardian]::Run([int]$request.pid,[string]$request.nonce))';
 const encoded=Buffer.from(program,'utf16le').toString('base64');
 const env=Object.fromEntries(Object.entries(process.env).filter(([name])=>/^(path|pathext|systemroot|windir|programfiles|programfiles\(x86\)|comspec)$/i.test(name)));Object.assign(env,{TEMP:tempRoot,TMP:tempRoot});
 return pty=>{
  if(!Number.isSafeInteger(pty.pid)||pty.pid<1||pty.pid>2147483647)throw fail('The owned ConPTY process ID is invalid.');
  const pid=pty.pid,nonce=randomUUID(),originalKill=pty.kill.bind(pty);
  const agent=pty._agent;
  if(!agent?._useConpty||agent._useConptyDll||typeof agent._getConsoleProcessList!=='function'||typeof agent.kill!=='function'||typeof pty._close!=='function'){originalKill();throw fail('The pinned ConPTY cleanup contract changed.');}
  const helper=spawn(executable,['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',encoded],{windowsHide:true,shell:false,env,stdio:['pipe','pipe','pipe']});
  onGuardian(helper);
  let buffer='',diagnostic='',readySeen=false,closedSeen=false,stopping=false,exited=false,stopTimer;
  let readyResolve,readyReject,closedResolve,closedReject;
  const ready=new Promise((resolve,reject)=>{readyResolve=resolve;readyReject=reject;}),closed=new Promise((resolve,reject)=>{closedResolve=resolve;closedReject=reject;});
  void ready.catch(()=>{});void closed.catch(()=>{});
  function reject(message){const error=fail(message);readyReject(error);closedReject(error);}
  const fallback=()=>{try{originalKill();}catch{}};
  const startup=setTimeout(()=>{reject('The process guardian did not confirm assignment in 20 seconds.');helper.kill();if(!readySeen)fallback();},20000);
  helper.stdout.setEncoding('utf8');helper.stderr.setEncoding('utf8');
  helper.stderr.on('data',text=>{diagnostic=(diagnostic+text).slice(-4096);});
  helper.stdout.on('data',text=>{
   buffer+=text;if(buffer.length>8192){reject('Process guardian output exceeded its bound.');helper.kill();return;}
   while(buffer.includes('\n')){
    const at=buffer.indexOf('\n'),line=buffer.slice(0,at).replace(/^\uFEFF/,'').trim();buffer=buffer.slice(at+1);if(!line)continue;
    let event;try{event=JSON.parse(line);}catch{reject('Invalid process guardian response.');helper.kill();return;}
    if(event.phase==='failed'){reject('Windows process guardian failed ('+event.code+').');continue;}
    if(event.pid!==pid||event.nonce!==nonce){reject('Process guardian identity mismatch.');helper.kill();return;}
    if(event.phase==='ready'){readySeen=true;clearTimeout(startup);readyResolve({kind:'windows-job-object',sourceHash,pid});}
    else if(event.phase==='closed'&&event.active===0)closedSeen=true;
    else {reject('Unexpected process guardian state.');helper.kill();}
   }
  });
  helper.on('error',error=>{clearTimeout(startup);reject('Process guardian could not start: '+error.code);if(!readySeen)fallback();});
  helper.on('close',code=>{exited=true;clearTimeout(startup);clearTimeout(stopTimer);exitListener.dispose();
   if(readySeen){
    // Per-instance adapter for the pinned dependency: the kernel job owns and
    // terminates the tree. Suppress its redundant, racy PID enumeration helper,
    // then release the native pseudoconsole and I/O worker without readiness
    // deferral (the parent can exit before emitting its first prompt).
    agent._getConsoleProcessList=()=>Promise.resolve([]);
    try{pty._close();agent.kill();}catch{reject('The ConPTY native handles could not be released.');return;}
   }
   if(code===0&&readySeen&&closedSeen)closedResolve({verified:true,kind:'windows-job-object',sourceHash,activeProcesses:0});
   else {reject('Process guardian exited without verified tree cleanup ('+code+').'+(diagnostic?' Compiler/runtime diagnostic available.':''));if(!readySeen)fallback();}
  });
  helper.stdin.on('error',()=>{});helper.stdin.write(JSON.stringify({pid,nonce,source})+'\n');
  function stop(){if(!stopping&&!exited){stopping=true;helper.stdin.end();stopTimer=setTimeout(()=>{reject('Process tree cleanup exceeded seven seconds.');helper.kill();},7000);}return closed;}
  const exitListener=pty.onExit(()=>{void stop();});
  pty.ready=ready;pty.processTreeClosed=closed;pty.closeTree=stop;pty.kill=stop;return pty;
 };
}
