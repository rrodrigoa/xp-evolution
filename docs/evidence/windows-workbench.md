# Windows workbench

2026-11-12 UTC. Work was performed in the existing dirty `xp-evolution`
checkout and used the local LangVision SDK at version 0.1.0.

The Windows x64 workbench opens directly with its bundled sidecar. It stores
project chats and agent revisions in app-local SQLite. The agent editor offers
node instructions, route targets, tool selection, and a graph JSON editor.
Saved definitions execute through LangVision. Each response includes the
visited nodes, workflow identity, model and tool call counts, and event preview.

The built-in read-only MCP incident desk exposes `mock__lookup` and
`mock__capacity`. Users select tools per project and permit their use per node.
The adapter accepts only tools listed by the trusted runtime for the current
node. The Windows sidecar clears inherited environment settings. Models are
selected explicitly and the transport uses numeric HTTP loopback, fixed API
paths and bounded requests and replies. An invalid final model reply gets one
structured retry with tools disabled.

## Verification

- The Python regression run passed 278 tests with 4 skips and 91.26%
  aggregate branch-aware coverage. Skips covered the opt-in Docker test, two
  opt-in model tests, and Windows symlink permissions.
- The opt-in `tests/test_workbench.py` run passed with `qwen3.6:latest`, using
  `--model-url` and `--model-id`. The edited capacity-triage graph traversed
  `plan → investigate → verify → repair → done` and selected BETA and GAMMA
  for impact 130 with zero unused east capacity. A second agent read the
  previous answer from the same chat and returned 130 with zero tool calls.
- Default tests verify chat and project isolation, revision conflicts, invalid
  graphs, disabled tools, endpoint restrictions, transport limits, duplicate
  model requests, and redirect denial. Ruff, mypy, the frontend unit suite,
  and the locked Rust tests passed.
- Initial packaging tests found missing FastMCP transitive resources and a
  missing OpenSSL trust-policy file. The mock now uses the MCP SDK's direct
  in-memory client and server transport. The build includes the trust-policy
  file when supplied by the build interpreter.

## Portable build

PyInstaller 6.22.3 built the Python sidecar for `x86_64-pc-windows-msvc`.
`npm run tauri build -- --debug --no-bundle -- --locked --offline` built the
application. The Windows x64 ZIP contains both executables. ZIP validation
matched both entries byte for byte to the loose executables.

| File | SHA-256 |
| --- | --- |
| `xp-evolutions-windows-x64-portable.zip` | `b1ebb45f7781ea3489cfd2d1adbf4ad66551516b750ebd52bc24ddc4e051c287` |
| `xp-evolutions-desktop.exe` | `72ded8d955d212d307694b30d0e489782dfa7c4d06b7bbc466e579909b6cfbee` |
| `xp-evolutions-sidecar.exe` | `62fee6c694a7e2f5f84321acfe3c21102dd5941de7944f78e98a5fc163c787e2` |

The native test launched the loose executable with WebView2 and exercised its
DOM through DevTools. It used a fresh app data directory, configured the model
and mock tools through the UI, edited three node prompts visually, saved the
agent, and selected it from a chat. The test verified the rendered repair route
and exact capacity result, switched to an empty chat, reopened the original
chat, created and selected a second agent, and verified its answer using the
persisted history. A second project had its own chat and tool settings.

```text
node tools/smoke_windows_workbench.mjs dist/windows-workbench/xp-evolutions-desktop.exe .evolver-demo/native-workbench-1 MODEL_URL MODEL_ID
{"projects":2,"chats":3,"agentRevision":2,"mockToolsEnabled":2,"model":"qwen3.6:latest","trace":"8 model calls · 8 tool calls","historyAgent":true}
```
