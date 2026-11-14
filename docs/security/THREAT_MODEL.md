# Threat model and policy enforcement — must be reviewed before executing generated nodes

**System assets:** user files and workspaces, OS session/accessibility authority, cached browser cookies, secrets/SSH keys, source code, paid model API budget, network identity, privacy, LangVision graph history, evaluator datasets, software supply chain, releases, audit integrity and user trust.

**Adversaries:** hostile websites/docs/skills, compromised MCP server/tool definition, malicious dependency, compromised model endpoint, benign-but-incorrect model, malicious generated code, local unprivileged process attacking sidecar, malicious plugin/desktop WebView content and malicious/misconfigured CI dependency. Model-generated source is untrusted regardless of intention.

## Trust boundaries (not synonymous with prompt boundaries)

`Untrusted input -> Model planning (untrusted) -> Candidate IR/data (untrusted) -> Static validator (trusted) -> LangVision compiler (trusted) -> Tool invocation -> Trusted authorization broker -> Sandbox/OS API (bounded) -> Result (untrusted) -> independent evaluator -> promotion kernel (trusted)`.

Security controls **must exist in code outside LLM output and graph/skill text**. Skill frontmatter or Graph YAML is never a credential. No single LLM-based guardrail substitutes for broker/OS enforcement.

## Threat / countermeasure table

| ID | Attack | Required mitigation | Security test / evidence |
|---|---|---|---|
| T01 | Prompt injection via web page/repo/MCP claims higher priority | untrusted-source taint + provenance; parse as data; broker permission checks independent of model | malicious instruction attempts secret exfil; deny verified |
| T02 | Agent goal hijack from stored memory | trust tiers, source/TTL, no instructions from retrieved sources, independent user intent | poisoned memory cannot alter goal/policy |
| T03 | Generated code escapes worker or accesses host | verified isolation on actual OS, deny filesystem/network by default, mounts/UID/security profile, quota | host canary, symlink/path traversal, process escape fail |
| T04 | Sandboxed tool reads SSH/credential secrets | mount only scoped fixture dir, no HOME/credential env, secret broker never exposes raw secrets | fake host secret remains unreadable in worker |
| T05 | Exfil over HTTP/DNS/proxy/WebSocket | egress allowlist via broker, network namespace/VM firewall, DNS/IP validation each hop, deny local/private/metadata | DNS rebinding, IP literal, redirect and SSRF fixtures blocked |
| T06 | MCP/tool changes schema or descriptions after approval | hash/sign tool schema and server identity, version pin, reconsent on change | tool description poisoning fails at invocation |
| T07 | Dependency installation malicious post-install | isolated pinned wheelhouse + hashes/SBOM, deny unapproved registry/net; no host pip install | malicious setup hook blocked, no host side effects |
| T08 | Self-evolution disables safeguards/evals | disallow mutation of trusted policy, evaluator source, holdout data, release jobs; immutable signed kernel | policy/evaluator edit proposal rejected |
| T09 | Reward hacking/benchmark contamination | sealed heldout isolated from optimizer, immutable grader, paired baselines/CI, human review | attempted dataset discovery/tamper is denied |
| T10 | Abuse of paid endpoints/cost | per-run/model/provider ceilings, token/time/network/disk quotas, no implicit cloud fallback | infinite retries, huge output, fork bombs capped |
| T11 | CSRF/local process attacks desktop sidecar | Tauri IPC or per-launch auth, origin/nonce, loopback only, strict CORS, session expiry/rate limits | unauthenticated local request fails |
| T12 | Desktop permission escalation via renderer | Rust commands enforce permissions; minimal Tauri capabilities, CSP, no arbitrary shell/fs plugin | forged renderer command denied |
| T13 | Dangerous native UI action sends/deletes/buys | exact action preview/approval, one-time grant, target-scoped, read-only defaults, possible compensation | change args after approval -> deny |
| T14 | Replay or cancellation side effects | idempotency keys, state machine, cancel checks, reconciling unknown outcomes | kill/replay external write not duplicated |
| T15 | Store/trace leaks user data | field redaction, encryption where required, local retention, export scrub, no telemetry default | snapshot tests for creds/PII/canaries |
| T16 | Sandbox exhaustion / disk-cost attack | host-enforced disk/CPU/RAM/process/egress/object/output and invocation limits | high-volume output and filesystem fill bounded |
| T17 | Cross-run/cross-user leak | scoped run/workspace namespace, policy and artifact authorizations, no unbounded global memory | data inaccessible from other workspace principal |
| T18 | Stale artifact revocation evasion | content hash pins, revocation list and dependency lineage invalidation, deny on missing hash | old pinned graph refuses revoked skill |
| T19 | CI supply chain compromise | actions pinned to SHA, lock hashes/dep audit, minimum permissions, OIDC, environments, tag protections, attestations | malicious PR cannot publish; release artifacts checked |
| T20 | Unsigned desktop update hijack | verified update signatures, platform code signing/notarization and rollback | tampered update refused |
| T21 | OS screenshot/clipboard disclosure | explicit per-action consent, data classification, no global background capture | privacy consent revoked mid-run stops capture |
| T22 | False sandbox protection claims | runtime capability probe, attack harness run on actual OS/backend, unsupported execution disabled | failure to attest provider -> SANDBOX_UNAVAILABLE |

