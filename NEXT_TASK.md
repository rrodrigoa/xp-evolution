# Next task

**V37 · Windows interactive terminal.** Verify an independently isolated Windows
PowerShell environment before registering agent terminal tools. The next runnable
substep is a fixed ConPTY smoke with `open`, `send_text`, `get_screen`, and
`close`, using a disposable Git-prompt fixture. See
[ADR-009](docs/architecture/ADR-009-windows-terminal.md) for the boundary
and integration with the existing capability host.

## Previous workbench queue

**Coding-first MVP.** C00 complete. C01 complete - Ollama model discovery and selection. Next: C02: local workbench with projects, conversations, file inspection, and synthetic graph demo. See docs/evidence/coding/C00.md for current status and next steps.

**Windows workbench.** Run the portable executable and use the project sidebar,
chat agent selector, graph editor and mock MCP configuration. See `desktop/README.md`
for the direct launch and live test commands.

**Release work is deferred.** V34 installer/platform evidence and V35 production
release gates are tracked in `docs/evidence/release-readiness.md`.
