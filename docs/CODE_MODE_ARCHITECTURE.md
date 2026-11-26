# LangVision Stage 8 — Code Mode architecture and execution guarantees

## Decision

Replace ALL *model-visible native built-in tool calls* with only two function definitions:

- `code.search({query})` — small, node-permission-scoped catalog search, including exact JSON argument schemas.
- `code.execute({code, authorizedCalls?})` — a bounded TypeScript/JavaScript program, composed with `tools.search(query)`, `tools.describe(name)`, and `await tools.call(name, jsonArgs)`.

`finish_step` remains a non-tool graph-exit protocol. Connected external MCP capabilities can remain model-visible through their independent MCP connection; they are NOT bridged into the internal Code Mode catalog. Existing task/subtask, workspace, Windows UI, browser, terminal, experience, history, Code Changes, and other *registered internal* capabilities become program-only leaf calls, with no privileged backdoor. No node gains a new capability by virtue of adopting Code Mode.

Example, after discovering and verifying a tool's actual schema:

```typescript
const hits = await tools.call("workspace.search", { pattern: "TODO" });
const first = hits.result.files[0];
const detail = await tools.call("workspace.read", { path: first.path });
return {path:first.path, length:detail.result.content.length};
```

This is an example of data flow, not a statement that the active workspace tools have precisely those result properties: use `code.search`, then `tools.describe`, for actual contracts.

## Trust and approval boundaries

1. LangGraph v5 pinned graph lists every authorized leaf capability, under existing `settings.toolNames`. The public model sees `code.search` and `code.execute` instead of those internal names. This is a view, not a grant. A model-sent direct built-in tool call is rejected, including at checkpointed dispatch.
2. Code source and an optional `authorizedCalls` manifest are saved as a single immutable request. The parent request fingerprint includes the complete code and manifest. Every manifest tool receives a preflight and revision snapshot prior to approval. The human UI receives both program source and exact proposed actions.
3. During execution the AST interpreter cannot reach `require`, `process`, `globalThis`, `fetch`, `eval`, prototype constructors, dynamic imports, arbitrary function definitions or unrestricted Node.js APIs. It only possesses bounded JSON, pure transforms and explicitly mediated tool callbacks.
4. Each invoked leaf is checked against the pinned node tool names again. Its arguments are validated against the registered tool schema; its preflight is repeated; and for writes its exact name, JSON args, and revision must match one unused, human-approved manifest entry. This approval is consumed once per entry. Computed unknown write arguments require a separate read-only program followed by a new exact approval.
5. The leaf *re-enters* the existing `primitiveAgentAdapters.prepareTools` and `.executeTools` implementation, producing `ai_primitive_calls`, `ai_tool_calls`, per-tool spans, saved approvals and Historia evidence. No new native shell execution route exists in this layer.
6. Script failure persists a parent failure plus all completed leaf observations. A restart does not silently repeat a partially successful program; its parent request is persisted and the leaf request IDs are deterministic.
7. The prompt carries back a small final result and receipt IDs; long leaf output stays in persisted per-tool records. The timeline exposes source, statuses, individual child receipts and Historia deep links.

## Interpreter contract and limitations

The implementation is an *AST-interpreted TypeScript subset*, not an unrestricted TypeScript runtime with Node privileges. Node 24 `node:module.stripTypeScriptTypes` removes erasable types; MIT-licensed Acorn parses JS; an explicit interpreter permits const/let, assignments to declared variables, arrays/objects, property access, `if`, bounded `for...of`, JSON methods, `map/filter/find/some/every`, plain strings and numeric operations, and `console.log`. It does NOT support imports, declarations of arbitrary callable functions, `try/catch`, `while`, actual Node APIs, or arbitrary npm packages inside the program. This is necessary because loading an untrusted agent-authored script into the privileged Windows Node process via `eval`, Node `vm` or a child process is not a safe security boundary.

The current interpreter is sequential at each tool-call point; it saves **LLM round trips**, but does not promise parallel calls, atomic transactions across shell/UI/web side effects, lower latency for every tool operation, or cost reductions without benchmark data. Runtime limits: 16 KiB source, 32 leaf calls, 30-second program deadline, 25,000 AST instructions, 1,000 loop iterations, bounded JSON output and no recursive Code Mode calls.

For a *fully general* TypeScript/Node Code Mode runtime later, use a separate locked-down Windows sandbox with a brokered RPC boundary, no user credentials, no direct filesystem/network, hard CPU/memory/time quotas, and the **same** signed or fingerprinted per-tool manifest/approval protocol. Do not change to `eval` or a privileged worker just to support more TypeScript syntax.

## Test matrix — release blocking

- Protocol: all internal calls (including skills, task progress, browser, terminal, Windows UI, Git, experience and history) **only** through `code.execute`; direct legacy internal tool calls rejected, including on resume.
- Authorization: one fixed pinned node allowlist, cross-project grant isolation, exact manifest and revision checks, repeated edits consume separate approvals, unapproved computed writes denied, long output cannot smuggle instructions.
- Correctness: dependent read -> read; file edit -> verification -> task evidence; terminal.open -> interactive send -> wait_for -> output; web navigate -> snapshot; UI list -> snapshot -> click; each individual child receipt in Historia.
- Partial failure: sequence executes read, edit, then fails; edit is not replayed after restart; parent and leaf are consistent, no false completion or missing applied code-change evidence.
- Plan/evolution: requirePlan initially publishes progress via script; no `finish_step` without required plan; nested tasks and verification policies preserved; pinned graph evolution cannot implicitly expand Code Mode capabilities.
- Local models: GPT OSS 120B and Qwen Coder Next, actual llama.cpp OpenAI-compatible tool-call JSON, exact code text, timeout, model unload/load boundary, GPU pressure.
- UI: proposed script and exact actions in approval, complete/partial per-tool timeline, keyboard navigation, responsive VS Code dark theme, reduced-motion; no fake thinking or decorative receipts.

### Still unverified in this container

The full original checkout cannot be cloned here. Integrated `npm ci`, React/Vite compilation, full native LangGraph state-machine run, Windows ConPTY/FlaUI/Edge action flows, SQLite migrations on real data, and both llama.cpp models require the user’s Windows environment. Code Mode unit tests are not substitutes for these release gates. There are known unclosed earlier-stage items, especially a real isolated Graph Lab evaluator. See `CODEX_AGENT.md`.

## Third-party provenance

`server/vendor/acorn.mjs` is Acorn v8.15.0, MIT. The license is in `server/vendor/ACORN_LICENSE.txt`; the vendored file must remain version-pinned and the license included in redistribution. No Cloudflare proprietary software is copied; this implementation independently applies the published Code Mode architecture to the existing LangVision tool registry. The TypeScript type-stripping API is provided by Node 24+, not by a remote service.
