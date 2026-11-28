import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomUUID,createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const scratch=fileURLToPath(new URL('../../.integration/test-tmp/',import.meta.url));
const fail=message=>Object.assign(new Error(message),{code:'PROTECTED_PROBE_FAILED'});
const hash=data=>createHash('sha256').update(data).digest('hex');
/** Host verifier only: assertions/expected answers never enter the candidate container.
 * Files are immutable snapshots, not a mount of the operator project or product.
 * This adapter grants no model tool, approval, or promotion capability. */
export async function createProtectedPythonProbe({files,signal,timeoutMs=30000}={}){
 if(!Array.isArray(files)||!files.length||files.length>100||!Number.isSafeInteger(timeoutMs)||timeoutMs<100||timeoutMs>60000)throw fail('Bounded candidate snapshot and deadline required');
 let size=0;const names=new Set();
 for(const file of files){
  if(typeof file.path!=='string'||!/^tetris\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.py$/.test(file.path)||names.has(file.path.toLowerCase())||typeof file.contents!=='string')throw fail('Only unique normalized tetris Python files are accepted');
  names.add(file.path.toLowerCase());size+=Buffer.byteLength(file.contents);if(size>1024*1024)throw fail('Candidate snapshot exceeds 1MiB');
 }
 const image=(await promisify(execFile)('docker',['image','inspect','python:3.12-slim','--format','{{.Id}}'],{windowsHide:true,timeout:10000,maxBuffer:1024})).stdout.trim();
 if(!/^sha256:[a-f0-9]{64}$/.test(image))throw fail('A pinned local Python image is required');
 await fs.mkdir(scratch,{recursive:true});const directory=await fs.mkdtemp(path.join(scratch,'protected-probe-'));
 const candidate=path.join(directory,'candidate'),oracle=path.join(directory,'oracle');await fs.mkdir(candidate);await fs.mkdir(oracle);
 const source=await fs.readFile(new URL('./protectedPythonProbe.py',import.meta.url));
 await fs.writeFile(path.join(oracle,'probe.py'),source);
 for(const file of files){const target=path.join(candidate,...file.path.split('/'));await fs.mkdir(path.dirname(target),{recursive:true});await fs.writeFile(target,file.contents,{flag:'wx'});}
 const name='xp-probe-'+randomUUID();
 const args=['run','--rm','--name',name,'--network','none','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges','--memory','512m','--cpus','2','--pids-limit','32','--user','65534:65534','--tmpfs','/tmp:rw,noexec,nosuid,size=16m',
  '--mount',`type=bind,source=${candidate},target=/candidate,readonly`,'--mount',`type=bind,source=${oracle},target=/oracle,readonly`,'-i',image,'python','-I','-u','/oracle/probe.py'];
 const child=spawn('docker',args,{windowsHide:true,shell:false,stdio:['pipe','pipe','pipe']});
 let pending=null,buffer='',stderr='',closed=false,sequence=0,termination=null;
 const inventory=files.map(file=>({path:file.path,sha256:hash(file.contents)})).sort((a,b)=>a.path.localeCompare(b.path));
 function reject(error){if(pending){clearTimeout(pending.timer);pending.reject(error);pending=null;}}
 async function dispose(){
  if(termination)return termination;closed=true;reject(fail('Probe closed'));
  termination=(async()=>{
   child.stdin.destroy();
   // Kill the owned container as well as its Docker client; a timed-out Python
   // child must not survive cancellation of the host verifier.
   await promisify(execFile)('docker',['rm','-f',name],{windowsHide:true,timeout:10000,maxBuffer:16384}).catch(()=>{});
   child.kill();signal?.removeEventListener('abort',abort);
   if(!path.resolve(directory).startsWith(path.resolve(scratch)+path.sep))throw fail('Unsafe probe cleanup path');
   await fs.rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});
  })();return termination;
 }
 const abort=()=>{reject(signal.reason??fail('Probe canceled'));void dispose();};
 child.stdout.setEncoding('utf8');child.stderr.setEncoding('utf8');
 child.stderr.on('data',text=>{stderr=(stderr+text).slice(-16384);});
 child.stdout.on('data',text=>{
  buffer+=text;
  if(Buffer.byteLength(buffer)>262145){reject(fail('Candidate emitted excessive protocol output'));void dispose();return;}
  while(buffer.includes('\n')){
   const end=buffer.indexOf('\n'),line=buffer.slice(0,end);buffer=buffer.slice(end+1);
   let value;try{value=JSON.parse(line);}catch{reject(fail('Candidate emitted non-protocol stdout; test claims are not evidence'));void dispose();return;}
   const valid=value&&pending&&value.id===pending.id&&typeof value.ok==='boolean'&&Object.keys(value).every(key=>['id','ok','result','error'].includes(key))&&(value.ok?Object.hasOwn(value,'result')&&!Object.hasOwn(value,'error'):value.error&&typeof value.error.type==='string'&&!Object.hasOwn(value,'result'));
   if(!valid){reject(fail('Candidate emitted a forged or out-of-order probe response'));void dispose();return;}
   const next=pending;pending=null;clearTimeout(next.timer);next.resolve(value);
  }
 });
 child.on('error',error=>{reject(fail('Probe runtime failed: '+error.code));void dispose();});
 child.on('exit',code=>{if(!closed){closed=true;reject(fail('Probe exited before a verified result: '+code));void dispose();}});
 child.stdin.on('error',error=>reject(fail('Probe input closed: '+error.code)));
 signal?.addEventListener('abort',abort,{once:true});
 async function request(command){
  signal?.throwIfAborted();if(closed||pending)throw fail('Probe unavailable or already executing');
  const id='probe-'+(++sequence)+'-'+randomUUID(),line=JSON.stringify({...command,id})+'\n';
  if(Buffer.byteLength(line)>131072)throw fail('Probe request exceeds limit');
  return new Promise((resolve,rejectPromise)=>{
   const timer=setTimeout(()=>{reject(fail('Probe deadline exceeded'));void dispose();},timeoutMs);
   pending={id,resolve,reject:rejectPromise,timer};child.stdin.write(line);
  });
 }
 const metadata={oracleHash:hash(source),candidateHash:hash(JSON.stringify(inventory)),inventory,container:name,runtimeImage:image};
 try{const ready=await request({op:'ping'});if(!ready.ok||ready.result.protocol!==1)throw fail('Probe did not become ready');}
 catch(error){await dispose();throw error;}
 return {request,dispose,metadata,diagnostics:()=>({requests:sequence,stderrBytes:Buffer.byteLength(stderr),closed})};
}