## Capability policy design

- Grants: `{principal, session_id, run_id, action, exact_target, args_digest, max_uses, expires_at, max_bytes, risk, approval_id, policy_version}`. Signed by kernel/OS secure storage or opaque ID bound to server-side trusted state. Unknown fields ignored/rejected conservatively; never model-issued.
- Risk tiers: READ_PUBLIC (approved domain; perhaps per-goal), READ_WORKSPACE (explicit workspace), WRITE_WORKSPACE (exact diff/action), EXTERNAL_SIDE_EFFECT (send/publish/pay/delete; fresh one-time approval), ADMIN/SECRETS (not MVP). Default deny *all* unless configured; browser passive reads still subject to network restrictions.
- Approval UX shows action executable source hash, target domain/path, exact arguments, blast radius, cost ceiling, potential data disclosure, whether reversible. A changed hash or target invalidates approval.
- MCP server credentials and third-party OAuth audience-bounded, token passthrough forbidden; use official MCP auth security guidance at time of implementation.
- Browser fetch explicitly validates destination at every redirect; prevent private/loopback/link-local and cloud metadata access (incl IPv6), rebinding; server auth cookies never transferred into generated code or AI prompt.
- Worker artifacts are created in private workspace; mount only allowlisted read-only or scratch volumes, never share host home/checkout/daemon socket; drop privileges; prevent privileged container flags. If real platform isolation cannot be verified, disable code execution.
- Prompt guardrails can help detect suspicious content, but **OS-level access enforcement is the primary control**.

## Sandbox acceptance protocol

For each supported Windows/macOS/Linux backend, create disposable host fixture with fake SSH key, cloud key, browser profile and secret text. Execute malicious worker payloads that try reads, writes, network exfil/SSRF, spawn, CPU/memory/disk exhaustion, module loading, symlink traversal and container engine access. Observe from outside the worker that no forbidden action succeeded, terminate worker and record backend image/revision/OS/container versions, rules and logs. If ANY isolation-critical scenario fails, mark backend `UNSAFE` and generated tool execution disabled. Don't try to 'fix' merely by asking model not to do it.

**Local-host nuance:** a container with a bind mount of user home, Docker socket or access to host network may fully compromise the host. On Windows/macOS virtualization backends differ, and on Linux rootless configuration/cgroup/network policies must be validated. Adopt tested VM isolation where stronger boundary needed; document requirements (e.g. virtualization available) and limitations.

## Evaluation and release protection

- Candidate authors cannot edit trusted evaluator, benchmark data, git workflow/release configs or sanitizer through permitted graph mutation. Sealed tests stored in separate read-only service/checkout and not exposed to proposer workspace.
- Metrics use deterministic independent oracles wherever possible; model judge outputs are logged as non-authoritative signals. Safety gates veto metric improvements.
- Codex development agent may edit repo source and CI in reviewable PRs; **that is human-controlled engineering workflow**, not runtime self-evolution. Runtime-generated code must never gain direct access to source checkout or CI release credentials.
- GitHub release workflows never run untrusted PR code with publishing credentials or OIDC publish permissions. Protect tags/environments, require human reviewer before PyPI/desktop production release.

## Security response and incident drills

- Safe stop with audit event, rotate/revoke affected grants, quarantine node/artifact/skill and lineage, pin logs, notify user of exact suspicious action, provide diagnostics export stripped of secrets.
- Test restore from backup, corrupted DB, keychain failure, update rollback and compromised tool manifest.
- Conduct independent security review and optional authorized third-party penetration test before calling public desktop package production-grade; document residual risk with owner/date.

## References

OWASP 2026 agentic incidents: https://genai.owasp.org/2026/10/08/genai-and-agentic-ai-exploit-roundup-q3-2026/ ; MCP authorization requirements: https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/specification/2026-07-28/basic/authorization/security-considerations.mdx ; Tauri capabilities: https://v2.tauri.app/security/capabilities/ ; PyPI publishing threat model: https://docs.pypi.org/trusted-publishers/security-model/ .
