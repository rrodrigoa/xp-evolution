"""XP Evolver safe contract scaffold (not a functioning autonomous agent)."""

from .graph import GraphContractError, apply_proposal, canonical_digest, validate_graph

__all__ = ["GraphContractError", "apply_proposal", "canonical_digest", "validate_graph"]
__version__ = "0.1.0"
