import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {runContainer} from '../server/codingWorkspace.js';
import {protectedTetrisOracle} from './protected-tetris-oracle.mjs';
const root=path.resolve(fileURLToPath(new URL('../..',import.meta.url)));
export async function verifyTetrisCandidate(directory){
  const candidate=await fs.realpath(directory);
  if(!candidate.toLowerCase().startsWith((root+path.sep).toLowerCase()))throw new Error('Candidate must be inside this checkout.');
  const files=[];let bytes=0;
  async function collect(relative=''){
    for(const entry of await fs.readdir(path.join(candidate,relative),{withFileTypes:true})){
      if(entry.isSymbolicLink())throw new Error('Candidate symlinks are not accepted.');
      if(entry.name.startsWith('.')||entry.name==='__pycache__')continue;
      const name=path.join(relative,entry.name);
      if(entry.isDirectory())await collect(name);
      else if(entry.isFile()&&name.endsWith('.py')){
        const contents=await fs.readFile(path.join(candidate,name),'utf8');bytes+=Buffer.byteLength(contents);
        if(files.length>=100||bytes>1024*1024)throw new Error('Candidate exceeds acceptance snapshot bounds.');
        files.push({path:name.replaceAll('\\','/'),contents});
      }
    }
  }
  await collect();
  const oracles=['pieces','board','render','game','cli'];
  for(const name of oracles)files.push({path:'acceptance_'+name+'.py',contents:await fs.readFile(new URL('./oracles/tetris_'+name+'.py',import.meta.url),'utf8')});
  const result=await runContainer({image:'python:3.12-slim',shell:'bash',command:'python -m unittest -v '+oracles.map(n=>'acceptance_'+n).join(' '),files});
  const report=path.join(root,'.integration/tetris-acceptance/candidate-oracle-'+Date.now()+'.json');await fs.mkdir(path.dirname(report),{recursive:true});
  const protectedBehavior=await protectedTetrisOracle(files.filter(file=>file.path.startsWith('tetris/')));
  const effective={...result,exitCode:result.exitCode===0&&protectedBehavior.passed?0:result.exitCode||1};
  const evidence={...effective,protectedBehavior,sourceHashes:files.map(f=>({path:f.path,sha256:createHash('sha256').update(f.contents).digest('hex')}))};
  await fs.writeFile(report,JSON.stringify(evidence,null,2));await fs.writeFile(path.join(path.dirname(report),'candidate-oracle.json'),JSON.stringify(evidence,null,2));
  return {...effective,protectedBehavior,report};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const result=await verifyTetrisCandidate(process.argv[2]??path.join(root,'deliverables/tetris'));
  console.log(JSON.stringify({exitCode:result.exitCode,summary:result.stderr.slice(-450),report:result.report}));
  if(result.exitCode!==0)process.exitCode=1;
}
