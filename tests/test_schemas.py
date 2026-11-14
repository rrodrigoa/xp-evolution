import json
from pathlib import Path

import jsonschema
import pytest

ROOT = Path(__file__).parents[1]


@pytest.mark.parametrize("name", ["graph", "proposal", "skill-manifest", "capability-request"])
def test_schema_meta_valid(name):
    schema = json.loads((ROOT / "contracts/schemas" / f"{name}.schema.json").read_text())
    jsonschema.Draft202012Validator.check_schema(schema)


def test_graph_example_and_reject_authority_injection():
    schema = json.loads((ROOT / "contracts/schemas/graph.schema.json").read_text())
    fixture = json.loads((ROOT / "contracts/examples/graph-v1.json").read_text())
    jsonschema.validate(fixture, schema)
    fixture["grants"] = ["unrestricted-shell"]
    with pytest.raises(jsonschema.ValidationError):
        jsonschema.validate(fixture, schema)


def test_proposal_example_and_reject_grant_operator():
    schema = json.loads((ROOT / "contracts/schemas/proposal.schema.json").read_text())
    fixture = json.loads((ROOT / "contracts/examples/proposal-v1.json").read_text())
    jsonschema.validate(fixture, schema)
    fixture["operations"][0]["op"] = "grant_permission"
    with pytest.raises(jsonschema.ValidationError):
        jsonschema.validate(fixture, schema)
