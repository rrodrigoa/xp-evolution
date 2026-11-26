# Skill and license review

Source discovery is an allowlist of publisher identities, not a safety review of
their skills. Discovery fetches metadata only. A recognized license permits import;
it does not establish that instructions are appropriate for your project.

1. Resolve the source to the displayed full commit. Review the exact SKILL.md blob
   and its references at that commit. Record the source, SHA, hash and purpose.
2. Review LICENSE, LICENSE.txt and LICENSE.md at the skill folder and each parent.
   The nearest license scope governs. Unknown or conflicting nested licenses block
   import even when the repository root is MIT. SPDX expressions involving unknown
   licenses are not treated as blanket permission.
3. If marked unverified, consult the publisher or your licensing reviewer. There is
   no agent or API license-override switch. Do not rename or replace license files
   to make the importer accept content. A publisher correction requires a new pinned
   sync and a fresh review. Keep blocked material outside the active catalog.
4. Preview imported text before enabling it. Inspect injection attempts, external
   services, credential requests and commands. Imported scripts are never executed
   by this catalog. Enable only for the intended project after review.
5. Keep project corrections in the addendum. Save an explicit rationale and review
   revision conflicts. Restore creates a new revision; historical revisions remain.
   Experience suggestions only edit the draft and need review before saving.
6. Inspect skill events in Historia. A recorded read proves which instructions were
   retrieved. It does not prove that a command in those instructions ran or passed.
   Use actual tool receipts for execution and behavior-verification evidence.

For local corpus imports, first run index-skills.mjs without --apply=true and review
its complete --report manifest and skip report. Review a backup of the destination
database before apply. The apply transaction rolls back on import failure. No project
is enabled by bulk import. NTFS junctions and symlink/reparse targets are excluded.

Removing a project purges its enrollments, notes history and usage records. It does
not remove the global imported corpus. Keep an approved backup for retention needs;
do not export credentials or raw debug captures as evidence.
