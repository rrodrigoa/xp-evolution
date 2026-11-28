import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {CODE_MODE_INSTRUCTIONS} from '../shared/codeModeProtocol.js';
const root=path.resolve(fileURLToPath(new URL('..',import.meta.url)));
const hash=value=>createHash('sha256').update(value).digest('hex');
/** Capture once at service startup. This is provenance, never authority or a test pass. */
export async function runtimeSourceManifest(){
 const files=[];let bytes=0;
 async function collect(relative){
  for(const entry of await fs.readdir(path.join(root,relative),{withFileTypes:true})){
   if(entry.name.startsWith('.'))continue;
   const name=relative+'/'+entry.name;
   if(entry.isSymbolicLink())throw new Error('Runtime source manifest rejects linked source');
   if(entry.isDirectory())await collect(name);
   else if(/\.(?:[cm]?js|jsx|tsx?|py|cs|css|json)$/.test(name)&&!/(?:\.test\.|\.regression\.)/.test(name))await add(name);
  }
 }
 async function add(name){
  if(files.length>=2000)throw new Error('Runtime source inventory exceeds bound');
  const data=await fs.readFile(path.join(root,name));bytes+=data.length;if(bytes>32*1024*1024)throw new Error('Runtime source inventory exceeds byte bound');
  files.push({path:name,sha256:hash(data),bytes:data.length});
 }
 for(const directory of ['server','shared','client/src'])await collect(directory);
 for(const name of ['package.json','package-lock.json'])await add(name);
 files.sort((a,b)=>a.path.localeCompare(b.path));
 return {schemaVersion:1,capturedAt:new Date().toISOString(),files,sha256:hash(JSON.stringify(files)),globalInstructionsHash:hash(CODE_MODE_INSTRUCTIONS),node:process.version};
}
export function toolContractManifest(tools){
 return tools.map(tool=>({name:tool.name,version:tool.version??null,risk:tool.risk??null,inputHash:hash(JSON.stringify(tool.schema??null)),nativeInputHash:hash(JSON.stringify(tool.nativeSchema??null))})).sort((a,b)=>a.name.localeCompare(b.name));
}
