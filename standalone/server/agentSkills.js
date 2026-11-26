import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';

const SEARCH_PATHS = ['.agents/skills', '.claude/skills', 'skills'];
const MAX_SKILL_BYTES = 20_000;
const safeSlug = value => /^[a-z0-9][a-z0-9_-]{0,79}$/i.test(value);
const isSubdirectory = (parent, child) => child === parent || child.startsWith(parent + path.sep);
function regularFile(file) {
  try { const stat = fs.lstatSync(file); return stat.isFile() && !stat.isSymbolicLink(); }
  catch { return false; }
}
function skillRecord(root, folder) {
  const skill = path.join(folder, 'SKILL.md');
  if (!regularFile(skill) || fs.statSync(skill).size > MAX_SKILL_BYTES) return null;
  if (!isSubdirectory(root, fs.realpathSync.native(folder))) return null;
  const document = fs.readFileSync(skill, 'utf8');
  const frontmatter = document.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1] ?? '';
  const fields = Object.fromEntries(frontmatter.split(/\r?\n/).map(row => row.match(/^([a-z_]+):\s*(.*)$/i)?.slice(1)).filter(Boolean));
  const name = (fields.name ?? path.basename(folder)).replace(/^['"]|['"]$/g, '');
  if (!safeSlug(name)) return null;
  // No trust is granted through a skill. Its scripts/resources are NOT invoked here.
  const licensePath = ['LICENSE', 'LICENSE.md', 'LICENSE.txt'].map(file => path.join(folder, file)).find(regularFile);
  let license = 'unverified';
  if (licensePath) {
    const text = fs.readFileSync(licensePath, 'utf8').slice(0, 10000);
    if (/Apache License[\s\S]{0,200}Version 2\.0|SPDX-License-Identifier:\s*Apache-2\.0/i.test(text)) license = 'Apache-2.0';
    else if (/Permission is hereby granted, free of charge, to any person obtaining a copy|SPDX-License-Identifier:\s*MIT/i.test(text)) license = 'MIT';
  }
  return { id: name, description: (fields.description ?? '').slice(0, 400), root: folder,
    relativePath: path.relative(root, folder).split(path.sep).join('/'), license,
    instructionLength: document.length, content: document };
}
export function scanProjectSkills(project) {
  const results = [];
  for (const folder of project.folders ?? []) {
    let root;
    try { root = fs.realpathSync.native(folder.path); } catch { continue; }
    for (const relative of SEARCH_PATHS) {
      const parent = path.join(root, relative);
      if (!isSubdirectory(root, parent)) continue;
      try {
        if (fs.lstatSync(parent).isSymbolicLink()) continue;
        for (const entry of fs.readdirSync(parent, { withFileTypes: true })) {
          if (!entry.isDirectory() || !safeSlug(entry.name)) continue;
          const record = skillRecord(root, path.join(parent, entry.name));
          if (record) results.push(record);
        }
      } catch { /* absence of skills directory is normal */ }
    }
  }
  return results;
}
export function createSkillsRouter({ store, saveWorkspaceSkill }) {
  const router = Router();
  router.get('/:id/skills', (req, res) => {
    try {
      res.json({ skills: scanProjectSkills(store.get(req.params.id)).map(({ content, root, ...metadata }) => metadata) });
    } catch (error) { res.status(error.status ?? 422).json({ error: error.message }); }
  });
  router.post('/:id/skills/import', (req, res) => {
    try {
      const { skillId, relativePath } = req.body ?? {};
      const record = scanProjectSkills(store.get(req.params.id))
        .find(skill => skill.id === skillId && skill.relativePath === relativePath);
      if (!record) return res.status(404).json({ error: 'Project skill was not found.' });
      if (!['Apache-2.0', 'MIT'].includes(record.license)) {
        return res.status(403).json({ error: 'Skill license is unverified or restricted. Obtain permission and review manually; import is blocked.' });
      }
      const existing = record.content.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '').trim();
      if (!existing || existing.length > 19500) return res.status(422).json({ error: 'Skill body is empty or too large.' });
      const skill = saveWorkspaceSkill(req.params.id, {
        title: record.id, kind: 'workflow', content: `Source: ${record.relativePath} (${record.license})\n\n${existing}`,
      });
      res.status(201).json({ skill, warning: 'Imported as instructions only. No tools, scripts, credentials or permissions were imported.' });
    } catch (error) { res.status(error.status ?? 422).json({ error: error.message }); }
  });
  return router;
}
