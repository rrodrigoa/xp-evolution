# LangVision Skill Atlas V10 — Engineering Architecture and Research

## Verified ecosystem (22 November 2026)

The Agent Skills standard (`SKILL.md` with YAML metadata and optional `references/`, `scripts/`, `assets/`) originated at Anthropic and is now supported across coding tools. **Do not conflate Anthropic's public repository with the thousands of skills in the wider ecosystem.** A live GitHub tree inspection found 20 `SKILL.md` files in `anthropics/skills`, 44 in `openai/skills`, 215 in `microsoft/skills`, and 9 in `vercel-labs/agent-skills` (counts are point-in-time and not quality assessments). Microsoft's documentation describes a far larger collection; its tree includes plugin skills and many other assets. Large community indexes advertise 1000+ references, but typically index links or references to external publishers, not a single repository of 1000 independently verified skill bodies. Research datasets report tens of thousands of SKILL.md files; copyright and trust remain **per file**, not blanket for an aggregation repository.

Official entry points:
- https://github.com/agentskills/agentskills and https://agentskills.io/specification
- https://github.com/anthropics/skills (examples, frontend-design, MCP, document workflows)
- https://github.com/openai/skills (Codex curated, CLI, testing, app and design skills)
- https://github.com/microsoft/skills (Windows/PowerShell, Azure, .NET, Python, JavaScript, Playwright)
- https://github.com/vercel-labs/agent-skills (React, performance, frontend patterns, web design)
- https://github.com/cloudflare/skills (Workers, infrastructure, web development)
- https://github.com/getsentry/skills (observability and security workflows)
- https://github.com/trailofbits/skills (security analysis and verification)
- https://github.com/remotion-dev/skills (Remotion/video application workflows)
- https://github.com/Emmraan/agent-skills (additional community engineering corpus; **never automatically trusted**)
- https://skills.sh/docs (community ecosystem and CLI, not a guarantee of quality)

References for threat modelling: OWASP Agentic Skills Top 10, https://owasp.github.io/www-project-agentic-skills-top-10/ ; Skill Constellations research, https://arxiv.org/abs/2610.11169 .

## Functional architecture

```
Approved GitHub catalog (pinned SHA)     Local disk SKILL.md corpus
           |                                       |
           +-------------- discovery -------------+
                            |
              SQLite lv_skill_entries (metadata)
                 FTS5 index + trigram index
                            |
       Search: FTS prefix / body + fuzzy match / rank
                            |
        project-scoped REVIEW + PIN + ENABLE + notes
                            |
                    skills.search / list
                            |
              skills.read / reference [on demand]
                            |
               existing Code Mode permissions
                            |
              persisted execution receipts ----> Historia
                            +-------------------> chat timeline
```

**Three layers of scope:** graph-pinned skills remain immutable with the workflow; existing workspace-authored skills remain editable in the project editor; external Skill Atlas entries are globally indexed but require independent project activation. There is no automatic inclusion of external bodies in system prompts or all-node instructions.

### Database design

- `lv_skill_sources`: provenance, owner, repository, inspected ref and immutable commit SHA.
- `lv_skill_entries`: search metadata, license evidence, canonical body, SHA256, latest revision/status.
- `lv_skill_versions`: immutable historical body revisions pinned by specific project enrollments.
- `lv_skill_fts`: SQLite FTS5 keyword/body index. Queries use bounded token prefix matching; all user terms passed as SQL parameters.
- `lv_skill_grams`: trigram fuzzy-retrieval index, capped at 500 grams per item; supports misspelled names.
- `lv_skill_project`: project enablement, preferred pinned source revision, user-authored addendum, optimistic concurrency revision.
- `lv_skill_project_versions`: append-only history for knowledge edits, enable/disable and source-revision changes.
- `lv_skill_resources`: explicitly loaded text-only reference files bound to a source commit SHA.
- `lv_skill_events`: search, read, reference and edit audit trail keyed by project, conversation, execution and tool request.

