import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
const standalone=fileURLToPath(new URL('..',import.meta.url)),root=path.dirname(standalone);
const scratchRoot=path.join(root,'.integration');await fs.mkdir(scratchRoot,{recursive:true});
const data=await fs.mkdtemp(path.join(scratchRoot,'browser-'));
const reservation=createServer();reservation.listen(0,'127.0.0.1');await once(reservation,'listening');
const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
const env={...process.env,PORT:String(port),LANGVISION_DATA_DIR:data,LANGVISION_DB:path.join(data,'workspace.sqlite'),LANGVISION_LLAMA_AUTOSTART:'0'};
const server=spawn(process.execPath,['server/index.js'],{cwd:standalone,env,windowsHide:true,stdio:['ignore','pipe','pipe']});
let output='';server.stdout.on('data',x=>output+=x);server.stderr.on('data',x=>output+=x);
try{
  const base=`http://127.0.0.1:${port}`;let ready=false;
  for(let i=0;i<100;i++){
    if(server.exitCode!==null)throw new Error(output);
    try{ready=(await fetch(base+'/api/projects')).ok;}catch{}
    if(ready)break;await new Promise(resolve=>setTimeout(resolve,100));
  }
  if(!ready)throw new Error('Disposable app did not start: '+output);
  const artifactDirectory=path.join(root,'evidence','harness-v2',path.basename(data));
  const browser=spawn(process.execPath,['tests/shipready-browser.mjs'],{cwd:standalone,env:{...env,LANGVISION_BROWSER_FIXTURE:'1',LANGVISION_BASE_URL:base,LANGVISION_SCREENSHOT_DIR:artifactDirectory},windowsHide:true,stdio:'inherit'});
  const [code]=await once(browser,'exit');if(code!==0)throw new Error('Browser release smoke failed.');
  console.log('Browser evidence: '+artifactDirectory);
}finally{
  server.kill();await Promise.race([once(server,'exit'),new Promise(resolve=>setTimeout(resolve,3000))]);
  await fs.rm(data,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
