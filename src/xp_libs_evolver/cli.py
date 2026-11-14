"""Local-first graph preflight and a clearly labeled offline demonstration."""

from __future__ import annotations

import argparse
import asyncio
import json
import sqlite3
import sys
from difflib import unified_diff
from pathlib import Path

from xp_libs_evolver.acquisition import acquire_demo
from xp_libs_evolver.broker import CapabilityBroker, validate_action
from xp_libs_evolver.desktop_ipc import desktop_doctor
from xp_libs_evolver.docker_sandbox import run_candidate_tests, verify_docker_sandbox
from xp_libs_evolver.doctor import checkout_report
from xp_libs_evolver.evaluation import evaluate_suite, search_candidates
from xp_libs_evolver.graph import (
    GraphContractError,
    apply_proposal,
    canonical_digest,
    validate_graph,
)
from xp_libs_evolver.langvision_runtime import run_langvision_demo
from xp_libs_evolver.library import ExperienceCatalog, remember_demo, reuse_goal
from xp_libs_evolver.meta import compare_strategies, evaluate_meta, meta_demo
from xp_libs_evolver.model_provider import (
    ModelProfile,
    probe_models,
    probe_ollama_models,
)
from xp_libs_evolver.nodes import build_node, verify_node
from xp_libs_evolver.planning import plan_goal
from xp_libs_evolver.poc import run_demo, save_demo
from xp_libs_evolver.promotion import RevisionPointer, default_search_suite, select_revision
from xp_libs_evolver.research import extract_fixture, fetch_source
from xp_libs_evolver.runs import run_adaptive_demo, run_goal
from xp_libs_evolver.sandbox import require_verified_executor, sandbox_report
from xp_libs_evolver.skills import create_skill, verify_skill
from xp_libs_evolver.viewer import graph_report

_MAX_JSON_BYTES = 1024 * 1024


def _unique_object(pairs: list[tuple[str, object]]) -> dict[str, object]:
    fields: dict[str, object] = {}
    for key, value in pairs:
        if key in fields:
            raise GraphContractError("JSON_INVALID", "Duplicate object key")
        fields[key] = value
    return fields


def _reject_constant(_: str) -> object:
    raise GraphContractError("JSON_INVALID", "Use finite JSON numbers")


def _json(path: Path) -> object:
    try:
        with path.open("rb") as stream:
            raw = stream.read(_MAX_JSON_BYTES + 1)
        if len(raw) > _MAX_JSON_BYTES:
            raise GraphContractError("JSON_INVALID", "File exceeds 1 MiB")
        return json.loads(
            raw.decode("utf-8"), object_pairs_hook=_unique_object, parse_constant=_reject_constant
        )
    except OSError as exc:
        raise GraphContractError("JSON_UNREADABLE", exc.strerror or "Could not read file") from exc
    except UnicodeDecodeError as exc:
        raise GraphContractError("JSON_INVALID", "Save the file as UTF-8") from exc
    except json.JSONDecodeError as exc:
        location = f"line {exc.lineno}, column {exc.colno}"
        raise GraphContractError("JSON_INVALID", f"Syntax error at {location}") from exc
    except GraphContractError:
        raise
    except (ValueError, RecursionError) as exc:
        raise GraphContractError("JSON_INVALID", "JSON number or nesting exceeds limits") from exc


def _write_new(path: Path, content: str) -> None:
    try:
        stream = path.open("x", encoding="utf-8", newline="\n")
    except FileExistsError as exc:
        raise GraphContractError("OUTPUT_EXISTS", "Refusing to overwrite output") from exc
    try:
        with stream:
            stream.write(content)
    except OSError:
        path.unlink(missing_ok=True)
        raise


def _graph_json(graph: object) -> str:
    return json.dumps(graph, indent=2, sort_keys=True) + "\n"


def _graph_diff(base: dict[str, object], candidate: dict[str, object]) -> str:
    return "".join(
        unified_diff(
            _graph_json(base).splitlines(keepends=True),
            _graph_json(candidate).splitlines(keepends=True),
            fromfile=f"base {canonical_digest(base)}",
            tofile=f"candidate {canonical_digest(candidate)}",
        )
    )


