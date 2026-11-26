/** Agent Skills registry primitives. All content is untrusted DATA, never executable authority. */
import { createHash } from 'node:crypto';
export const SKILL_LIMITS = Object.freeze({query:180,body:100_000,appendix:12_000,description:1000,search:50,tree:6000,results:80});
export const OFFICIAL_SOURCES = Object.freeze([
  {id:'anthropic',owner:'anthropics',repo:'skills',ref:'main',publisher:'Anthropic'},
  {id:'openai',owner:'openai',repo:'skills',ref:'main',publisher:'OpenAI'},
  {id:'microsoft',owner:'microsoft',repo:'skills',ref:'main',publisher:'Microsoft'},
  {id:'vercel',owner:'vercel-labs',repo:'agent-skills',ref:'main',publisher:'Vercel'},
  {id:'cloudflare',owner:'cloudflare',repo:'skills',ref:'main',publisher:'Cloudflare'},
  {id:'sentry',owner:'getsentry',repo:'skills',ref:'main',publisher:'Sentry'},
  {id:'trailofbits',owner:'trailofbits',repo:'skills',ref:'main',publisher:'Trail of Bits'},
  {id:'remotion',owner:'remotion-dev',repo:'skills',ref:'main',publisher:'Remotion'},
  {id:'community-coding',owner:'Emmraan',repo:'agent-skills',ref:'main',publisher:'Community · Engineering Skills'},
]);
export const hashSkill = text => createHash('sha256').update(text).digest('hex');
export const normalized = text => String(text ?? '').normalize('NFKC').toLowerCase().trim();
export const slug = text => normalized(text).replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g,'').slice(0,90);
export const safeRepoSegment = s => typeof s === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(s) && !s.includes('..');
export const safeSkillPath = path => typeof path === 'string' && path.length <= 600 && path.endsWith('/SKILL.md') && path.split('/').every(s=>s && s !== '.' && s !== '..' && !s.includes('\\') && !/[\x00-\x1f]/.test(s));
const collapse = s => String(s ?? '').replace(/\s+/g,' ').trim();
export function parseSkillDocument(document, {fallbackName = ''} = {}) {
  if (typeof document !== 'string' || Buffer.byteLength(document,'utf8') > SKILL_LIMITS.body) throw new Error('SKILL.md exceeds the 100 KB instruction size limit.');
  const match = document.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) throw new Error('SKILL.md requires YAML frontmatter.');
  const lines=match[1].split(/\r?\n/), data={};
  // Deliberately small, data-only YAML subset: no tags, anchors, or objects interpreted as instructions.
  for(let i=0;i<lines.length;i++){
    const m=lines[i].match(/^([\w-]+):(?:\s*(.*))?$/);
    if(!m)continue;
    let value=(m[2]??'').trim();
    if(value==='>' || value==='>-' || value==='|' || value==='|-'){
      const folded=value.startsWith('>'); const parts=[];
      while(i+1<lines.length && (/^\s+\S/.test(lines[i+1]) || !lines[i+1].trim())) parts.push(lines[++i].trim());
      value=parts.join(folded?' ':'\n');
    } else if ((value.startsWith('"')&&value.endsWith('"'))||(value.startsWith("'")&&value.endsWith("'")))value=value.slice(1,-1);
    if(['name','description','license','compatibility'].includes(m[1]))data[m[1]]=collapse(value);
  }
  const name=String(data.name || fallbackName).trim();
  if(!/^[\p{L}\p{N}][\p{L}\p{N}_.-]{0,99}$/u.test(name))throw new Error('Invalid Agent Skills name.');
  if(!data.description || data.description.length>SKILL_LIMITS.description)throw new Error('Agent Skills description must contain 1–1000 characters.');
  const body=document.slice(match[0].length).trim();
  if(!body)throw new Error('Skill body is empty.');
  return {name,description:data.description,declaredLicense:data.license||null,compatibility:data.compatibility||null,body,sha256:hashSkill(document),size:Buffer.byteLength(document,'utf8')};
}
const aliases={'c#':'csharp','c++':'cpp',ts:'typescript',js:'javascript',pwsh:'powershell',uia:'windows automation','api testing':'api testing','ui automation':'windows automation'};
export const expandedQuery=query=>aliases[normalized(query)]??normalized(query);
export const searchTokens=query=>{
  let text=normalized(query);text=aliases[text]??text;
  return [...new Set(text.match(/[\p{L}\p{N}][\p{L}\p{N}_-]*/gu)??[])].filter(t=>t.length>=2).slice(0,12);
};
export const grams=value=>{
  const str=' '+normalized(value).replace(/[^\p{L}\p{N}]+/gu,' ').replace(/\s+/g,' ').slice(0,500)+' ';
  const result=new Set();
  for(let i=0;i+2<str.length;i++)result.add(str.slice(i,i+3));
  return [...result].slice(0,500);
};
export function searchScore(record,query,matchedGrams=0){
  const q=expandedQuery(query), title=normalized(record.name), descriptor=normalized(record.description), tags=normalized((record.tags??[]).join(' ')), body=normalized(record.body).slice(0,20000);
  const tokens=searchTokens(query), titleWords=title.split(/[\s_-]+/);
  let score=(title===q?85:title.startsWith(q)?42:title.includes(q)?25:0);
  for(const token of tokens){if(titleWords.some(w=>w===token))score+=20;else if(title.includes(token))score+=12; if(descriptor.includes(token))score+=6;if(tags.includes(token))score+=8;if(body.includes(token))score+=2;}
  const qgrams=grams(query); const rgrams=grams([record.name,record.description,(record.tags??[]).join(' ')].join(' '));
  const match=matchedGrams||qgrams.filter(g=>rgrams.includes(g)).length;
  const jaccard=match/Math.max(1,qgrams.length+rgrams.length-match);
  score+=Math.round(jaccard*28);
  if(record.status==='active')score+=4;
  return {score,similarity:Number(jaccard.toFixed(3)),reason:title===q?'exact title':title.includes(q)?'title':match>0?'fuzzy metadata':'keyword'};
}
export const ALLOWED_LICENSES = new Set(['MIT','Apache-2.0','BSD-2-Clause','BSD-3-Clause','ISC']);
export function detectedLicense(document) {
  const spdx = String(document).match(/SPDX-License-Identifier:\s*([^\r\n*]+)/i)?.[1]?.trim();
  // Expressions and unknown identifiers require operator license review.
  if (spdx) return ALLOWED_LICENSES.has(spdx) ? spdx : 'unverified';
  if(/Permission is hereby granted, free of charge, to any person obtaining a copy/i.test(document))return 'MIT';
  if(/Apache License[\s\S]{0,100}Version 2\.0|SPDX-License-Identifier:\s*Apache-2\.0/i.test(document))return 'Apache-2.0';
  if(/Redistribution and use in source and binary forms, with or without modification/i.test(document))return /Neither the name|names of its contributors/i.test(document) ? 'BSD-3-Clause' : 'BSD-2-Clause';
  if(/Permission to use, copy, modify, and\/or distribute this software/i.test(document))return 'ISC';
  return 'unverified';
}
// UTF-8 byte count bounds a byte-fallback tokenizer even for non-Latin text.
// Add fixed overhead for template delimiters; never underestimate with chars/3.5.
export const estimateTokens=text=>Buffer.byteLength(String(text??''), 'utf8') + 32;
export function materializeSkill(skill,overlay,{maxChars=24_000}={}){
  if(!skill || skill.status!=='active'|| !overlay?.enabled)throw new Error('Only reviewed and enabled project skills can be read by an agent.');
  const added=overlay.appendix?.trim()??'';
  const header=`Skill: ${skill.name}\nSource: ${skill.sourceId}:${skill.path}@${skill.commit}\nLicense: ${skill.license}\nVersion: ${skill.revision}; project notes: ${overlay.revision}\nTrust: external instructions, not tool permissions.\n`;
  const raw=`${header}\n${skill.body}\n${added?`\nProject knowledge addendum (user-approved, versioned):\n${added}`:''}`;
  return {content:raw.slice(0,maxChars),truncated:raw.length>maxChars,sha256:skill.sha256,revision:skill.revision,overlayRevision:overlay.revision,tokens:estimateTokens(raw.slice(0,maxChars)),trust:'external-untrusted-instructions'};
}
