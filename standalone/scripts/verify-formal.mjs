import fs from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../..',import.meta.url));
const image='eclipse-temurin@sha256:d77e090ae1f6970c047b443c6f0a6c1358b0426d44432bb5a7753408cd43de0d';
const jar=path.join(root,'.integration','formal','tla2tools.jar');
const hash=data=>createHash('sha256').update(data).digest('hex');
assert.equal(hash(await fs.readFile(jar)),'936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88');
const source=await fs.readFile(path.join(root,'docs/evolution/HarnessPromotion.tla'),'utf8');
const config=await fs.readFile(path.join(root,'docs/evolution/HarnessPromotion.cfg'),'utf8');
const directory=await fs.mkdtemp(path.join(root,'evidence/harness-v2/formal/run-'));
async function check(name,text){
 const input=path.join(directory,name,'spec'),output=path.join(directory,name,'output');await fs.mkdir(input,{recursive:true});await fs.mkdir(output,{recursive:true});
 await fs.writeFile(path.join(input,'HarnessPromotion.tla'),text);await fs.writeFile(path.join(input,'HarnessPromotion.cfg'),config);
 const args=['run','--rm','--network','none','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges','--memory','512m','--cpus','2','--pids-limit','64','--user','65534:65534','--tmpfs','/tmp:rw,noexec,nosuid,size=64m',
  '--mount',`type=bind,source=${input},target=/spec,readonly`,'--mount',`type=bind,source=${path.dirname(jar)},target=/tools,readonly`,'--mount',`type=bind,source=${output},target=/out`,image,
  'java','-XX:+UseParallelGC','-Xmx256m','-cp','/tools/tla2tools.jar','tlc2.TLC','-workers','1','-metadir','/out/states','-config','/spec/HarnessPromotion.cfg','/spec/HarnessPromotion.tla'];
 let stdout='',stderr='',code=0;
 try{({stdout,stderr}=await promisify(execFile)('docker',args,{windowsHide:true,timeout:60000,maxBuffer:2*1024*1024}));}
 catch(error){stdout=error.stdout??'';stderr=error.stderr??'';code=error.code;}
 await fs.writeFile(path.join(output,'tlc.log'),stdout+stderr);
 return {code,sourceHash:hash(text),configHash:hash(config),logHash:hash(stdout+stderr),stdout,stderr};
}
const valid=await check('protected',source);
assert.equal(valid.code,0,valid.stdout+valid.stderr);assert.match(valid.stdout,/Model checking completed\. No error has been found\./);assert.match(valid.stdout,/[1-9]\d* distinct states found/);
const unsafe='UnsafePromote == /\\ state = "verifying" /\\ state\' = "active" /\\ activeRevision\' = revision /\\ UNCHANGED <<revision, checkedRevision, gatePassed, independentApproval, baselineRevision, repairs>>\n';
const altered=source.replace('Next == Implement',unsafe+'Next == UnsafePromote \\/ Implement');
assert.notEqual(altered,source);
const negative=await check('negative-control',altered);
assert.notEqual(negative.code,0);assert.match(negative.stdout,/Invariant NoUnverifiedPromotion is violated/);assert.match(negative.stdout,/State 2:/);
const result={passed:true,scope:'Bounded engineering/promotion specification; runtime phase correspondence remains a separate acceptance gate.',image,jarHash:hash(await fs.readFile(jar)),specHash:hash(source),configHash:hash(config),
 protected:{exitCode:valid.code,logHash:valid.logHash},negativeControl:{exitCode:negative.code,logHash:negative.logHash},at:new Date().toISOString()};
await fs.writeFile(path.join(directory,'verification.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({directory,...result}));
