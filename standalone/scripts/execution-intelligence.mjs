// Operator/Codex CLI only. No graph activation, tool registration, or elevation.
import {readFileSync,existsSync} from 'node:fs';import path from 'node:path';
import Database from 'better-sqlite3';
import {createExecutionIntelligenceStore} from '../server/executionIntelligenceStore.js';
import {createHarnessCandidateStore} from '../server/harnessCandidateStore.js';
import {validatePrimitiveAgent} from '../shared/primitiveAgentModel.js';
const [command,...args]=process.argv.slice(2);
const opts=Object.fromEntries(args.map(arg=>{const i=arg.indexOf('=');if(!arg.startsWith('--')||i<3)throw new Error('Use --name=value.');return [arg.slice(2,i),arg.slice(i+1)];}));
let db;
try{
  if(!opts.db||!opts.workspace||!existsSync(path.resolve(opts.db)))throw new Error('Specify --db=existing-workspace.sqlite and --workspace=ID.');
  db=new Database(path.resolve(opts.db),{fileMustExist:true});db.pragma('busy_timeout=5000');
  const store=createExecutionIntelligenceStore(db);
  let result;
  if(command==='record'){
    if(!opts.kind||!opts.file)throw new Error('record requires --kind and --file (JSON with redacted metadata, not raw logs).');
    result=store.record(opts.kind,JSON.parse(readFileSync(opts.file,'utf8')),{workspaceId:opts.workspace,author:'operator-codex'});
  }else if(command==='list'||command==='export') result=store.list(opts.workspace,{kind:opts.kind??null,runId:opts.run??null,author:opts.author??null,limit:Number(opts.limit??100)});
  else if(command==='get')result=store.get(opts.workspace,opts.kind,opts.id);
  else if(command==='candidates'||command==='candidate'){const candidates=createHarnessCandidateStore(db,{validate:validatePrimitiveAgent});result=command==='candidates'?candidates.list(opts.workspace):candidates.get(opts.workspace,opts.id);}
  else throw new Error('Commands: record, list, get, export, candidates, candidate. No promotion authority.');
  process.stdout.write(JSON.stringify(result,null,2)+'\n');
}catch(error){process.stderr.write(JSON.stringify({error:error.message})+'\n');process.exitCode=1;}finally{db?.close();}
