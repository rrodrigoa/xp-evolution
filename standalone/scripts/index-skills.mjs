#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import {createSkillCatalogStore} from '../server/skillCatalogStore.js';
import {inspectCorpus,applyCorpus} from '../server/skillCorpus.js';
import {slug} from '../server/skillCatalogCore.js';
const opts=Object.fromEntries(process.argv.slice(2).map(s=>s.replace(/^--/,'').split(/=(.*)/s).slice(0,2)));
if(!opts.root||!opts.db||!/^local-[a-z0-9-]{1,34}$/.test(opts['source-id']??'')){
  console.error('Usage: node scripts/index-skills.mjs --root=PATH --db=FILE --source-id=local-corpus [--apply=true] [--report=FILE]');process.exit(2);
}
const report=inspectCorpus(opts.root);
let outcome={dryRun:true,eligible:report.items.length,skipped:report.skipped.length,commit:report.commit};
if(opts.apply==='true'){
  const filename=path.resolve(opts.db);fs.mkdirSync(path.dirname(filename),{recursive:true});const db=new Database(filename);
  try{db.pragma('busy_timeout = 5000');db.pragma('journal_mode = WAL');
    outcome={dryRun:false,...applyCorpus(db,createSkillCatalogStore(db),report,{sourceId:opts['source-id'],repo:slug(path.basename(path.resolve(opts.root)))})};
  }finally{db.close();}
}
const result={...outcome,manifest:report.manifest,skipReport:report.skipped};
if(opts.report)fs.writeFileSync(path.resolve(opts.report),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(outcome,null,2));
console.log('No skills enabled. Review license and instruction provenance before explicit project activation.');
