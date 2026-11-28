import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {protectedTetrisOracle} from '../tests/protected-tetris-oracle.mjs';
const root=path.resolve(fileURLToPath(new URL('../..',import.meta.url)));
const candidate=await fs.realpath(process.argv[2]??path.join(root,'deliverables/tetris'));
if(!candidate.toLowerCase().startsWith((root+path.sep).toLowerCase()))throw new Error('Candidate must remain inside this checkout');
const files=[];
async function collect(relative='tetris'){
 for(const entry of await fs.readdir(path.join(candidate,relative),{withFileTypes:true})){
  if(entry.isSymbolicLink())throw new Error('Candidate links are forbidden');
  if(entry.name==='__pycache__'||entry.name.startsWith('.'))continue;
  const name=relative+'/'+entry.name;
  if(entry.isDirectory())await collect(name);
  else if(entry.isFile()&&name.endsWith('.py'))files.push({path:name,contents:await fs.readFile(path.join(candidate,name),'utf8')});
 }
}
await collect();
const report=await protectedTetrisOracle(files);
const directory=path.join(root,'.integration/tetris-acceptance');await fs.mkdir(directory,{recursive:true});
const destination=path.join(directory,'protected-oracle-'+Date.now()+'.json');
await fs.writeFile(destination,JSON.stringify({...report,candidate,at:new Date().toISOString()},null,2));
console.log(JSON.stringify({passed:report.passed,cases:report.outcomes.length,assertions:report.assertions,failures:report.outcomes.filter(o=>o.status!=='passed'),report:destination}));
if(!report.passed)process.exitCode=1;
