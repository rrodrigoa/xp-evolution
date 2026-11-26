# xp-evolution

Work in this checkout only. Other supplied LangVision checkouts, downloaded upgrades,
and the Inkling GGUF are read-only inputs. Preserve saved graph format v5, immutable
activated revisions, approvals, project grants, Code Mode, and Historia.

This release excludes pre-training, post-training, LoRA, QLoRA and training UIs/jobs.
Inference uses llama.cpp with the operator-supplied Inkling-2-Mini GGUF for both
Thinking and Coding. Do not enable alternate models or providers implicitly.

Read RELEASE_VERIFICATION.md and REMAINING_GAPS.md before claiming release readiness.
Do not represent fixtures, syntax checks, metadata discovery, or model statements as
real execution proof. Skills and experience suggestions never grant capabilities.

Use npm scripts from standalone/ for type checking, build and tests. Test scripts
keep temporary files in .integration/test-tmp. Real Windows tests require an execution
environment that permits loopback sockets, ConPTY and NTFS junctions.
