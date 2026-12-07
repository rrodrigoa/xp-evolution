import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const hex = /^[a-f0-9]{64}$/;
const fail = (code, message) => { throw Object.assign(new Error(message), { code }); };
const checkId = value => { if (typeof value !== 'string' || !hex.test(value)) fail('INVALID_ID', 'Expected content digest'); return value; };
function canonical(value) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && Object.getPrototypeOf(value) === Object.prototype) return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  fail('INVALID_JSON', 'Journal accepts plain JSON only');
}
export const recoveryDigest = value => sha(canonical(value));
function safePath(p) {
  if (typeof p !== 'string' || !p || p.length > 512 || p.split('/').some(x => !x || x === '.' || x === '..' || /[\\:\x00-\x1f<>"|?*]/.test(x) || /[. ]$/.test(x) || /^(?:\.git|\.env(?:\..*)?|node_modules|\.ssh|\.runtime|con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/i.test(x))) fail('INVALID_PATH', 'Unsafe or excluded snapshot path');
  return p;
}
const required = (v, name) => { if (typeof v !== 'string' || !v.trim()) fail('INVALID_FIELD', name + ' required'); return v; };
const stable = v => JSON.parse(canonical(v));

/** Host-only immutable content store. Give each workspace a private, trusted data directory.
 * Input comes from the existing bounded authorized workspace reader, not arbitrary client paths.
 * No filesystem writes to project roots, permission restoration, or external tool replay. */
export class RecoveryJournal {
  constructor({ directory, workspaceId, maxBytes = 32 * 1024 * 1024, maxFiles = 4096,maxTotalBytes=128*1024*1024,database=null }) {
    this.workspaceId = required(workspaceId, 'workspaceId');
    this.directory = path.resolve(directory, sha(this.workspaceId));
    this.maxBytes = maxBytes; this.maxFiles = maxFiles;this.maxTotalBytes=maxTotalBytes;
    this.database=database;
    if(![maxBytes,maxFiles,maxTotalBytes].every(value=>Number.isSafeInteger(value)&&value>0))fail('LIMIT','Invalid journal limits');
    if(database)database.exec(`CREATE TABLE IF NOT EXISTS lv_recovery_objects(workspace_id TEXT NOT NULL,kind TEXT NOT NULL,hash TEXT NOT NULL,payload BLOB NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(workspace_id,kind,hash))`);
    else for (const kind of ['blobs', 'commits', 'failures','cards']) fs.mkdirSync(path.join(this.directory, kind), { recursive: true, mode: 0o700 });
  }
  #put(kind, bytes) {
    if (bytes.length > this.maxBytes) fail('LIMIT', 'Object too large');
    const id = sha(bytes), target = path.join(this.directory, kind, id);
    if(this.database){
      const write=()=>{
        const prior=this.database.prepare('SELECT payload FROM lv_recovery_objects WHERE workspace_id=? AND kind=? AND hash=?').get(this.workspaceId,kind,id);
        if(prior){if(sha(prior.payload)!==id)fail('CORRUPT_OBJECT','Object digest mismatch');return id;}
        const used=this.database.prepare('SELECT coalesce(sum(length(payload)),0) bytes,count(*) objects FROM lv_recovery_objects WHERE workspace_id=?').get(this.workspaceId);
        if(used.bytes+bytes.length>this.maxTotalBytes||used.objects>=20000)fail('QUOTA','Recovery journal quota exceeded');
        if(this.database.prepare('SELECT coalesce(sum(length(payload)),0) bytes FROM lv_recovery_objects').get().bytes+bytes.length>512*1024*1024)fail('QUOTA','Global recovery journal quota exceeded');
        this.database.prepare('INSERT INTO lv_recovery_objects VALUES(?,?,?,?,?)').run(this.workspaceId,kind,id,bytes,new Date().toISOString());return id;
      };
      const transaction=this.database.transaction(write);return transaction.immediate();
    }
    if (!fs.existsSync(target)) {
      let used=0;
      for(const area of ['blobs','commits','failures','cards'])for(const name of fs.readdirSync(path.join(this.directory,area))){const stat=fs.lstatSync(path.join(this.directory,area,name));if(!stat.isFile()||stat.isSymbolicLink())fail('CORRUPT_OBJECT','Unexpected journal entry');used+=stat.size;}
      if(used+bytes.length>this.maxTotalBytes)fail('QUOTA','Recovery journal quota exceeded');
      const temp = target + '.' + randomUUID();
      try {
        fs.writeFileSync(temp, bytes, { flag: 'wx', mode: 0o600 });
        const fd = fs.openSync(temp, 'r+'); try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
        try { fs.linkSync(temp, target); } catch (error) { if (error.code !== 'EEXIST') throw error; }
      } finally { fs.rmSync(temp, { force: true }); }
    }
    if (sha(fs.readFileSync(target)) !== id) fail('CORRUPT_OBJECT', 'Object digest mismatch');
    return id;
  }
  #read(kind, id) {
    checkId(id); const file = path.join(this.directory, kind, id);
    if(this.database){
      const row=this.database.prepare('SELECT payload FROM lv_recovery_objects WHERE workspace_id=? AND kind=? AND hash=?').get(this.workspaceId,kind,id);
      if(row){if(sha(row.payload)!==id)fail('CORRUPT_OBJECT','Object digest mismatch');return row.payload;}
      // Verified lazy migration; old journal bytes never execute as code.
      if(fs.existsSync(file)){const stat=fs.lstatSync(file);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>this.maxBytes)fail('CORRUPT_OBJECT','Invalid legacy object');const bytes=fs.readFileSync(file);if(sha(bytes)!==id)fail('CORRUPT_OBJECT','Legacy object digest mismatch');this.#put(kind,bytes);return bytes;}
      fail('OBJECT_NOT_FOUND','Object not found');
    }
    if (!fs.existsSync(file)) fail('OBJECT_NOT_FOUND', 'Object not found');
    const bytes = fs.readFileSync(file);
    if (sha(bytes) !== id) fail('CORRUPT_OBJECT', 'Object digest mismatch');
    return bytes;
  }
  snapshot(roots) {
    if (!Array.isArray(roots)) fail('INVALID_SNAPSHOT', 'Root array required');
    let count = 0, size = 0; const manifest = [], folders = new Set();
    for (const root of roots) {
      const folderId = required(root.folderId, 'folderId');
      if (folders.has(folderId) || !Array.isArray(root.files)) fail('INVALID_SNAPSHOT', 'Duplicate root or invalid file list');
      folders.add(folderId); const seen = new Set(); const files = [];
      for (const file of root.files) {
        const p = safePath(file.path), folded = p.toLowerCase();
        if (seen.has(folded)) fail('INVALID_SNAPSHOT', 'Duplicate or case-conflicting path');
        seen.add(folded);
        if (!(Buffer.isBuffer(file.contents) || typeof file.contents === 'string')) fail('INVALID_SNAPSHOT', 'Expected bytes or UTF-8');
        const bytes = Buffer.from(file.contents); count++; size += bytes.length;
        if (count > this.maxFiles || size > this.maxBytes) fail('LIMIT', 'Workspace snapshot exceeds bounds');
        files.push({ path: p, blob: this.#put('blobs', bytes), size: bytes.length,...(Number.isInteger(file.mode)?{mode:file.mode&0o777}:{}) });
      }
      manifest.push({ folderId, files: files.sort((a,b) => a.path.localeCompare(b.path, 'en')) });
    }
    return manifest.sort((a,b) => a.folderId.localeCompare(b.folderId, 'en'));
  }
  commit({ parentId = null, conversationId, executionId, messageId, attemptId = null, graphRevision, runtimeRevision, toolContractRevision, state, roots, evidence = [], receipts = [], status = 'neutral', recovery = null,branchId=null,eventSequence=null,createdAt=null }) {
    for (const [key, val] of Object.entries({conversationId,executionId,messageId,graphRevision,runtimeRevision,toolContractRevision})) required(val,key);
    if (!['neutral','passed','failed','blocked','pending'].includes(status)) fail('INVALID_STATUS','Unknown verification status');
    if (!state || typeof state !== 'object' || Array.isArray(state)) fail('INVALID_STATE','Logical runtime state required');
    const permitted=new Set(['cursor','memory','checkpointRef','historyPosition','node','attemptId','invocationId','next','pendingOperationIds','modelUsage','budget','contextReferences']);
    for(const key of Object.keys(state))if(!permitted.has(key))fail('INVALID_STATE','Logical state field is not allowlisted: '+key);
    const inspect=(value,depth=0)=>{if(depth>32)fail('INVALID_STATE','Logical state nesting exceeded');if(value&&typeof value==='object')for(const [key,item]of Object.entries(value)){if(/^(?:credentials|grants|permissions|apiKey|authorization|password|secret|terminalSession|browserSession|providerThinking)$/i.test(key))fail('INVALID_STATE','Live authority or private reasoning cannot be captured');inspect(item,depth+1);}};inspect(state);
    if(Buffer.byteLength(canonical(state))>256000)fail('LIMIT','Logical state exceeds bounds');
    // Do not embed live grants, credentials or executable sessions in this envelope.
    for (const k of ['grants','permissions','credentials','terminalSession','browserSession']) if (Object.hasOwn(state,k)) fail('INVALID_STATE','Live authority/session must not be snapshotted');
    if (parentId !== null) { const parent = this.get(parentId); if (parent.conversationId !== conversationId&&(!recovery||recovery.sourceCheckpointId!==parentId)) fail('SCOPE','Parent conversation differs'); if (parent.executionId !== executionId && (!recovery || recovery.sourceCheckpointId !== parentId || !recovery.reason)) fail('INVALID_BRANCH','Cross-execution parent requires recovery provenance'); }
    if (recovery && (!parentId || recovery.sourceCheckpointId !== parentId)) fail('INVALID_BRANCH','Recovery source must be the parent');
    const manifest = this.snapshot(roots);
    const value = stable({schema:1,workspaceId:this.workspaceId,parentId,conversationId,executionId,messageId,attemptId,graphRevision,runtimeRevision,toolContractRevision,state,manifest,evidence,receipts,status,recovery,branchId,eventSequence,createdAt});
    return {id:this.#put('commits',Buffer.from(canonical(value))),...value};
  }
  get(id) { const value=JSON.parse(this.#read('commits',id)); if (value.workspaceId !== this.workspaceId) fail('SCOPE','Wrong workspace'); return {id,...value}; }
  list(conversationId) { required(conversationId,'conversationId'); const ids=this.database?this.database.prepare("SELECT hash FROM lv_recovery_objects WHERE workspace_id=? AND kind='commits'").all(this.workspaceId).map(row=>row.hash):fs.readdirSync(path.join(this.directory,'commits')).filter(x=>hex.test(x));return ids.map(x=>this.get(x)).filter(x=>x.conversationId===conversationId).map(({state,manifest,evidence,receipts,...summary})=>({...summary, fileCount:manifest.reduce((n,r)=>n+r.files.length,0)})); }
  readFile(id,folderId,p) { safePath(p); const entry=this.get(id).manifest.find(x=>x.folderId===folderId)?.files.find(x=>x.path===p); if (!entry) fail('OBJECT_NOT_FOUND','File not in snapshot'); return this.#read('blobs',entry.blob); }
  diff(beforeId,afterId) { return diffManifests(this.get(beforeId).manifest,this.get(afterId).manifest); }
  plan({checkpointId,currentRoots,runtimeRevision,graphRevision,toolContractRevision,authorize,mode='fork'}) {
    if (!['continue','fork'].includes(mode)) fail('INVALID_MODE','Choose continue or fork');
    if (typeof authorize !== 'function') fail('AUTH_REQUIRED','Trusted current authorization required');
    const commit=this.get(checkpointId); const current=this.snapshot(currentRoots);
    const files=diffManifests(commit.manifest,current);
    const changedRevisions=['runtimeRevision','graphRevision','toolContractRevision'].filter(k=>commit[k]!==({runtimeRevision,graphRevision,toolContractRevision})[k]);
    const blockers=[];
    for(const root of commit.manifest) if (authorize(root.folderId)!==true) blockers.push({code:'GRANT_REQUIRED',folderId:root.folderId});
    if(files.length) blockers.push({code:'WORKSPACE_DIVERGED',count:files.length});
    if(changedRevisions.length) blockers.push({code:'REVISION_REVALIDATION_REQUIRED',fields:changedRevisions});
    for(const receipt of commit.receipts) if(receipt.effect==='mutation' && !['completed','not-started'].includes(receipt.outcome)) blockers.push({code:'RECONCILE_MUTATION',receiptId:receipt.id});
    // Conservative invalidation: dependency-aware reuse can be added only with trusted fingerprints.
    const staleEvidence = changedRevisions.length || files.length ? commit.evidence.map(x=>x.id) : [];
    return {checkpointId,mode,files,changedRevisions,blockers,staleEvidence,completedMutationIds:commit.receipts.filter(x=>x.effect==='mutation'&&x.outcome==='completed').map(x=>x.id),revalidateApprovals:true,newSessions:true,canProceed:blockers.length===0};
  }
  captureFailure({checkpointId,operation,input,expected,runtimeRevision,toolContractRevision,requiredFolders=[]}) {
    const commit=this.get(checkpointId);
    for(const [k,v] of Object.entries({operation,runtimeRevision,toolContractRevision})) required(v,k);
    const value=stable({schema:1,workspaceId:this.workspaceId,checkpointId,operation,input,expected,runtimeRevision,toolContractRevision,requiredFolders,executionId:commit.executionId});
    return {id:this.#put('failures',Buffer.from(canonical(value))),...value};
  }
  getFailure(id) { return {id,...JSON.parse(this.#read('failures',id))}; }
  storeCard(card){const bytes=Buffer.from(canonical(card));if(bytes.length>2*1024*1024)fail('CARD_LIMIT','Historical card exceeds 2 MiB');return this.#put('cards',bytes);}
  readCard(id){return JSON.parse(this.#read('cards',id));}
  /** Inject only a trusted fixture adapter; never dispatch real effects from recorded arguments. */
  async reproduce(id,adapter) { if(typeof adapter!=='function') fail('INVALID_ADAPTER','Fixture adapter required'); const record=this.getFailure(id); const actual=await adapter(stable(record)); return {id,passed:recoveryDigest(actual)===recoveryDigest(record.expected),actual,expected:record.expected}; }
}
export function diffManifests(before,after) {
  const flatten = roots => new Map(roots.flatMap(root=>root.files.map(f=>[JSON.stringify([root.folderId,f.path]),{...f,folderId:root.folderId}])));
  const a=flatten(before),b=flatten(after),out=[];
  for(const key of [...new Set([...a.keys(),...b.keys()])].sort()) {const old=a.get(key),next=b.get(key); if(old?.blob===next?.blob&&old?.mode===next?.mode) continue; out.push({folderId:(next??old).folderId,path:(next??old).path,kind:!old?'added':!next?'deleted':'modified',before:old?.blob??null,after:next?.blob??null,beforeMode:old?.mode??null,afterMode:next?.mode??null});}
  return out;
}
