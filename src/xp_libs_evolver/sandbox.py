"""Fail-closed generated-code boundary until an isolated executor is verified."""

import platform

from xp_libs_evolver.graph import GraphContractError


def sandbox_report() -> dict[str, object]:
    return {
        "platform": platform.system(),
        "available": False,
        "code": "SANDBOX_UNAVAILABLE",
        "reason": "No independently verified executor is enabled",
    }


def require_verified_executor() -> None:
    raise GraphContractError("SANDBOX_UNAVAILABLE", "No independently verified executor is enabled")
