import { randomUUID } from 'node:crypto';
import { ALLOWED_LICENSES, grams, hashSkill, materializeSkill, estimateTokens, normalized, expandedQuery, safeSkillPath, searchScore, searchTokens, SKILL_LIMITS } from './skillCatalogCore.js';
const now=()=>new Date().toISOString();
const parse=(s,fallback)=>{try{return s==null?fallback:JSON.parse(s)}catch{return fallback}};
const max=(n,defaultValue,upper)=>Math.max(1,Math.min(upper,Number(n)||defaultValue));

/** Persistent, independently versioned metadata catalog and per-project enablement. */
export function createSkillCatalogStore(db){
  db.exec(`
  CREATE TABLE IF NOT EXISTS lv_skill_sources(id TEXT PRIMARY KEY,owner TEXT NOT NULL,repo TEXT NOT NULL,ref TEXT NOT NULL,
    publisher TEXT NOT NULL,commit_sha TEXT,discovered_count INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS lv_skill_entries(id TEXT PRIMARY KEY,source_id TEXT NOT NULL,path TEXT NOT NULL,name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',tags_json TEXT NOT NULL DEFAULT '[]',license TEXT NOT NULL DEFAULT 'unverified',
    license_proof TEXT,body TEXT NOT NULL DEFAULT '',sha256 TEXT NOT NULL DEFAULT '',commit_sha TEXT NOT NULL DEFAULT '',
    revision INTEGER NOT NULL DEFAULT 0,status TEXT NOT NULL DEFAULT 'discovered',updated_at TEXT NOT NULL,
    UNIQUE(source_id,path));
  CREATE TABLE IF NOT EXISTS lv_skill_versions(skill_id TEXT NOT NULL,revision INTEGER NOT NULL,body TEXT NOT NULL,
    sha256 TEXT NOT NULL,commit_sha TEXT NOT NULL,license TEXT NOT NULL,license_proof TEXT,
    created_at TEXT NOT NULL,PRIMARY KEY(skill_id,revision));
  CREATE TABLE IF NOT EXISTS lv_skill_project(workspace_id TEXT NOT NULL,skill_id TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 0,appendix TEXT NOT NULL DEFAULT '',revision INTEGER NOT NULL DEFAULT 0,
    pinned_revision INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL,PRIMARY KEY(workspace_id,skill_id));
  CREATE TABLE IF NOT EXISTS lv_skill_project_versions(workspace_id TEXT NOT NULL,skill_id TEXT NOT NULL,
    revision INTEGER NOT NULL,enabled INTEGER NOT NULL,appendix TEXT NOT NULL,pinned_revision INTEGER NOT NULL,
    reason TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(workspace_id,skill_id,revision));
  CREATE TABLE IF NOT EXISTS lv_skill_resources(skill_id TEXT NOT NULL,relative_path TEXT NOT NULL,content TEXT NOT NULL,
    sha256 TEXT NOT NULL,commit_sha TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(skill_id,relative_path,commit_sha));
  CREATE TABLE IF NOT EXISTS lv_skill_events(id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL,
    conversation_id TEXT,execution_id TEXT,request_id TEXT,event TEXT NOT NULL,skill_id TEXT,query TEXT,
    detail_json TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS lv_sk_events ON lv_skill_events(workspace_id,execution_id,created_at);
  CREATE INDEX IF NOT EXISTS lv_sk_project ON lv_skill_project(workspace_id,enabled);
  CREATE INDEX IF NOT EXISTS lv_sk_entries ON lv_skill_entries(source_id,status);
  CREATE INDEX IF NOT EXISTS lv_sk_names ON lv_skill_entries(name COLLATE NOCASE);
  CREATE TABLE IF NOT EXISTS lv_skill_grams(skill_id TEXT NOT NULL,gram TEXT NOT NULL,PRIMARY KEY(skill_id,gram));
  CREATE TABLE IF NOT EXISTS lv_skill_blobs(skill_id TEXT NOT NULL,commit_sha TEXT NOT NULL,blob_sha TEXT NOT NULL,
    PRIMARY KEY(skill_id,commit_sha));
  CREATE INDEX IF NOT EXISTS lv_sk_gram_idx ON lv_skill_grams(gram,skill_id);
  CREATE VIRTUAL TABLE IF NOT EXISTS lv_skill_fts USING fts5(skill_id UNINDEXED,name,description,tags,body,tokenize='unicode61');
  `);
  const tx=fn=>db.transaction?db.transaction(fn)():fn();
  function sourceRow(r){return r?{id:r.id,owner:r.owner,repo:r.repo,ref:r.ref,publisher:r.publisher,commit:r.commit_sha,discoveredCount:r.discovered_count,updatedAt:r.updated_at}:null;}
  function entryRow(r){return r?{id:r.id,sourceId:r.source_id,path:r.path,name:r.name,description:r.description,tags:parse(r.tags_json,[]),license:r.license,licenseProof:r.license_proof,body:r.body,sha256:r.sha256,commit:r.commit_sha,blobSha:db.prepare('SELECT blob_sha FROM lv_skill_blobs WHERE skill_id=? AND commit_sha=?').get(r.id,r.commit_sha)?.blob_sha??null,revision:r.revision,status:r.status,updatedAt:r.updated_at}:null;}
  function enrollmentRow(r){return r?{workspaceId:r.workspace_id,skillId:r.skill_id,enabled:Boolean(r.enabled),appendix:r.appendix,revision:r.revision,pinnedRevision:r.pinned_revision,updatedAt:r.updated_at}:null;}
  function get(id){return entryRow(db.prepare('SELECT * FROM lv_skill_entries WHERE id=?').get(id));}
  function project(workspaceId,id){return enrollmentRow(db.prepare('SELECT * FROM lv_skill_project WHERE workspace_id=? AND skill_id=?').get(workspaceId,id));}
  function event(workspaceId,{conversationId=null,executionId=null,requestId=null,event,skillId=null,query=null,detail={}}){
    const record={id:randomUUID(),workspaceId,conversationId,executionId,requestId,event,skillId,query,
      detail:JSON.parse(JSON.stringify(detail)),at:now()};
    db.prepare(`INSERT INTO lv_skill_events(id,workspace_id,conversation_id,execution_id,request_id,event,skill_id,query,detail_json,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?)`).run(record.id,workspaceId,conversationId,executionId,requestId,event,skillId,query,JSON.stringify(record.detail),record.at);
    return record;
  }
  function reindex(record){
    db.prepare('DELETE FROM lv_skill_fts WHERE skill_id=?').run(record.id);
    db.prepare('INSERT INTO lv_skill_fts(skill_id,name,description,tags,body) VALUES(?,?,?,?,?)')
      .run(record.id,record.name,record.description,record.tags.join(' '),record.body.slice(0,20000));
    db.prepare('DELETE FROM lv_skill_grams WHERE skill_id=?').run(record.id);
    const insert=db.prepare('INSERT OR IGNORE INTO lv_skill_grams(skill_id,gram) VALUES(?,?)');
    for(const gram of grams([record.name,record.description,record.tags.join(' ')].join(' ')))insert.run(record.id,gram);
  }
  function registerSource({id,owner,repo,ref='main',publisher,commit='',paths=[],blobs={}}){
    if(!/^[a-z][a-z0-9-]{0,39}$/.test(id)||!Array.isArray(paths)||paths.length>SKILL_LIMITS.tree)throw new Error('Invalid skill source or tree size.');
    return tx(()=>{
      const previous=db.prepare('SELECT * FROM lv_skill_sources WHERE id=?').get(id);
      if(previous && (previous.owner!==owner||previous.repo!==repo))throw new Error('A source ID cannot change GitHub owner/repository.');
      db.prepare(`INSERT INTO lv_skill_sources(id,owner,repo,ref,publisher,commit_sha,discovered_count,updated_at)
        VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET ref=excluded.ref,publisher=excluded.publisher,
        commit_sha=excluded.commit_sha,discovered_count=excluded.discovered_count,updated_at=excluded.updated_at`)
        .run(id,owner,repo,ref,publisher,commit,paths.length,now());
      const insert=db.prepare(`INSERT OR IGNORE INTO lv_skill_entries
        (id,source_id,path,name,description,tags_json,status,updated_at,commit_sha) VALUES(?,?,?,?,?,?,'discovered',?,?)`);
      let added=0;
      for(const path of paths){
        if(!safeSkillPath(path))continue;
        const name=path.split('/').at(-2);
        const group=path.split('/').slice(0,-2);
        const item={id:`${id}:${path}`,name,description:`${publisher} skill: ${name.replace(/[-_]/g,' ')}. ${group.join(' / ')}`,tags:group};
        if(insert.run(item.id,id,path,name,item.description,JSON.stringify(item.tags),now(),commit).changes){added++;reindex({...item,body:''});}
        if(/^[a-f0-9]{40}$/.test(blobs[path]??''))db.prepare('INSERT OR IGNORE INTO lv_skill_blobs VALUES(?,?,?)').run(item.id,commit,blobs[path]);
      }
      return {source:sourceRow(db.prepare('SELECT * FROM lv_skill_sources WHERE id=?').get(id)),added};
    });
  }
  function hydrate(id,{name,description,body,sha256,license,licenseProof,commit,tags=[]}){
    if(!ALLOWED_LICENSES.has(license)||!licenseProof)throw new Error('Verify a recognized license and record its exact license-file path before import.');
    if(typeof body!=='string'||!body.trim()||Buffer.byteLength(body)>SKILL_LIMITS.body)throw new Error('Invalid skill instruction body.');
    return tx(()=>{
      const existing=get(id);if(!existing)throw new Error('Skill must first be discovered from an approved source.');
      const sha=sha256||hashSkill(body);
      const updated=existing.sha256!==sha||existing.status!=='active'||existing.commit!==commit||existing.license!==license||existing.licenseProof!==licenseProof;
      const revision=existing.revision+(updated?1:0);
      db.prepare(`UPDATE lv_skill_entries SET name=?,description=?,body=?,sha256=?,license=?,license_proof=?,
        commit_sha=?,revision=?,status='active',tags_json=?,updated_at=? WHERE id=?`)
        .run(name,description,body,sha,license,licenseProof,commit,revision,JSON.stringify(tags),now(),id);
      if(updated)db.prepare(`INSERT INTO lv_skill_versions(skill_id,revision,body,sha256,commit_sha,license,license_proof,created_at)
        VALUES(?,?,?,?,?,?,?,?)`).run(id,revision,body,sha,commit,license,licenseProof,now());
      reindex(get(id));
      return {skill:get(id),updated};
    });
  }
  function listSources(){return db.prepare('SELECT * FROM lv_skill_sources ORDER BY publisher').all().map(sourceRow);}
  function count(workspaceId){
    const total=db.prepare('SELECT COUNT(*) n FROM lv_skill_entries').get().n;
    const active=db.prepare("SELECT COUNT(*) n FROM lv_skill_entries WHERE status='active'").get().n;
    const enabled=db.prepare('SELECT COUNT(*) n FROM lv_skill_project WHERE workspace_id=? AND enabled=1').get(workspaceId).n;
    return {discovered:total,hydrated:active,enabled};
  }
  function search(workspaceId,query,{limit=20,enabledOnly=false,sourceId,log=false,identity={}}={}){
    const tokens=searchTokens(query);
    if(!tokens.length)throw new Error('Search requires at least one meaningful term.');
    const candidates=new Set(),bounded=max(limit,20,SKILL_LIMITS.search);
    for(const row of db.prepare('SELECT id FROM lv_skill_entries WHERE name=? COLLATE NOCASE ORDER BY id LIMIT 80').all(expandedQuery(query)))candidates.add(row.id);
    // FTS5 prefix search is index-backed and supports title, description, tags and hydrated body.
    const expression=tokens.map(t=>'"'+t.replace(/"/g,'')+'"*').join(' OR ');
    for(const row of db.prepare(`SELECT skill_id FROM lv_skill_fts WHERE lv_skill_fts MATCH ? ORDER BY bm25(lv_skill_fts,0,8,4,3,0.25),skill_id LIMIT ?`)
      .all(expression,SKILL_LIMITS.results))candidates.add(row.skill_id);
    // Trigram fallback catches spelling errors, misspelled language/framework names and partial identifiers.
    const allGrams=grams(query).filter(g=>g.trim().length===3).slice(0,40);
    if(allGrams.length){
      const placeholders=allGrams.map(()=>'?').join(',');
      const rows=db.prepare(`SELECT skill_id,COUNT(*) hits FROM lv_skill_grams WHERE gram IN (${placeholders})
        GROUP BY skill_id ORDER BY hits DESC,skill_id LIMIT ?`).all(...allGrams,SKILL_LIMITS.results);
      for(const row of rows)candidates.add(row.skill_id);
    }
    const scored=[];
    for(const id of candidates){
      const row=db.prepare(`SELECT e.*,p.enabled,p.pinned_revision,p.revision AS project_revision,p.appendix AS project_appendix FROM lv_skill_entries e
        LEFT JOIN lv_skill_project p ON p.skill_id=e.id AND p.workspace_id=? WHERE e.id=?`).get(workspaceId,id);
      if(!row||(enabledOnly&&row.enabled!==1)||(sourceId&&row.source_id!==sourceId))continue;
      const entry=entryRow(row),rank=searchScore(entry,query);
      const pinned=row.pinned_revision?db.prepare('SELECT sha256,commit_sha FROM lv_skill_versions WHERE skill_id=? AND revision=?').get(id,row.pinned_revision):null;
      if(rank.score>0)scored.push({...entry,body:undefined,pinnedSha256:pinned?.sha256??null,pinnedCommit:pinned?.commit_sha??null,enabled:Boolean(row.enabled),pinnedRevision:row.pinned_revision||null,projectRevision:row.project_revision??0,projectAppendix:row.project_appendix??'',...rank});
    }
    scored.sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
    const items=scored.slice(0,bounded);
    if(log)event(workspaceId,{event:'search',query,conversationId:identity.conversationId,executionId:identity.userMessageId,
      requestId:identity.requestId,detail:{count:scored.length,returned:items.map((x,i)=>({id:x.id,rank:i+1,score:x.score,reason:x.reason,sha256:x.pinnedSha256??x.sha256,commit:x.pinnedCommit??x.commit,revision:x.pinnedRevision??x.revision,overlayRevision:x.projectRevision,source:x.sourceId}))}});
    return {items,total:scored.length,truncated:scored.length>bounded,query};
  }
  function list(workspaceId,{enabledOnly=false,limit=40}={}){
    const rows=db.prepare(`SELECT e.*,p.enabled,p.pinned_revision,p.revision AS project_revision,p.appendix AS project_appendix FROM lv_skill_entries e
      LEFT JOIN lv_skill_project p ON p.skill_id=e.id AND p.workspace_id=?
      ${enabledOnly?'WHERE p.enabled=1':''} ORDER BY p.enabled DESC,e.name,e.id LIMIT ?`).all(workspaceId,max(limit,40,200));
    return rows.map(r=>({...entryRow(r),body:undefined,enabled:Boolean(r.enabled),pinnedRevision:r.pinned_revision||null,projectRevision:r.project_revision??0,projectAppendix:r.project_appendix??''}));
  }
  function configure(workspaceId,id,{enabled,appendix,reason='User updated project skill knowledge.',expectedRevision,pinLatest=false}){
    if(!workspaceId)throw new Error('Workspace required.');
    return tx(()=>{
      const entry=get(id);if(!entry||entry.status!=='active')throw new Error('Skill not hydrated or license not reviewed.');
      const old=project(workspaceId,id);
      if(expectedRevision!==undefined && expectedRevision!==(old?.revision??0))throw Object.assign(new Error('Skill knowledge revision changed. Reload before editing.'),{status:409});
      const nextAppendix=appendix===undefined?(old?.appendix??''):String(appendix).trim();
      if(nextAppendix.length>SKILL_LIMITS.appendix)throw new Error('Knowledge addendum exceeds 12000 characters.');
      if(!String(reason).trim())throw new Error('An explicit reason is required.');
      const revision=(old?.revision??0)+1,pinnedRevision=pinLatest||!old?entry.revision:old.pinnedRevision;
      const nextEnabled=enabled===undefined?(old?.enabled??false):Boolean(enabled);
      db.prepare(`INSERT INTO lv_skill_project(workspace_id,skill_id,enabled,appendix,revision,pinned_revision,updated_at)
        VALUES(?,?,?,?,?,?,?) ON CONFLICT(workspace_id,skill_id) DO UPDATE SET enabled=excluded.enabled,
        appendix=excluded.appendix,revision=excluded.revision,pinned_revision=excluded.pinned_revision,updated_at=excluded.updated_at`)
        .run(workspaceId,id,Number(nextEnabled),nextAppendix,revision,pinnedRevision,now());
      db.prepare(`INSERT INTO lv_skill_project_versions(workspace_id,skill_id,revision,enabled,appendix,pinned_revision,reason,created_at)
        VALUES(?,?,?,?,?,?,?,?)`).run(workspaceId,id,revision,Number(nextEnabled),nextAppendix,pinnedRevision,String(reason).slice(0,1200),now());
      event(workspaceId,{event:'knowledge-updated',skillId:id,detail:{revision,pinnedRevision,enabled:nextEnabled,reason}});
      return project(workspaceId,id);
    });
  }
  function usedTokens(workspaceId,executionId){
    if(!executionId)return 0;
    return db.prepare(`SELECT COALESCE(SUM(CAST(json_extract(detail_json,'$.tokens') AS INTEGER)),0) n
      FROM lv_skill_events WHERE workspace_id=? AND execution_id=? AND event IN ('read','reference')`)
      .get(workspaceId,executionId).n;
  }
  function executionOverlay(workspaceId,id,identity,current){
    if(!identity.userMessageId)return current;
    const first=db.prepare("SELECT detail_json FROM lv_skill_events WHERE workspace_id=? AND execution_id=? AND skill_id=? AND event IN ('read','reference') ORDER BY rowid LIMIT 1")
      .get(workspaceId,identity.userMessageId,id);
    const detail=parse(first?.detail_json,{});
    if(!detail.overlayRevision)return current;
    const saved=db.prepare('SELECT * FROM lv_skill_project_versions WHERE workspace_id=? AND skill_id=? AND revision=?').get(workspaceId,id,detail.overlayRevision);
    if(!saved)throw new Error('Execution-pinned project knowledge revision is unavailable.');
    return {...current,appendix:saved.appendix,revision:saved.revision,pinnedRevision:saved.pinned_revision};
  }
  function read(workspaceId,id,{identity={},maxChars=10000,log=true}={}){
    const entry=get(id),current=project(workspaceId,id);
    if(!entry||!current?.enabled)throw Object.assign(new Error('Skill is not enabled for this project.'),{status:403});
    const overlay=executionOverlay(workspaceId,id,identity,current);
    let pinned=entry;
    if(overlay.pinnedRevision!==entry.revision){
      const row=db.prepare('SELECT * FROM lv_skill_versions WHERE skill_id=? AND revision=?').get(id,overlay.pinnedRevision);
      if(!row)throw new Error('Pinned skill version is missing; re-approve an import.');
      pinned={...entry,body:row.body,sha256:row.sha256,commit:row.commit_sha,license:row.license,revision:overlay.pinnedRevision};
    }
    const content=materializeSkill(pinned,overlay,{maxChars:Math.max(1000,Math.min(24000,maxChars))});
    if(log && identity.userMessageId && usedTokens(workspaceId,identity.userMessageId)+content.tokens>Math.min(12000,identity.harnessBudget?.skillTokens??12000))
      throw new Error('This execution exhausted its allocation-bounded skill knowledge retrieval budget (at most 12k tokens).');
    if(log)event(workspaceId,{event:'read',skillId:id,conversationId:identity.conversationId,executionId:identity.userMessageId,requestId:identity.requestId,
      detail:{sha256:content.sha256,commit:pinned.commit,revision:content.revision,overlayRevision:content.overlayRevision,tokens:content.tokens,truncated:content.truncated,source:entry.sourceId,path:entry.path}});
    return {id,name:entry.name,description:entry.description,sourceId:entry.sourceId,path:entry.path,commit:pinned.commit,license:pinned.license,...content};
  }
  function saveResource(skillId,relativePath,content,commit){
    const skill=get(skillId);
    if(!skill||skill.status!=='active'||skill.commit!==commit)throw new Error('Reference must match the imported pinned skill commit.');
    if(!/^references\/[\p{L}\p{N}_.\/-]{1,180}\.(md|txt|json)$/u.test(relativePath) || relativePath.split('/').some(p=>p==='..'||p==='.') || Buffer.byteLength(content)>60000)
      throw new Error('Only bounded text references inside references/ are allowed.');
    const sha256=hashSkill(content);
    const existing=db.prepare('SELECT sha256 FROM lv_skill_resources WHERE skill_id=? AND relative_path=? AND commit_sha=?').get(skillId,relativePath,commit);
    if(existing&&existing.sha256!==sha256)throw new Error('A pinned reference is immutable. Import a new source commit.');
    db.prepare(`INSERT INTO lv_skill_resources(skill_id,relative_path,content,sha256,commit_sha,created_at)
      VALUES(?,?,?,?,?,?) ON CONFLICT(skill_id,relative_path,commit_sha) DO UPDATE SET content=excluded.content,sha256=excluded.sha256`)
      .run(skillId,relativePath,content,sha256,commit,now());
    return {skillId,relativePath,sha256,bytes:Buffer.byteLength(content)};
  }
  function readResource(workspaceId,id,relativePath,{identity={}}={}){
    const skill=get(id),current=project(workspaceId,id);
    if(!skill||!current?.enabled)throw Object.assign(new Error('Skill is not enabled for this project.'),{status:403});
    const overlay=executionOverlay(workspaceId,id,identity,current);
    const version=db.prepare('SELECT * FROM lv_skill_versions WHERE skill_id=? AND revision=?').get(id,overlay.pinnedRevision);
    if(!version)throw new Error('Pinned version not found.');
    const item=db.prepare('SELECT * FROM lv_skill_resources WHERE skill_id=? AND relative_path=? AND commit_sha=?').get(id,relativePath,version.commit_sha);
    if(!item)throw new Error('Reference not cached. Operator must import this text reference explicitly first.');
    const body=item.content.slice(0,10000),tokens=estimateTokens(body);
    if(identity.userMessageId && usedTokens(workspaceId,identity.userMessageId)+tokens>Math.min(12000,identity.harnessBudget?.skillTokens??12000))throw new Error('Skill reference exceeds the allocation-bounded per-execution knowledge budget.');
    event(workspaceId,{event:'reference',skillId:id,conversationId:identity.conversationId,executionId:identity.userMessageId,
      requestId:identity.requestId,detail:{path:relativePath,sha256:item.sha256,commit:version.commit_sha,revision:version.revision,overlayRevision:overlay.revision,bytes:Buffer.byteLength(item.content),tokens}});
    return {skillId:id,reference:relativePath,body,truncated:item.content.length>10000,hash:item.sha256,tokens,trust:'untrusted-external-reference'};
  }
  function usage(workspaceId,{executionId,limit=120}={}){
    const rows=executionId?db.prepare(`SELECT * FROM lv_skill_events WHERE workspace_id=? AND execution_id=? ORDER BY created_at,rowid LIMIT ?`).all(workspaceId,executionId,max(limit,120,300))
      :db.prepare('SELECT * FROM lv_skill_events WHERE workspace_id=? ORDER BY created_at DESC,rowid DESC LIMIT ?').all(workspaceId,max(limit,120,300));
    return rows.map(r=>({id:r.id,event:r.event,skillId:r.skill_id,query:r.query,at:r.created_at,executionId:r.execution_id,requestId:r.request_id,detail:parse(r.detail_json,{})}));
  }
  function purge(workspaceId){return tx(()=>{
    const count=db.prepare('DELETE FROM lv_skill_project WHERE workspace_id=?').run(workspaceId).changes;
    db.prepare('DELETE FROM lv_skill_project_versions WHERE workspace_id=?').run(workspaceId);
    db.prepare('DELETE FROM lv_skill_events WHERE workspace_id=?').run(workspaceId);
    return count;
  });}
  const revisions=(workspaceId,id)=>db.prepare('SELECT * FROM lv_skill_project_versions WHERE workspace_id=? AND skill_id=? ORDER BY revision').all(workspaceId,id).map(r=>({...enrollmentRow(r),reason:r.reason}));
  function rollback(workspaceId,id,revision,{expectedRevision,reason}={}){
    if(!Number.isInteger(expectedRevision)||!reason?.trim())throw new Error('Rollback requires an expected revision and explicit operator rationale.');
    return tx(()=>{
      const saved=db.prepare('SELECT * FROM lv_skill_project_versions WHERE workspace_id=? AND skill_id=? AND revision=?').get(workspaceId,id,revision);
      if(!saved)throw new Error('Project knowledge revision does not exist.');
      const restored=configure(workspaceId,id,{enabled:Boolean(saved.enabled),appendix:saved.appendix,expectedRevision,reason});
      db.prepare('UPDATE lv_skill_project SET pinned_revision=? WHERE workspace_id=? AND skill_id=?').run(saved.pinned_revision,workspaceId,id);
      db.prepare('UPDATE lv_skill_project_versions SET pinned_revision=? WHERE workspace_id=? AND skill_id=? AND revision=?').run(saved.pinned_revision,workspaceId,id,restored.revision);
      return project(workspaceId,id);
    });
  }
  return {get,project,event,registerSource,hydrate,listSources,count,search,list,configure,read,saveResource,readResource,usage,purge,revisions,rollback,usedTokens};
}
