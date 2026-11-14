export const maxArtifactBytes = 1024 * 1024;

const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const label = (value, size = 96) => typeof value === 'string' && value.length > 0 && value.length <= size;

export function parseArtifact(text) {
  if (new TextEncoder().encode(text).length > maxArtifactBytes) throw new Error('Artifact exceeds 1 MiB.');
  const data = JSON.parse(text);
  if (!object(data)) throw new Error('Expected a workflow or run object.');
  const selectedPlanner = data.selected_strategy === 'verified'
    ? data.ablation?.with_verifier?.workflow : data.ablation?.without_verifier?.workflow;
  const workflow = selectedPlanner ?? data.task_plan?.workflow ?? data.plan?.mutation?.candidate ?? data.workflow ?? data;
  const events = data.run?.events ?? data.events ?? [];
  if (!object(workflow) || !label(workflow.id) || !['langvision/v1', 'evolver.graph.v1'].includes(workflow.schema_version)
      || !Array.isArray(workflow.nodes) || workflow.nodes.length < 1 || workflow.nodes.length > 256
      || !Array.isArray(events) || events.length > 1000) {
    throw new Error('Unsupported workflow or trace format.');
  }
  const nodes = workflow.nodes.map((node) => {
    if (!object(node) || !label(node.id) || !label(node.type ?? node.kind)) throw new Error('Invalid workflow node.');
    const exits = node.exits ?? {};
    if (!object(exits)) throw new Error('Invalid workflow exits.');
    const routes = Object.entries(exits);
    if (routes.length > 32) throw new Error('Workflow node has too many exits.');
    return { id: node.id, kind: node.type ?? node.kind, exits: routes };
  });
  const byId = new Map(nodes.map((node) => [node.id, node]));
  if (byId.size !== nodes.length) throw new Error('Duplicate node ID.');
  if (workflow.edges !== undefined) {
    if (!Array.isArray(workflow.edges) || workflow.edges.length > 500) throw new Error('Invalid workflow edges.');
    for (const edge of workflow.edges) {
      if (!object(edge) || !byId.has(edge.from) || !label(edge.out) || !byId.has(edge.to)) {
        throw new Error('Invalid workflow edge.');
      }
      byId.get(edge.from).exits.push([edge.out, edge.to]);
    }
  }
  for (const { exits } of nodes) {
    if (exits.some(([route, target]) => !label(route) || !byId.has(target))) {
      throw new Error('Workflow exit points to an unknown node.');
    }
  }
  return {
    title: label(workflow.name, 200) ? workflow.name : workflow.id,
    schema: workflow.schema_version,
    nodes,
    runId: label(data.run?.run_id ?? data.run_id) ? data.run?.run_id ?? data.run_id : null,
    events: events.map((event) => {
      if (!object(event) || !label(event.kind) || (event.node !== '' && !label(event.node))) {
        throw new Error('Invalid trace event.');
      }
      return { kind: event.kind, node: event.node };
    }),
  };
}
