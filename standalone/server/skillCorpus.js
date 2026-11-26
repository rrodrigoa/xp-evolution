import fs from 'node:fs';
import path from 'node:path';
import {hashSkill, detectedLicense, parseSkillDocument, safeSkillPath, SKILL_LIMITS} from './skillCatalogCore.js';

export function inspectCorpus(input) {
  const requested=path.resolve(input);
  if(fs.lstatSync(requested).isSymbolicLink())throw new Error('Corpus root must not be a link.');
  const root=fs.realpathSync.native(requested),items=[],skipped=[],seen=new Set();let visited=0;
  const inside=file=>file===root||file.startsWith(root+path.sep);
  const safe=file=>!fs.lstatSync(file).isSymbolicLink()&&inside(fs.realpathSync.native(file));
  function licenseFor(file){
    let dir=path.dirname(file);
    while(inside(dir)){
      const records=[];
      for(const name of ['LICENSE','LICENSE.txt','LICENSE.md']){
        const proof=path.join(dir,name);
        if(!fs.existsSync(proof))continue;
        if(!safe(proof)||!fs.lstatSync(proof).isFile()||fs.statSync(proof).size>25000)return {license:'unverified'};
        records.push({license:detectedLicense(fs.readFileSync(proof,'utf8')),proof:path.relative(root,proof).split(path.sep).join('/')});
      }
      if(records.length){const licenses=new Set(records.map(r=>r.license));return licenses.size===1&&!licenses.has('unverified')?records[0]:{license:'unverified'};}
      if(dir===root)break;dir=path.dirname(dir);
    }
    return {license:'unverified'};
  }
  function walk(dir,depth=0){
    if(depth>20)throw new Error('Corpus depth exceeds 20.');
    for(const name of fs.readdirSync(dir).sort()){
      if(['.git','node_modules','.venv'].includes(name))continue;
      if(++visited>100000)throw new Error('Corpus entry budget exceeded.');
      const file=path.join(dir,name),relative=path.relative(root,file).split(path.sep).join('/');
      if(!safe(file)){skipped.push({path:relative,reason:'link or reparse point'});continue;}
      const stat=fs.lstatSync(file);if(stat.isDirectory()){walk(file,depth+1);continue;}if(name!=='SKILL.md')continue;
      try{
        if(!safeSkillPath(relative)||stat.size>SKILL_LIMITS.body)throw new Error('invalid path or size');
        const key=relative.normalize('NFC').toLowerCase();if(seen.has(key))throw new Error('case or Unicode path collision');seen.add(key);
        const parsed=parseSkillDocument(fs.readFileSync(file,'utf8')),license=licenseFor(file);
        if(license.license==='unverified')throw new Error('license unverified; review nearest LICENSE scope');
        items.push({path:relative,...parsed,license:license.license,licenseProof:`local:${license.proof}`});
      }catch(error){skipped.push({path:relative,reason:error.message});}
      if(items.length>SKILL_LIMITS.tree)throw new Error('Corpus skill limit exceeded.');
    }
  }
  walk(root);
  const manifest=items.map(({path,sha256,license,licenseProof})=>({path,sha256,license,licenseProof}));
  return {items,skipped,manifest,commit:hashSkill(JSON.stringify(manifest)).slice(0,40),visited};
}

export function applyCorpus(db,catalog,report,{sourceId,repo,publisher='Locally reviewed corpus'}) {
  return db.transaction(()=>{
    catalog.registerSource({id:sourceId,owner:'local',repo,ref:'local-pinned',publisher,commit:report.commit,paths:report.items.map(i=>i.path)});
    for(const item of report.items)catalog.hydrate(`${sourceId}:${item.path}`,{...item,commit:report.commit});
    return {imported:report.items.length,skipped:report.skipped.length,commit:report.commit};
  })();
}
