# Working demos from first session to Phase 6

**Status distinction:** Only the V00 offline POC and its code are included in this V2 ZIP. V01 validation and V02 proposal commands are also supplied as starter functionality but require Codex to verify/harden them. All other demo verbs in this table are **contractual targets** for Codex to implement, not functioning endpoints yet.

| At this increment | What a user can really try | Must see and know | No hidden assumption |
|---|---|---|---|
| V00 (included) | `python -m xp_libs_evolver demo --out .evolver-demo/first` | Before graph, candidate graph, mutation, fixture score, run manifest | Synthetic scoring; **no real LangVision execution** |
| V01 (included; harden) | `python -m xp_libs_evolver validate contracts/examples/graph-v1.json` | Validated digest or explicit rejection | Structural validation only |
| V02 (included; extend diff) | `propose <base.json> <proposal.json> --out <new.json>` | Safe staged candidate without execution | No model inference, grants or side effects |
| V03 (target) | Open local graph before/after viewer | Graph nodes and diff visually | Read-only, no network required |
| V05 (target) | `demo --engine langvision` | **Real** LangVision 2-node run + pinned trace | Requires verified LangVision SDK |
| V06–V11 (target) | Type a goal, preview an adaptive graph, then execute on LV | Goal, plan, model profile, trace, cancellation | Local-model probe opt-in |
| V12–V17 (target) | Teach a skill, review a generated node, run only if authorized | Skill package, code digest, sandbox trace, consent | No sandbox => explicit denial |
| V18–V21 (target) | Run baseline vs candidate, inspect tradeoffs, promote/rollback | Reproducible eval results, isolated holdout | Real-world gain not assumed |
| V22–V25 (target) | Restart; repeat a related goal; reuse stored approved knowledge | Stored graph/skill provenance and cost evidence | No opaque arbitrary memory trust |
| V26–V28 (target) | Compare competing planner topologies | Meta candidate, ablations, fixed scorer | Cannot modify permissions/evaluation kernel |
| V29–V30 (target) | Open desktop app and see local saved graph then real sidecar | Genuine Tauri shell and authenticated IPC | Desktop shell first; no broad automation |
| V31–V33 (target) | Review graph, allow bounded site access, edit temp workspace | Real capabilities with per-action approval | OS-specific limitations visible |
| V34–V35 (target) | Install prerelease, verify signed release and rollback | Real OS installers, hashes, E2E receipts | Only advertise tested OS/entitlements |

## How evidence should evolve

- Every demo prints or saves `engine`, `mode`, `feature_flags`, `graph_digest`, `run_id` (when runtime exists), `model_calls`, `network_calls`, and `security_policy_version` (when broker exists).
- Early examples use literal `engine: offline-illustration` and `langvision_executed: false`. A synthetic fixture score can never appear in release KPIs as benchmark evidence.
- The user must be able to run the **latest** demo after each Codex session without needing upcoming phases. Where LangVision or sandbox is not installed, the prior safe demo remains available and the new feature explains its missing dependency.
- A future demo is not counted as implemented merely by adding its command to help text. CLI must actually exercise the corresponding code path and tests on real/approved fixtures.
