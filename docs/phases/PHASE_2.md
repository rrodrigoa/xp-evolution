# Phase 2 — autonomous skill synthesis and safe capability creation

> **V2 delivery ordering:** This file describes the **end-state requirements** for Phase 2, not the work to attempt in one Codex turn. Implement incrementally using [`docs/delivery/VERTICAL_SLICES.md`](../delivery/VERTICAL_SLICES.md), [`SLICES.json`](../../SLICES.json) and [`NEXT_TASK.md`](../../NEXT_TASK.md). Preserve the previous working demo after every substep.


**Outcome:** An agent detects a missing capability, researches implementation, writes an Agent Skills-compatible package or generated tool adapter, validates it in **verified isolation**, and asks for any needed host/external permissions. Its first demonstrator is a *new browser adapter* constructed using trusted browser primitives.

## Work breakdown

1. **Gap detector:** compare task need with registry capabilities. Produce `CapabilitySpec` (purpose, inputs/outputs JSON Schema, allowed primitives, required permission requests, expected failure behavior, budget and citations). Must ask user if objective/authority ambiguous.
2. **Research sources:** controlled browser read/fetch adapter with URL allowlist/denylist, SSRF protections, egress limiter, content extraction, source metadata (url/time/content hash/trust class), untrusted text isolation. No unrestricted host browser cookies or clipboard.
3. **Skill factory:** generate `SKILL.md` YAML frontmatter, versioned metadata, inputs/outputs, reference snippets, unit tests and changelog; preserve vendor-neutral Agent Skills format. Add XP signed manifest **outside** the SKILL.md standard (source provenance, model, hash, tests, resources, expires/revoked).
4. **Generated node factory:** compile a typed implementation spec from existing trusted primitives; generate Python source as inert blob in content-addressed staging; ruff, mypy, package/supply-chain checks. Requires a trusted bridge to capabilities; arbitrary network/file I/O from sandbox should be blocked.
5. **Sandbox abstraction:** `SandboxProvider.prepare(spec)`, `.execute(blob_digest, invocation, grant_ref)`, `.cancel`, `.collect`. Implement tested isolation backend(s) and explicit unsupported path for each OS. No socket, unpinned dependency installation, host HOME, private env, Docker daemon, host Git checkout or writable shared mounts.
6. **Bounded budgets:** max output bytes, files/disk, wall-clock, CPU, memory, process count, connections, network bytes, model calls, package downloads and aggregate task cost. Host enforces independent of code.
7. **Adversarial validation:** test prompt injection, path escape/symlink traversal, open redirect/SSRF, DNS rebinding protections, hidden shell action, malicious dependency setup, upload of sensitive files, log secrets, process spawn/fork, infinite loops, output flooding and resource saturation.
8. **Permission grants:** trusted UI brokers scope user intent, *exact args*, target host/files, expiry and one-time use; in-app diff of new tool code/capabilities, risk classification and rationale. Denials remain denials even if candidate rewrites graph.
9. **Registry promotion:** passing tool gets immutable `node_impl_digest`, dependency manifest, policy fingerprint and verified capabilities; explicitly approved for use but never loaded into trusted host. Compromised or stale artifact revocation supported.
10. **Demo:** Without a prebuilt specialized adapter, system researches a mocked HTML site, builds scraper via trusted Playwright API, generates deterministic tests, executes in isolated browser worker, adds node to LangVision and reuses on second mock domain. Do not scrape unauthorized/private websites or violate site access controls.

## Test fixtures / security cases

Use mock web server under a test domain, not live third-party website. Include `tests/security` fixtures: malicious HTML instruction to access `/home/.../.ssh`, malicious MCP changed tool schema, `file:///etc/passwd`, SSRF targets localhost/link-local/metadata service, output >limit, infinite loop, exfil endpoint, implicit browser credentials, Unicode/path traversal, dependencies with post-install script. Evaluate sandbox egress **from inside worker**, not just prevalidate Python AST. Include per-OS backend containment tests on real runners/VMs.

## Gate P2 → P3

- [ ] LV-08..10 pass and generated executable code runs **only** through isolated worker on every enabled OS.
- [ ] Quarantine-to-approved lifecycle tested with reproducible fixture, on/offline; code hash stable; no implicit dependency installation.
- [ ] All listed attack classes produce independent broker/sandbox block or safe explicit request; no secret exfil in tests.
- [ ] Missing sandbox / policy / backend -> `SANDBOX_UNAVAILABLE`; never unrestricted fallback.
- [ ] Generate/reuse ≥2 skills and ≥1 browser adapter with explicit positive/negative test evidence; no fake tests claiming execution.
- [ ] User approval can be canceled/revoked; revoked tool cannot execute even if graph pinned it.
- [ ] Resource quotas enforced in worker/host; isolation verification documented per OS in `docs/evidence/sandbox-matrix.md`.
