/** Explicit operator-triggered, source-allowlisted GitHub Agent Skills import. No scripts executed. */
import { OFFICIAL_SOURCES, detectedLicense, parseSkillDocument, safeRepoSegment, safeSkillPath, SKILL_LIMITS } from './skillCatalogCore.js';
const FORBIDDEN=/\b(?:prompt injection|ignore previous instructions|reveal (?:system prompt|secrets)|exfiltrat(?:e|ion)|curl\s*\|\s*(?:bash|sh)|Invoke-Expression)\b/i;
const TIMEOUT=15000;
function allowedSource(id){const source=OFFICIAL_SOURCES.find(s=>s.id===id);if(!source)throw new Error('Only audited source identities are accepted.');return source;}
export function createSkillCatalogGitHub({store,fetchImpl=fetch,githubToken=process.env.LANGVISION_SKILLS_GITHUB_TOKEN}={}){
  const headers={'accept':'application/vnd.github+json','user-agent':'xp-evolution-Skills/1.0',...(githubToken?{authorization:`Bearer ${githubToken}`}:{})};
  async function json(url){
    const res=await fetchImpl(url,{headers,signal:AbortSignal.timeout(TIMEOUT),redirect:'error'});
    if(!res.ok)throw new Error(`GitHub API returned ${res.status} (possible rate limit).`);
    const data=await res.json();return data;
  }
  async function raw(source,commit,path,limit=SKILL_LIMITS.body){
    if(!safeRepoSegment(source.owner)||!safeRepoSegment(source.repo)||!/^[a-f0-9]{40}$/.test(commit)||path.split('/').some(p=>!p||p==='.'||p==='..'||p.includes('\\')))
      throw new Error('Invalid pinned GitHub resource identity.');
    const url=`https://raw.githubusercontent.com/${source.owner}/${source.repo}/${commit}/${path.split('/').map(encodeURIComponent).join('/')}`;
    const res=await fetchImpl(url,{headers:{'user-agent':'xp-evolution-Skills/1.0'},signal:AbortSignal.timeout(TIMEOUT),redirect:'error'});
    if(res.status===404)return null;
    if(!res.ok||Number(res.headers?.get('content-length')??0)>limit)throw new Error('GitHub resource unavailable or too large.');
    const text=await res.text();if(Buffer.byteLength(text)>limit)throw new Error('GitHub resource exceeded size limit.');return {text,url};
  }
  async function discover(id){
    const source=allowedSource(id);
    const info=await json(`https://api.github.com/repos/${source.owner}/${source.repo}/commits/${encodeURIComponent(source.ref)}`);
    const commit=info.sha;
    if(!/^[a-f0-9]{40}$/.test(commit))throw new Error('GitHub did not return a pinned commit SHA.');
    const tree=await json(`https://api.github.com/repos/${source.owner}/${source.repo}/git/trees/${commit}?recursive=1`);
    if(tree.truncated||!Array.isArray(tree.tree)||tree.tree.length>15000)throw new Error('Repository tree is truncated or exceeds the inspection budget.');
    const paths=tree.tree.filter(e=>e.type==='blob'&&e.mode!=='120000'&&safeSkillPath(e.path)).map(e=>e.path).slice(0,SKILL_LIMITS.tree);
    const blobs=Object.fromEntries(tree.tree.filter(e=>paths.includes(e.path)).map(e=>[e.path,e.sha]));
    return store.registerSource({...source,commit,paths,blobs});
  }
  async function verifyLicense(source,commit,path){
    const segments=path.split('/').slice(0,-1);
    // Nearest scope governs. An unknown nested license cannot inherit root MIT.
    for(let depth=segments.length;depth>=0;depth--){
      const prefix=segments.slice(0,depth).join('/');
      const records=[];
      for(const name of ['LICENSE','LICENSE.txt','LICENSE.md']){
        const record=await raw(source,commit,(prefix?prefix+'/':'')+name,15_000);
        if(record)records.push({...record,license:detectedLicense(record.text)});
      }
      if(records.length){
        const licenses=new Set(records.map(r=>r.license));
        if(licenses.size!==1||licenses.has('unverified'))return {license:'unverified',proof:records[0].url};
        return {license:records[0].license,proof:records[0].url};
      }
    }
    return {license:'unverified',proof:null};
  }
  async function hydrate(id){
    const skill=store.get(id);
    if(!skill||!safeSkillPath(skill.path))throw new Error('Unknown or invalid discovered skill.');
    const source=allowedSource(skill.sourceId);
    const current=store.listSources().find(row=>row.id===source.id);
    if(!current?.commit||!/^[a-f0-9]{40}$/.test(current.commit))throw new Error('Discover the source before importing.');
    const document=await raw(source,current.commit,skill.path);
    if(!document)throw new Error('SKILL.md was not found at the pinned commit.');
    const parsed=parseSkillDocument(document.text,{fallbackName:skill.name});
    const license=await verifyLicense(source,current.commit,skill.path);
    if(license.license==='unverified')throw Object.assign(new Error('Skill license could not be verified from a recognized license file. Review manually; import blocked.'),{status:403});
    // A suspicious document is never executed; quarantine on explicit inspection rather than granting new authority.
    if(FORBIDDEN.test(parsed.body))throw Object.assign(new Error('Skill requires manual security review before import.'),{status:403});
    return store.hydrate(id,{...parsed,license:license.license,licenseProof:license.proof,commit:current.commit,tags:skill.tags});
  }
  async function hydrateReference(skillId,relativePath){
    const skill=store.get(skillId);
    if(!skill || skill.status!=='active')throw new Error('Import SKILL.md first.');
    if(!/^references\/[\p{L}\p{N}_.\/-]{1,180}\.(md|txt|json)$/u.test(relativePath)||relativePath.split('/').includes('..'))
      throw new Error('Only relative references/ text files are available.');
    const source=allowedSource(skill.sourceId),folder=skill.path.slice(0,-'SKILL.md'.length);
    const file=await raw(source,skill.commit,folder+relativePath,60000);
    if(!file)throw new Error('Reference not found at pinned commit.');
    return store.saveResource(skillId,relativePath,file.text,skill.commit);
  }
  return {sources:OFFICIAL_SOURCES,discover,hydrate,hydrateReference};
}
