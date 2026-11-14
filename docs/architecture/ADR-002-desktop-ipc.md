# ADR-002 — Desktop process boundary

The native Tauri host owns process spawning. It sends one bounded JSON frame
through anonymous pipes to a trusted Python interpreter or packaged sidecar.
Every process has a fresh cryptographic token and request ID. Python checks
the token and protocol before dispatch. Rust checks the response ID, protocol
and version. Timeouts reap the process. Browser content does not receive the
token or choose a program, workspace path or shell command.
