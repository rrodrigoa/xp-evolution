"""Freeze search winners and independently assess promotion eligibility."""

import re
import sqlite3
from contextlib import closing
from pathlib import Path
from typing import NotRequired, TypedDict

from xp_libs_evolver.evaluation import SearchReport, Trial, _measure, read_cases, search_candidates
from xp_libs_evolver.graph import GraphContractError, canonical_digest


class Selection(TypedDict):
    search: SearchReport
    baseline_digest: str
    candidate_digest: str
    verdict: str
    validation: NotRequired[dict[str, object]]
    holdout: NotRequired[dict[str, object]]
    selection_digest: NotRequired[str]


def default_search_suite() -> dict[str, object]:
    return {
        "schema_version": "evolutions.eval-suite.v1",
        "cases": [
            {
                "id": "search-casefold",
                "inputs": {"first": "LATENCY budget", "second": "latency notes"},
                "expected": "latency",
            },
            {
                "id": "search-overlap",
                "inputs": {"first": "alpha beta", "second": "beta gamma"},
                "expected": "beta",
            },
        ],
    }


def _grading_suites() -> tuple[dict[str, object], dict[str, object]]:
    validation: dict[str, object] = {
        "schema_version": "evolutions.eval-suite.v1",
        "cases": [
            {
                "id": "validation-case",
                "inputs": {"first": "QUALITY report", "second": "quality checks"},
                "expected": "quality",
            },
        ],
    }
    holdout: dict[str, object] = {
        "schema_version": "evolutions.eval-suite.v1",
        "cases": [
            {
                "id": "holdout-case",
                "inputs": {"first": "Atlas Mars", "second": "Atlas mars"},
                "expected": "Atlas",
            },
            {
                "id": "holdout-overlap",
                "inputs": {"first": "stone shell", "second": "shell water"},
                "expected": "shell",
            },
        ],
    }
    return validation, holdout


async def _grade(suite: object, baseline: Trial, candidate: Trial) -> dict[str, object]:
    cases = read_cases(suite)
    old = [await _measure(case, False, baseline["digest"]) for case in cases]
    new = [
        await _measure(
            case,
            candidate["variant"] == "verified",
            candidate["digest"],
            normalize=candidate["variant"] == "casefolded",
        )
        for case in cases
    ]
    a = sum(row["passed"] is True for row in old)
    b = sum(row["passed"] is True for row in new)
    return {
        "dataset_digest": canonical_digest({"cases": cases}),
        "cases": len(cases),
        "baseline": a,
        "candidate": b,
        "improved": b > a,
        "runs": {"baseline": old, "candidate": new},
    }


async def select_revision(suite: object, max_candidates: int = 3) -> Selection:
    validation, holdout = _grading_suites()
    search_inputs = {canonical_digest(case["inputs"]) for case in read_cases(suite)}
    grading_inputs = {
        canonical_digest(case["inputs"])
        for split in (validation, holdout)
        for case in read_cases(split)
    }
    if search_inputs & grading_inputs:
        raise GraphContractError("EVAL_SPLIT_OVERLAP", "Use independent search data")
    search = await search_candidates(suite, max_candidates)
    baseline = search["trials"][0]
    candidate = next(trial for trial in search["trials"] if trial["variant"] == search["winner"])
    evidence: Selection = {
        "search": search,
        "baseline_digest": baseline["digest"],
        "candidate_digest": candidate["digest"],
        "verdict": "unchanged",
    }
    if candidate["digest"] != baseline["digest"]:
        validation_report = await _grade(validation, baseline, candidate)
        evidence["validation"] = validation_report
        evidence["verdict"] = "rejected_validation"
        if validation_report["improved"] is True:
            heldout_report = await _grade(holdout, baseline, candidate)
            evidence["holdout"] = heldout_report
            evidence["verdict"] = (
                "eligible" if heldout_report["improved"] is True else "rejected_holdout"
            )
    evidence["selection_digest"] = canonical_digest(dict(evidence))
    return evidence


class RevisionPointer:
    def __init__(self, workspace: Path, baseline: str) -> None:
        self.path = workspace / "revisions.sqlite3"
        self.baseline = baseline

    def active(self) -> str:
        if not self.path.is_file():
            return self.baseline
        with closing(sqlite3.connect(self.path, timeout=2)) as db:
            row = db.execute("SELECT active FROM revisions WHERE id = 1").fetchone()
            return str(row[0]) if row else self.baseline

    def swap(self, expected: str, candidate: str | None) -> str:
        for digest in (expected, candidate):
            if digest is not None and re.fullmatch(r"sha256:[0-9a-f]{64}", digest) is None:
                raise GraphContractError("REVISION_INVALID", "Use pinned SHA-256 revisions")
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with closing(sqlite3.connect(self.path, timeout=2)) as db, db:
            db.execute("BEGIN IMMEDIATE")
            db.execute(
                "CREATE TABLE IF NOT EXISTS revisions "
                "(id INTEGER PRIMARY KEY, active TEXT, previous TEXT)"
            )
            row = db.execute("SELECT active, previous FROM revisions WHERE id = 1").fetchone()
            current, previous = row if row else (self.baseline, None)
            if expected != current:
                raise GraphContractError("REVISION_STALE", "The active revision changed")
            target = candidate if candidate is not None else previous
            if target is None or target == current:
                raise GraphContractError("REVISION_UNCHANGED", "No different revision to activate")
            db.execute("INSERT OR REPLACE INTO revisions VALUES (1, ?, ?)", (target, current))
        return str(target)