def main() -> None:
    parser = argparse.ArgumentParser(
        description="xp-evolutions: offline graph workbench (not an agent)"
    )
    parser.add_argument("--version", action="version", version="xp-evolutions 0.1.0 prototype")
    commands = parser.add_subparsers(dest="command")
    demo = commands.add_parser("demo", help="run the offline POC or the LangVision fixture")
    demo.add_argument(
        "showcase", choices=("adaptive", "acquire", "evolve", "remember", "meta"), nargs="?"
    )
    demo.add_argument("--engine", choices=("offline", "langvision"), default="offline")
    demo.add_argument("--workspace", type=Path, help="local approval workspace for acquire")
    demo.add_argument("--approval-file", type=Path, help="local receipt from capabilities approve")
    demo.add_argument(
        "--docker-desktop", action="store_true", help="explicit isolation for acquire"
    )
    demo.add_argument(
        "--out", type=Path, help="save versioned demo JSON artifacts in new directory"
    )
    validation = commands.add_parser(
        "validate", help="validate a draft graph JSON without execution"
    )
    validation.add_argument("graph", type=Path)
    proposal = commands.add_parser(
        "propose", help="stage a candidate graph; no execution or privileges"
    )
    proposal.add_argument("graph", type=Path)
    proposal.add_argument("proposal", type=Path)
    proposal.add_argument("--out", type=Path, required=True)
    diff = commands.add_parser("diff", help="compare two validated graph revisions")
    diff.add_argument("base", type=Path)
    diff.add_argument("candidate", type=Path)
    diff.add_argument("--out", type=Path, help="save the unified diff to a new file")
    view = commands.add_parser("view", help="write a read-only HTML graph report")
    view.add_argument("--graph", type=Path, required=True)
    view.add_argument("--base", type=Path, help="show changes from this graph")
    view.add_argument("--out", type=Path, help="defaults to the graph path with .html extension")
    doctor = commands.add_parser("doctor", help="report local LangVision source and SDK metadata")
    doctor_target = doctor.add_mutually_exclusive_group(required=True)
    doctor_target.add_argument("--langvision", type=Path)
    doctor_target.add_argument("--desktop", action="store_true")
    plan = commands.add_parser("plan", help="preview a deterministic LangVision workflow")
    plan.add_argument("goal")
    plan_mode = plan.add_mutually_exclusive_group(required=True)
    plan_mode.add_argument("--dry-run", action="store_true")
    plan_mode.add_argument("--show-mutations", action="store_true")
    plan.add_argument("--out", type=Path, help="save a plan to a new JSON file")
    models = commands.add_parser("models", help="inspect available model profiles")
    model_commands = models.add_subparsers(dest="models_command", required=True)
    probe = model_commands.add_parser("probe", help="list fixture or explicit loopback models")
    probe.add_argument("--url", help="OpenAI-compatible loopback base URL")
    run = commands.add_parser("run", help="execute a bounded local goal using LangVision")
    run.add_argument("goal_file", type=Path)
    run.add_argument("--trace", action="store_true", help="stream redacted events to stderr")
    run.add_argument("--timeout", type=float, default=10.0, help="run timeout in seconds, up to 10")
    run.add_argument("--model-profile", choices=("fixture", "local"), default="fixture")
    run.add_argument("--model-url", help="explicit numeric loopback URL for the local profile")
    run.add_argument("--model-id", help="model ID for the local profile")
    run.add_argument("--max-output-tokens", type=int, default=128)
    skills = commands.add_parser("skills", help="build and verify versioned skill data")
    skill_commands = skills.add_subparsers(dest="skill_command", required=True)
    create = skill_commands.add_parser("create", help="build a deterministic skill bundle")
    create.add_argument("--from", dest="request", type=Path, required=True)
    create.add_argument("--out", type=Path, help="save the bundle to a new JSON file")
    verify = skill_commands.add_parser("verify", help="verify a generated skill bundle")
    verify.add_argument("bundle", type=Path)
    research = commands.add_parser("research", help="extract untrusted source text")
    source = research.add_mutually_exclusive_group(required=True)
    source.add_argument("--fixture", type=Path)
    source.add_argument("--url", help="HTTPS URL to fetch after explicit domain approval")
    research.add_argument("--allow-domain", help="exact DNS domain approved for this fetch")
    sandbox = commands.add_parser("sandbox", help="inspect the generated-code isolation boundary")
    sandbox_commands = sandbox.add_subparsers(dest="sandbox_command", required=True)
    sandbox_doctor = sandbox_commands.add_parser(
        "doctor", help="report verified executor availability"
    )
    sandbox_doctor.add_argument(
        "--docker-desktop",
        action="store_true",
        help="run isolation probes against the local Windows Linux engine",
    )
    sandbox_commands.add_parser("check", help="require an independently verified executor")
    nodes = commands.add_parser("nodes", help="stage and inspect quarantined node candidates")
    node_commands = nodes.add_subparsers(dest="node_command", required=True)
    build = node_commands.add_parser("build", help="build inert source and test data")
    build.add_argument("--fixture", type=Path, required=True)
    build.add_argument("--out", type=Path, help="save the candidate to a new JSON file")
    test_node = node_commands.add_parser("test", help="require isolation before running tests")
    test_node.add_argument("candidate", type=Path)
    test_node.add_argument(
        "--docker-desktop",
        action="store_true",
        help="probe and use Windows Docker Desktop isolation",
    )
    capabilities = commands.add_parser("capabilities", help="manage exact local action approvals")
    capability_commands = capabilities.add_subparsers(dest="capability_command", required=True)
    cap_inspect = capability_commands.add_parser(
        "inspect", help="show request state and redacted audit"
    )
    cap_request = capability_commands.add_parser(
        "request", help="preview and request an exact action"
    )
    cap_approve = capability_commands.add_parser("approve", help="approve the matching preview")
    cap_revoke = capability_commands.add_parser("revoke", help="revoke an unconsumed approval")
    for command in (cap_inspect, cap_request, cap_approve, cap_revoke):
        command.add_argument("--workspace", type=Path, required=True)
    for command in (cap_request, cap_approve):
        command.add_argument("--action", type=Path, required=True)
    for command in (cap_approve, cap_revoke):
        command.add_argument("request_id")
    cap_request.add_argument("--ttl", type=int, default=120)
    cap_approve.add_argument("--token-out", type=Path, help="write the receipt to a new local file")
    evaluate = commands.add_parser("eval", help="grade paired fixture runs on LangVision")
    evaluate.add_argument("suite", type=Path)
    evaluate.add_argument("--out", type=Path, help="write a new evaluation report")
    evolve = commands.add_parser("evolve", help="search reviewed LangVision revisions")
    evolve.add_argument("--max-candidates", type=int, default=3)
    evolve.add_argument("--fixtures", type=Path)
    evolve.add_argument("--out", type=Path, help="write a new search archive")
    evolution_action = evolve.add_mutually_exclusive_group()
    evolution_action.add_argument("--promote-if-better", action="store_true")
    evolution_action.add_argument("--rollback", action="store_true")
    evolve.add_argument("--dry-run", action="store_true")
    evolve.add_argument("--workspace", type=Path, default=Path(".evolver-demo/evolution"))
    evolve.add_argument("--expect", help="expected active revision digest for a write")
    library = commands.add_parser("library", help="manage local content-addressed experience")
    library_commands = library.add_subparsers(dest="library_command", required=True)
    lib_list = library_commands.add_parser("list", help="list catalog entries")
    lib_add = library_commands.add_parser("add", help="stage an evidence artifact")
    lib_export = library_commands.add_parser("export", help="verify and export an entry")
    lib_approve = library_commands.add_parser("approve", help="approve a reviewed graph template")
    lib_recommend = library_commands.add_parser(
        "recommend", help="find an approved graph for a goal"
    )
    lib_revoke = library_commands.add_parser("revoke", help="revoke a graph or skill")
    lib_delete = library_commands.add_parser(
        "delete", help="remove revoked payload and keep a tombstone"
    )
    lib_run = library_commands.add_parser("run", help="execute an approved catalog graph")
    for command in (
        lib_list,
        lib_add,
        lib_export,
        lib_approve,
        lib_recommend,
        lib_revoke,
        lib_delete,
        lib_run,
    ):
        command.add_argument("--workspace", type=Path, default=Path(".evolver-demo/library"))
    lib_add.add_argument("--kind", choices=("graph", "skill", "run", "archive"), required=True)
    lib_add.add_argument("--file", type=Path, required=True)
    lib_export.add_argument("--id", required=True)
    lib_export.add_argument("--out", type=Path)
    lib_approve.add_argument("--id", required=True)
    lib_recommend.add_argument("--goal", required=True)
    lib_revoke.add_argument("--id", required=True)
    lib_delete.add_argument("--id", required=True)
    lib_run.add_argument("--request", type=Path, required=True)
    meta = commands.add_parser("meta", help="inspect bounded planner strategies")
    meta_commands = meta.add_subparsers(dest="meta_command", required=True)
    meta_propose = meta_commands.add_parser("propose", help="preview reviewed planner topologies")
    meta_propose.add_argument("--fixture", type=Path, required=True)
    meta_propose.add_argument("--execute", action="store_true", help="include real strategy traces")
    meta_evaluate = meta_commands.add_parser("evaluate", help="grade a bounded set of strategies")
    meta_evaluate.add_argument("--max-iterations", type=int, default=2)
    meta_evaluate.add_argument("--out", type=Path)
    ui = commands.add_parser("ui", help="serve the offline coding workbench on loopback")
    ui.add_argument("--host", default="127.0.0.1")
    ui.add_argument("--port", type=int, default=8765)
    ui.add_argument("--data-dir", type=Path, default=Path(".evolver-demo/coding-ui"))
    args = parser.parse_args()
    try:
        if args.command == "ui":
            from xp_libs_evolver.coding_ui import serve_ui

            serve_ui(args.host, args.port, args.data_dir)
        elif args.command == "demo" and args.showcase and args.engine != "langvision":
            parser.error("DEMO_ENGINE_REQUIRED: The selected demo requires --engine langvision")
        elif args.command == "demo" and args.engine == "langvision":
            if args.showcase == "adaptive":
                manifest = asyncio.run(run_adaptive_demo())
                filename = "adaptive-run.json"
            elif args.showcase == "acquire":
                approval = _json(args.approval_file) if args.approval_file is not None else None
                if args.approval_file is not None and approval is None:
                    parser.error("APPROVAL_REQUIRED: Expected a local approval receipt")
                manifest = asyncio.run(
                    acquire_demo(
                        args.workspace or Path(".evolver-demo/acquire"),
                        approval=approval,
                        docker_desktop=args.docker_desktop,
                    )
                )
                filename = (
                    "acquire-preview.json"
                    if manifest["status"] == "approval_required"
                    else "acquire-run.json"
                )
            elif args.showcase == "evolve":
                decision = asyncio.run(select_revision(default_search_suite()))
                trials = decision["search"]["trials"]
                baseline_trial = trials[0]
                candidate_trial = next(
                    t for t in trials if t["digest"] == decision["candidate_digest"]
                )
                manifest = {
                    "fixture": "evolution-v1",
                    "engine": "langvision",
                    "selection": decision,
                    "diff": _graph_diff(baseline_trial["workflow"], candidate_trial["workflow"]),
                    "active_digest": baseline_trial["digest"],
                }
                filename = "evolution-run.json"
            elif args.showcase == "remember":
                manifest = asyncio.run(
                    remember_demo(args.workspace or Path(".evolver-demo/remember"))
                )
                filename = (
                    "remember-reused.json"
                    if manifest["state"] == "reused"
                    else "remember-seed.json"
                )
            elif args.showcase == "meta":
                manifest = asyncio.run(meta_demo())
                filename = "meta-run.json"
            else:
                manifest = run_langvision_demo()
                filename = "langvision-run.json"
            if args.out is not None:
                if args.out.is_symlink():
                    parser.error("Output location cannot be a symbolic link")
                args.out.mkdir(parents=True, exist_ok=True)
                _write_new(args.out / filename, _graph_json(manifest))
            print(_graph_json(manifest), end="")
        elif args.command == "demo":
            result = run_demo()
            baseline = result["evaluation"]["baseline"]
            candidate = result["evaluation"]["candidate"]
            print("XP Evolver - SYNTHETIC OFFLINE POC (not LangVision/AI execution)")
            print(f"Graph: {result['manifest']['baseline_digest']}")
            print(f"Candidate: {result['manifest']['candidate_digest']}")
            print(f"Toy fixture: {baseline['correct']}/{baseline['total']} -> ", end="")
            selected = result["evaluation"]["candidate_selected"]
            print(f"{candidate['correct']}/{candidate['total']}; selected={selected}")
            print(result["evaluation"]["explanation"])
            if args.out is not None:
                paths = save_demo(args.out, result)
                print("Saved: " + ", ".join(str(p) for p in paths))
        elif args.command == "validate":
            try:
                graph = validate_graph(_json(args.graph))
                digest = canonical_digest(graph)
            except GraphContractError as exc:
                parser.error(f"{exc.code}: {ascii(str(args.graph))}: {exc}")
            print(f"VALID {graph['id']} {digest}")
        elif args.command == "propose":
            graph = apply_proposal(validate_graph(_json(args.graph)), _json(args.proposal))
            digest = canonical_digest(graph)
            _write_new(args.out, _graph_json(graph))
            print(f"STAGED {graph['id']} {digest}")
        elif args.command == "diff":
            base = validate_graph(_json(args.base))
            candidate = validate_graph(_json(args.candidate))
            content = _graph_diff(base, candidate)
            if args.out is None:
                print(content or "No graph changes\n", end="")
            else:
                _write_new(args.out, content)
                print(f"SAVED {args.out}")
        elif args.command == "view":
            graph = validate_graph(_json(args.graph))
            comparison = None
            if args.base is not None:
                comparison = _graph_diff(validate_graph(_json(args.base)), graph)
                comparison = comparison or "No graph changes"
            output = args.out if args.out is not None else args.graph.with_suffix(".html")
            _write_new(output, graph_report(graph, comparison))
            print(f"SAVED {output}")
        elif args.command == "doctor":
            if args.desktop:
                print(_graph_json(desktop_doctor()), end="")
            else:
                print(checkout_report(args.langvision))
        elif args.command == "plan":
            preview = plan_goal(args.goal, show_mutations=args.show_mutations)
            if "mutation" in preview:
                preview["mutation"]["diff"] = _graph_diff(
                    preview["workflow"], preview["mutation"]["candidate"]
                )
            rendered = _graph_json(preview)
            if args.out is not None:
                _write_new(args.out, rendered)
            print(rendered, end="")
        elif args.command == "models":
            print(_graph_json(probe_models(args.url)), end="")
        elif args.command == "run":

            def trace(run_id: str, event: dict[str, object]) -> None:
                print(
                    json.dumps({"run_id": run_id, **event}, sort_keys=True),
                    file=sys.stderr,
                    flush=True,
                )

            result = asyncio.run(
                run_goal(
                    _json(args.goal_file),
                    timeout=args.timeout,
                    event_sink=trace if args.trace else None,
                    profile=ModelProfile(
                        args.model_profile, args.model_url, args.model_id, args.max_output_tokens
                    ),
                )
            )
            print(_graph_json(result), end="")
        elif args.command == "skills" and args.skill_command == "create":
            bundle = _graph_json(create_skill(_json(args.request)))
            if args.out is not None:
                _write_new(args.out, bundle)
            print(bundle, end="")
        elif args.command == "skills":
            verified = verify_skill(_json(args.bundle))
            print(f"VERIFIED skill bundle {canonical_digest(verified)}")
        elif args.command == "research":
            if args.fixture is not None and args.allow_domain is None:
                sources = extract_fixture(_json(args.fixture))
            elif args.url is not None and args.allow_domain is not None:
                sources = fetch_source(args.url, args.allow_domain)
            else:
                parser.error("Provide either --fixture or --url with --allow-domain")
            print(_graph_json(sources), end="")
        elif args.command == "sandbox" and args.sandbox_command == "doctor":
            report = (
                {"available": True, **verify_docker_sandbox()}
                if args.docker_desktop
                else sandbox_report()
            )
            print(_graph_json(report), end="")
        elif args.command == "sandbox":
            require_verified_executor()
        elif args.command == "nodes" and args.node_command == "build":
            candidate = _graph_json(build_node(_json(args.fixture)))
            if args.out is not None:
                _write_new(args.out, candidate)
            print(candidate, end="")
        elif args.command == "nodes":
            node = _json(args.candidate)
            if args.docker_desktop:
                print(_graph_json(run_candidate_tests(node)), end="")
            else:
                verify_node(node)
                require_verified_executor()
        elif args.command == "capabilities":
            broker = CapabilityBroker(args.workspace)
            if args.capability_command == "inspect":
                print(_graph_json(broker.inspect()), end="")
            elif args.capability_command == "request":
                print(
                    _graph_json(broker.request(validate_action(_json(args.action)), args.ttl)),
                    end="",
                )
            elif args.capability_command == "approve":
                token = broker.approve(args.request_id, validate_action(_json(args.action)))
                receipt = _graph_json({"request_id": args.request_id, "token": token})
                if args.token_out is None:
                    print(receipt, end="")
                else:
                    _write_new(args.token_out, receipt)
                    print(f"APPROVED {args.request_id}")
            else:
                broker.revoke(args.request_id)
                print(f"REVOKED {args.request_id}")
        elif args.command == "eval":
            evaluation = _graph_json(asyncio.run(evaluate_suite(_json(args.suite))))
            if args.out is not None:
                _write_new(args.out, evaluation)
            print(evaluation, end="")
        elif args.command == "evolve":
            suite = _json(args.fixtures) if args.fixtures is not None else default_search_suite()
            evolve_report: object
            if args.rollback:
                if args.expect is None or args.dry_run:
                    parser.error("Rollback requires --expect with the active digest")
                baseline = plan_goal("Compare sources")["workflow_digest"]
                active = RevisionPointer(args.workspace, baseline).swap(args.expect, None)
                evolve_report = {"active_digest": active, "status": "rolled_back"}
            elif args.promote_if_better:
                selection = asyncio.run(select_revision(suite, args.max_candidates))
                baseline, candidate = selection["baseline_digest"], selection["candidate_digest"]
                pointer = RevisionPointer(args.workspace, baseline)
                active = pointer.active()
                if selection["verdict"] == "eligible" and not args.dry_run:
                    if args.expect != baseline:
                        parser.error("Promotion requires --expect with the evaluated active digest")
                    active = pointer.swap(baseline, candidate)
                evolve_report = {**selection, "active_digest": active, "dry_run": args.dry_run}
            else:
                if args.dry_run:
                    parser.error("--dry-run requires --promote-if-better")
                evolve_report = asyncio.run(search_candidates(suite, args.max_candidates))
            archive = _graph_json(evolve_report)
            if args.out is not None:
                _write_new(args.out, archive)
            print(archive, end="")
        elif args.command == "library":
            catalog = ExperienceCatalog(args.workspace)
            if args.library_command == "list":
                record: object = {"entries": catalog.list()}
            elif args.library_command == "add":
                record = {"ids": catalog.add(args.kind, _json(args.file))}
            elif args.library_command == "approve":
                catalog.approve_graph(args.id)
                record = {"id": args.id, "state": "approved"}
            elif args.library_command == "recommend":
                record = catalog.recommend(args.goal)
            elif args.library_command in ("revoke", "delete"):
                record = {
                    "id": args.id,
                    "state": catalog.retire(args.id, delete=args.library_command == "delete"),
                }
            elif args.library_command == "run":
                record = asyncio.run(reuse_goal(catalog, _json(args.request)))
            else:
                record = catalog.export(args.id)
                if args.out is not None:
                    _write_new(args.out, _graph_json(record))
            print(_graph_json(record), end="")
        elif args.command == "meta":
            if args.meta_command == "propose":
                meta_report = asyncio.run(
                    compare_strategies(_json(args.fixture), execute=args.execute)
                )
            else:
                meta_report = asyncio.run(evaluate_meta(args.max_iterations))
                if args.out is not None:
                    _write_new(args.out, _graph_json(meta_report))
            print(_graph_json(meta_report), end="")
        else:
            parser.print_help()
    except (GraphContractError, OSError) as exc:
        parser.error(f"{getattr(exc, 'code', type(exc).__name__)}: {exc}")
    except sqlite3.Error:
        parser.error("APPROVAL_STORE_UNAVAILABLE: Could not access the local approval store")
    except KeyboardInterrupt:
        parser.exit(130, "Run cancelled\n")
