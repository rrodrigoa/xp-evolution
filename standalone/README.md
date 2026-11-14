# xp-evolution

Standalone agent authoring, conversation, and Historia from Chronusphaera's
Agent Editor and JavaScript LangGraph runtime. Chronusphaera is not a runtime
dependency. The extraction baseline is StreamSQL commit `2a03048`.

## Run locally

With Node.js 24 installed, run these commands from the `standalone/` directory.
Prefer the repository root: `npm run setup` checks for locked SQLite DLLs
before installing, and `npm start` launches the service. See the
[Windows recovery steps](../README.md#recover-from-a-windows-sqlite-lock)
if an older server is still running.

```sh
npm ci
npm run build
npm start
```

Open `http://127.0.0.1:8780`. Use the Agent chat profile settings to connect
Ollama or an OpenAI-compatible API. The latter expects the API base URL
including its version segment, for example `https://example.test/v1`.
Environment bindings use variables prefixed with `XP_EVOLUTION_SECRET_`.

The server binds to loopback by default. Use `PORT` to change the port and
`XP_EVOLUTION_DB` to set the SQLite path. Back up the database, its adjacent
checkpoint database, and model encryption key. Historia can retain sensitive
tool and model payloads; set `XP_EVOLUTION_DEBUG_CAPTURE=off` if this is not
appropriate. Do not share raw execution exports without reviewing them.

For a remote single-operator installation, put the service behind a TLS
reverse proxy that preserves the public Host and Authorization headers,
set `XP_EVOLUTION_PUBLIC_ORIGIN` to the exact HTTPS origin, and set a unique
`XP_EVOLUTION_OPERATOR_PASSWORD` of at least 24 characters. The Basic Auth
username is `operator`. Keep the Node port private; do not expose it directly.
There is no multi-tenant administration.

## MCP and packages

Create a connection with a trusted Streamable HTTP URL, explicit tool
allowlist, and optional provisioned bearer token from a
`XP_EVOLUTION_SECRET_` variable. Enable it and refresh tools. Add the namespaced
tools to the model and Tool nodes in the editor. Remote tool annotations do
not grant permission: the standalone runtime treats all remote calls as
approval-required actions. This version does not perform interactive OAuth
discovery or stdio process launching.

To add a Chronusphaera Speculum widget, prepare `speculum.add_widget` with a
stable request key. A Chronusphaera operator reviews it at that product's
`/mcp-operator`. Then use `chronusphaera.operation_status` and
`chronusphaera.operation_commit` with the returned operation ID. The
standalone approval and product approval are separate. If a response is lost,
check the same operation's status; do not prepare a different mutation.

Packages download as one `.xp-evolution.zip` file containing graph layout,
child graphs, inline skills and prompts, tool/approval settings, and non-secret
model and MCP configuration. Imports also accept the previous LangVision ZIP
and JSON formats. Imports produce inactive drafts and disabled
connections with fresh local identities. Rebind model profiles in the editor
and trust and enable intended endpoints before activation. Never paste
credentials into prompt text or skills; package validation rejects credential
fields but cannot identify arbitrary secrets embedded in prose.

## Try the coding agent

Coding Agent is the local system default on startup. The ZIP under
`examples/coding-agent/` is only needed for creating an independent copy
or transferring the workflow. For a first installation, the Ollama URL and
model names can be overridden using `XP_EVOLUTION_OLLAMA_URL`,
`XP_EVOLUTION_PLANNER_MODEL`, `XP_EVOLUTION_INSPECTOR_MODEL`, and
`XP_EVOLUTION_CODER_MODEL`. Later, edit saved profiles in the portal.
To use different models, edit each LLM node and select its **Model profile**.
The built-in **Default** connection uses `gpt-oss-120b-32k:latest` with
medium reasoning for planning and inspection. **Coding** uses Nanbeige
4.3 33B Q8 for implementation and verification. Ollama owns the context
size. The model connection editor refreshes installed models when opened.
Nodes without a selection inherit the
workflow, agent, or workspace profile in that order. Tool and data nodes do not
invoke a model. Approval nodes can select a profile for model-written wording.

New Ollama profiles default to a 15-minute request limit. Set
`XP_EVOLUTION_OLLAMA_TIMEOUT_MINUTES` before startup to change the server default
for profiles saved without an explicit timeout. Existing profiles retain their
saved **Request timeout (seconds)**; set it to 900 if needed. Coding turns get
60 minutes of active execution by default (`XP_EVOLUTION_CODING_ACTIVE_MINUTES`).
Approval wait does not consume that budget, and neither setting changes the
Docker runner or web tool limits.
Under **Coding Workspace**, enter an existing, dedicated local project folder.
Enable edit requests only if desired. Do not grant a home folder, live profile
folder, or a directory that contains credentials. Access expires after one hour
or when the service stops. The feature is available in local-only mode.

The agent uses local workspace tools for file access and exact approvals for
edits and commands. Commands use Docker with a disposable copy, not a mount
of the source folder. Make sure Docker's Linux engine is running and
`python:3.12-slim` is already cached. Bash and Python work with this image;
for PowerShell commands, set `XP_EVOLUTION_CODING_IMAGE` to a locally built image
containing Python, Bash, and PowerShell. The runner never downloads images.

**Web research:** The local Coding Agent includes `web.fetch` and
`web.search`. Give it a public URL to read with `web.fetch`; no external
MCP connection is required. To search by keyword, set `XP_EVOLUTION_SEARCH_URL` to a trusted SearXNG
`/search` endpoint with JSON results enabled. Restart xp-evolution. To use
that same research service via optional MCP, add the
connection `web` at `http://127.0.0.1:8780/mcp/research` with allowlist
`search,fetch`. Enable and refresh it, then add `web.search` and `web.fetch`
to the reasoning and Tool nodes. Alternatively set
`XP_EVOLUTION_PACKAGE_RESEARCH_URL` to the MCP URL before regenerating the ZIP
to include that disabled connection template. The MCP does not receive
workspace files unless an operator approves the exact request arguments.

Rebuild the example ZIP from the repository root with
`node standalone/scripts/package-coding-agent.mjs`. Run the isolated browser
check with `node standalone/tests/coding-agent-smoke.mjs`. Setting
`XP_EVOLUTION_REAL_CODING=1` runs the Tetris prompt with a cached Ollama model.
The harness approves only the test folder's file and command operations; do
not point automated approval at a live workspace.

## Verify

Run `npm test` for isolated MCP, package, and model transport checks.
`npm run test:browser` uses Chromium and the cached Qwen model against a
disposable standalone instance on port 18780. Set
`XP_EVOLUTION_CHRONUS_FIXTURE=http://127.0.0.1:17877` to include the optional
cross-service product check, using a disposable Chronusphaera instance
configured for the test workspace and credentials in the fixture.
