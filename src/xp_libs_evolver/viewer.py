"""Render a validated draft graph as a self-contained, read-only report."""

from html import escape
from typing import Any

from xp_libs_evolver.graph import canonical_digest


def graph_report(graph: dict[str, Any], comparison: str | None = None) -> str:
    graph_id = escape(graph["id"])
    entry = escape(graph["entry"])
    digest = canonical_digest(graph)
    nodes = []
    for node in graph["nodes"]:
        cells = (
            node["id"],
            node["kind"],
            ", ".join(node["inputs"]) or "—",
            ", ".join(node["outputs"]) or "—",
            node.get("model_profile", "—"),
            node.get("skill_ref", "—"),
        )
        nodes.append("<tr>" + "".join(f"<td>{escape(cell)}</td>" for cell in cells) + "</tr>")
    edges = []
    for edge in graph["edges"]:
        source = escape(f"{edge['from']}.{edge['out']}")
        target = escape(f"{edge['to']}.{edge['in']}")
        edges.append(f"<li><code>{source}</code> → <code>{target}</code></li>")
    connections = f"<ul>{''.join(edges)}</ul>" if edges else "<p>No connections</p>"
    diff_section = ""
    if comparison is not None:
        diff_section = f"<h2>Changes from base</h2><pre>{escape(comparison)}</pre>"
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none';
 style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>{graph_id} · xp-evolutions</title>
<style>
  :root {{ color-scheme: light dark; }}
  body {{ font: 1rem/1.55 system-ui, sans-serif; max-width: 68rem; margin: auto; padding: 2rem; }}
  h1, h2 {{ line-height: 1.2; }}
  h2 {{ margin-top: 2rem; }}
  code {{ overflow-wrap: anywhere; }}
  table {{ border-collapse: collapse; width: 100%; }}
  td, th {{ text-align: left; padding: .65rem; border-bottom: 1px solid GrayText; }}
  td {{ overflow-wrap: anywhere; }}
  .scroll, pre {{ overflow: auto; }}
</style>
</head>
<body><main>
<h1>{graph_id}</h1>
<p>Entry node <code>{entry}</code><br>Revision <code>{digest}</code></p>
<h2>Nodes</h2>
<div class="scroll"><table>
<thead><tr><th>Node</th><th>Kind</th><th>Inputs</th><th>Outputs</th>
<th>Model profile</th><th>Skill</th></tr></thead>
<tbody>{"".join(nodes)}</tbody>
</table></div>
<h2>Connections</h2>
{connections}
{diff_section}
</main></body>
</html>
"""