Global metadata is searchable for operator discovery. Runtime search returns only entries currently enabled for the exact `workspaceId`. Cross-project reads are rejected. Every agent search, instruction load and reference read is logged; original graph-pinned skill behavior is preserved. Local project-owned skills are searchable under the `workspace:` prefix.

### Context architecture

No catalog preload. The model discovers `skills.search` and `skills.read` via Code Mode. Search returns up to 20 ranked metadata hits. `skills.read` loads a pinned, clearly attributed instruction body, truncated to 10,000 characters by default. One execution may load up to approximately 12,000 estimated tokens of skills plus references. The estimate is conservative character-based, not an exact model tokenizer. A UI operator can read up to 24,000 characters in a separate inspection request without consuming the model's budget.

The model does not receive catalog update, publisher sync, license override, or project-enable capabilities. Those remain explicit operator-only APIs. Skills cannot add tools, schemas, permissions, or an ability to execute downloaded scripts. Existing task plans and approval rules continue to apply.

### Publisher import / reconciliation

`POST /api/skill-catalog/sources/<id>/discover` resolves the repository's configured branch to a full commit SHA and reads a bounded Git tree. No skill body is downloaded or activated. Import a selected entry with `POST /api/skill-catalog/entries/hydrate`, which retrieves the pinned `SKILL.md`, parses metadata conservatively, validates size and content, and requires verified text from a recognized SPDX-compatible license file in that skill folder or repo root. Imported scripts and assets are NOT executed. A reviewer must enable it for a project explicitly.

Source refresh never silently upgrades a pinned execution. A changed skill body creates a new immutable revision. Existing project enrollments retain their selected version until explicitly upgraded.

### Bulk local corpus indexing

The Windows CLI `standalone/scripts/index-skills.mjs` supports downloaded skill corpora at larger scale. It defaults to **dry run**, skips symlink directories/files, caps depth/entry count, rejects SKILL.md files above 100KB, finds nearest recognized license file, and never imports executable scripts or enables project skills by itself. Requires installed Node 24+ dependencies. Example:

```powershell
cd standalone
node scripts/index-skills.mjs --root="D:\\AgentSkills" --db=".\\data\\langvision.sqlite" --source-id=local-corpus
node scripts/index-skills.mjs --root="D:\\AgentSkills" --db=".\\data\\langvision.sqlite" --source-id=local-corpus --apply=true
```

Back up the database first and stop the LangVision server for initial bulk import. The corpus **publisher's license does not automatically license every redistributed skill**. Only locally present, recognized per-folder/parent license files are accepted.

### Visual interaction

Skill Atlas uses VS Code-inspired dark surfaces, blue searching, green reviewed/enabled, violet knowledge loads, amber license cautions; a split search/results + provenance/knowledge inspector; source registry cards; fuzzy-match explanations; body preview; and knowledge-revision actions. Runtime use generates compact inline timeline cards with matching skill IDs, scores, version/estimated tokens and links to Historia. Historia shows time-ordered skill events with pinned source SHA and exact recorded request identity. The UI uses Lucide icons and reduced-motion CSS.

### Remaining product gates

- End-to-end Node 24 `npm ci`, Vite build, React DOM and Playwright tests.
- GitHub anonymous/authenticated rate limits and robust fetch error handling on Windows.
- Prompt-injection review with adversarial skills; dynamic tool permissions must remain impossible.
- Multi-project knowledge correction and racing source refresh tests.
- Search ranking benchmark with >1000 realistic skills: precision@5, typo recall@10, time/memory budgets.
- Migration and backup/restore on real better-sqlite3 database with historical project state.
- Live Code Mode `skills.search` -> `skills.read` -> source citation visible in Historia.
- Full cumulative upstream transform check against pinned main; final direct source diff is generated on a local Git checkout.
