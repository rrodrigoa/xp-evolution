import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import {inspectCorpus,applyCorpus} from './skillCorpus.js';
import {createSkillCatalogStore} from './skillCatalogStore.js';
const text='---\nname: fixture\ndescription: Synthetic test fixture only\n---\nNo executable content.';
function fixture(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'xp-corpus-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;}
function write(dir,file,content){const p=path.join(dir,file);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,content);}
test('actual Windows junction traversal is skipped and nearest unknown license blocks inheritance',t=>{
  const root=fixture(t),outside=fixture(t);
  write(root,'LICENSE','SPDX-License-Identifier: MIT');write(root,'good/SKILL.md',text);
  write(root,'private/LICENSE','SPDX-License-Identifier: LicenseRef-Private');write(root,'private/child/SKILL.md',text);
  write(outside,'SKILL.md',text);fs.symlinkSync(outside,path.join(root,'escape'),process.platform==='win32'?'junction':'dir');
  const report=inspectCorpus(root);assert.equal(report.items.length,1);assert.equal(report.skipped.length,2);
  assert.ok(report.skipped.some(s=>s.reason==='link or reparse point'));
});
test('1200 path synthetic scaling fixture has stable manifest, atomic rollback and no activation',t=>{
  const root=fixture(t);write(root,'LICENSE','SPDX-License-Identifier: MIT');
  for(let i=0;i<1200;i++)write(root,`skills/fixture-${i}/SKILL.md`,text.replace('name: fixture',`name: fixture-${i}`));
  const report=inspectCorpus(root);assert.equal(report.items.length,1200);assert.deepEqual(inspectCorpus(root).manifest,report.manifest);
  const db=new Database(':memory:');t.after(()=>db.close());const catalog=createSkillCatalogStore(db);
  let calls=0;const broken={...catalog,hydrate(...args){if(++calls===20)throw new Error('forced rollback');return catalog.hydrate(...args);}};
  assert.throws(()=>applyCorpus(db,broken,report,{sourceId:'local-fixture',repo:'fixtures'}),/forced rollback/);
  assert.equal(catalog.count('A').discovered,0);
  applyCorpus(db,catalog,report,{sourceId:'local-fixture',repo:'fixtures'});
  assert.equal(catalog.count('A').hydrated,1200);assert.equal(catalog.count('A').enabled,0);
  assert.equal(catalog.search('A','fixture-1199').items[0].name,'fixture-1199');
});
