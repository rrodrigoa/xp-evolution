import { starterPrimitiveAgent } from './primitiveAgentStarter.js';
import { createPrimitiveNode } from './primitiveAgentModel.js';
import { CODE_CHANGES_TOOL, PROGRESS_TOOL } from './agentExperience.js';

export const workspaceToolNames = ['workspace.list', 'workspace.read', 'workspace.search', 'workspace.edit', 'workspace.run'];
const codingSkills = [
  { id: 'safe-project-edits', title: 'Safe project edits', description: 'Inspect existing source, make focused changes, and preserve user work.', version: 1,
    body: 'Work only within the granted folder. Read the files that own the requested behavior before editing. Preserve unrelated changes and existing interfaces. Make small reversible edits and preview their exact contents for approval.' },
  { id: 'behavior-verification', title: 'Behavior verification', description: 'Prove changed behavior with a non-interactive test and real command results.', version: 1,
    body: 'Verify the requested behavior rather than only syntax. Separate logic from interactive input so behavior can run in the sandbox. Include regression and boundary cases. Report actual command results and limitations; do not claim tests passed from a successful file write.' },
];

export function addCodeChangePlanner(definition) {
  const source = definition.nodes.find(node => node.id === 'reason' && node.handler === 'llm');
  const tools = definition.nodes.find(node => node.id === 'tools' && node.handler === 'tool');
  const entry = definition.edges.find(edge => edge.id === 'implement' && edge.target === 'reason');
  if (!source || !tools || !entry || definition.nodes.some(node => node.id === 'plan_changes' || node.id === 'plan_changes_tools')) return false;
  const planner = structuredClone(source);
  const inspector = definition.nodes.find(node => node.id === entry.source);
  if (!inspector) return false;
  inspector.settings.outputs = { ...inspector.settings.outputs, codingInspection: { path: 'result' } };
  Object.assign(planner, { id: 'plan_changes', label: 'Plan individual code changes', position: { x: 1050, y: -690 } });
  planner.settings.toolNames = ['workspace.read', 'workspace.search', CODE_CHANGES_TOOL];
  planner.settings.input = { path: 'variables.codingInspection' };
  delete planner.settings.requirePlan;
  delete planner.settings.progressInstructions;
  planner.settings.systemPrompt = 'Read the relevant source files, then identify concrete code changes in order. Publish a snapshot with agent.report_changes: unique stable IDs, one active first change, remaining changes pending. This is separate from the requested task checklist. Once the report succeeds, select begin_changes with the exact original input as result, preserving targetPlatform and files. Do not edit during planning.';
  source.settings.toolNames.push(CODE_CHANGES_TOOL);
  source.settings.systemPrompt += '\n\nImplement only currentCodeChange, using one edit per change. Split multi-file work into distinct changes. After a successful edit, call agent.report_changes to mark that change completed with the edit request ID and make the next change active. Keep other changes pending. Revise the list when inspection warrants it, but preserve completed changes. Do not start verification before the change list is resolved.';
  tools.settings.toolNames.push(CODE_CHANGES_TOOL);
  const dispatch = createPrimitiveNode('tool', 'plan_changes_tools');
  Object.assign(dispatch, { operationVersion: 2, label: 'Read source and publish changes', position: { x: 1390, y: -690 } });
  Object.assign(dispatch.settings, { mode: 'dispatch', toolNames: planner.settings.toolNames });
  entry.target = planner.id;
  definition.nodes.push(planner, dispatch);
  definition.edges.push(
    { id: 'plan_changes_call', source: planner.id, target: dispatch.id, name: 'Read or publish snapshot', kind: 'tools' },
    { id: 'plan_changes_results', source: dispatch.id, target: planner.id, name: 'Use observations', kind: 'result' },
    { id: 'plan_changes_retry', source: planner.id, target: planner.id, name: 'Correct the plan', kind: 'error' },
    { id: 'begin_changes', source: planner.id, target: source.id, name: 'Start the first code change', evidencePolicy: 'required', resultSchema: entry.resultSchema,
      evidenceChecks: [{ toolName: CODE_CHANGES_TOOL, referenceTool: 'workspace.list', checks: [
        { path: 'observation.result.changes', operator: 'nonempty' },
        { path: 'generated.targetPlatform', operator: 'equals', expectedPath: 'reference.result.targetPlatform' },
        { path: 'generated.files', operator: 'equals', expectedPath: 'reference.result.files' },
      ] }] },
  );
  planner.settings.systemPrompt += ' Cite the successful agent.report_changes request ID in evidenceReferences.';
  return true;
}

export function codingAgent({ research = ['web.fetch', 'web.search'] } = {}) {
  const definition = starterPrimitiveAgent('Coding Agent', { skills: codingSkills,
    tools: [...workspaceToolNames, ...research, 'skills.list', 'skills.search', 'skills.read', PROGRESS_TOOL].map(name => ({ name })) });
  delete definition.executionWorkflow;
  definition.nodes = definition.nodes.filter(node => node.id !== 'delegate');
  definition.edges = definition.edges.filter(edge => edge.source !== 'delegate' && edge.target !== 'delegate');
  const reason = definition.nodes.find(node => node.id === 'reason');
  reason.label = 'Implement source';
  reason.settings.maxModelCalls = 36;
  definition.nodes.find(node => node.id === 'approval').settings.questionMode = 'template';
  const inspect = { ...structuredClone(reason), id: 'inspect', label: 'Inspect workspace and target platform', position: { x: 660, y: -450 } };
  inspect.settings.toolNames = ['workspace.list'];
  delete inspect.settings.requirePlan;
  delete inspect.settings.progressInstructions;
  inspect.settings.systemPrompt = 'Call workspace.list with empty arguments {} to identify the granted project and target platform. On success call finish_step with exit implement and result containing the exact targetPlatform and files from the tool; cite its requestId. If a directory argument fails, retry with {}. If no grant exists, choose workspace_unavailable with answerMarkdown directing the user to the Coding Workspace tab in this xp-evolution portal. No external editor or plugin is required.';
  const inspectTool = createPrimitiveNode('tool', 'inspect_tools');
  Object.assign(inspectTool, { operationVersion: 2, label: 'Read workspace grant', position: { x: 990, y: -450 } });
  Object.assign(inspectTool.settings, { mode: 'dispatch', toolNames: ['workspace.list'] });
  const answer = definition.edges.find(edge => edge.id === 'answer');
  answer.evidenceChecks = [{ whenObserved: 'workspace.edit', toolName: 'workspace.run', afterTool: 'workspace.edit',
    checks: [{ path: 'observation.result.verified', operator: 'equals', value: true }] }];
  const verify = { ...structuredClone(reason), id: 'verify', label: 'Write and run behavior tests', position: { x: 1320, y: -200 } };
  verify.settings.input = { fields: { originalRequest: { path: 'entry.request' }, implementation: { path: 'payload' } } };
  verify.settings.systemPrompt = 'Independently verify the produced artifact for the original request. List the files and read the implemented source. Create or update behavioral tests for the requested change and run them with workspace.run using shell bash from the snapshot root (do not cd to another path). Syntax checks and launching an interactive app are not behavior tests. If a test fails, diagnose it, propose a repair, and run the suite again. Before finishing, call agent.report_progress with the full checklist and actual evidence. Remove unrequested outcomes with planChangeReason; never mark them complete without evidence. Inspect the progress tool result before selecting the answer exit.';
  reason.settings.systemPrompt = 'Implement the original request in the granted workspace. Use the inspection handoff and targetPlatform; do not assume the Linux runner is the target. Keep interactive input separate from portable logic and use only startup imports supported by the target. Write the actual source and concise run instructions, then use ready_to_verify with the written paths and the successful workspace.edit request ID. Do not run commands or mark verification complete here. Preserve the original checklist; use permitted research tools when useful.';
  reason.settings.toolNames = reason.settings.toolNames.filter(name => name !== 'workspace.run');
  definition.nodes.push(verify);
  const sharedRoutes = definition.edges.filter(edge => edge.source === 'reason' && ['tools', 'error'].includes(edge.kind));
  definition.edges.push(...sharedRoutes.map(edge => ({ ...edge, id: 'verify_' + edge.id, source: 'verify', target: edge.target === 'reason' ? 'verify' : edge.target })));
  // Dispatch returns to one saved destination, so verification owns its own tool and approval loop.
  const verifyTools = structuredClone(definition.nodes.find(node => node.id === 'tools'));
  const verifyApproval = structuredClone(definition.nodes.find(node => node.id === 'approval'));
  Object.assign(verifyTools, { id: 'verify_tools', label: 'Execute verification tools', position: { x: 1650, y: -200 } });
  Object.assign(verifyApproval, { id: 'verify_approval', position: { x: 1650, y: 30 } });
  definition.nodes.push(verifyTools, verifyApproval);
  definition.edges.find(edge => edge.id === 'verify_use_tools').target = 'verify_tools';
  for (const edge of definition.edges.filter(edge => ['tools', 'approval'].includes(edge.source))) {
    const ids = { tools: 'verify_tools', approval: 'verify_approval', reason: 'verify' };
    definition.edges.push({ ...edge, id: 'verify_' + edge.id, source: ids[edge.source], target: ids[edge.target] });
  }
  answer.source = 'verify';
  definition.edges.push(
    { id: 'ready_to_verify', source: 'reason', target: 'verify', name: 'Verify the delivered artifact', evidencePolicy: 'required',
      resultSchema: { type: 'object', required: ['paths'], additionalProperties: false,
        properties: { paths: { type: 'array', minItems: 1, items: { type: 'string' }, description: 'Workspace-relative files created or updated during implementation.' } } },
      evidenceChecks: [{ toolName: 'workspace.edit', checks: [{ path: 'generated.paths', operator: 'includes', expectedPath: 'observation.result.path' }] }] },
    { ...definition.edges.find(edge => edge.id === 'unavailable'), id: 'verify_unavailable', source: 'verify' }
  );
  const plan = { ...structuredClone(reason), id: 'plan', label: 'Plan requested work', position: { x: 330, y: -230 } };
  plan.settings.systemPrompt = 'Break the original request into a concise checklist of concrete requested outcomes. Do not add generic style, lint, or documentation tasks unless the user requested them. Include behavioral verification for a coding change. Mark the first task active. Do not choose libraries or a target platform yet. Call agent.report_progress with all tasks before doing work. Once the checklist is recorded, call finish_step with {"exit":"begin_work","result":{},"evidenceReferences":[],"summary":"Checklist published"}. Do not edit, run commands, or research in this planning step.';
  plan.settings.toolNames = [PROGRESS_TOOL];
  plan.settings.maxNoProgressCalls = 5;
  const planTool = createPrimitiveNode('tool', 'plan_tools');
  Object.assign(planTool, { operationVersion: 2, label: 'Publish checklist', position: { x: 660, y: -230 } });
  Object.assign(planTool.settings, { mode: 'dispatch', toolNames: [PROGRESS_TOOL] });
  definition.nodes.push(plan, planTool, inspect, inspectTool);
  definition.edges.find(edge => edge.id === 'begin').target = 'plan';
  definition.edges.push(
    { id: 'plan_progress', source: 'plan', target: 'plan_tools', name: 'Publish plan', kind: 'tools' },
    { id: 'plan_observe', source: 'plan_tools', target: 'plan', name: 'Checklist recorded', kind: 'result' },
    { id: 'plan_error', source: 'plan_tools', target: 'plan', name: 'Fix checklist', kind: 'error' },
    { id: 'plan_retry', source: 'plan', target: 'plan', name: 'Correct planning response', kind: 'error' },
    { id: 'begin_work', source: 'plan', target: 'inspect', name: 'Inspect the workspace', description: 'Continue with the original request and recorded checklist. Return an empty JSON object as result.', resultSchema: { type: 'object', additionalProperties: false, properties: {} } },
    { id: 'inspect_request', source: 'inspect', target: 'inspect_tools', name: 'Read workspace', kind: 'tools' },
    { id: 'inspect_result', source: 'inspect_tools', target: 'inspect', name: 'Use workspace observation', kind: 'result' },
    { id: 'inspect_retry', source: 'inspect', target: 'inspect', name: 'Correct inspection result', kind: 'error' },
    { id: 'implement', source: 'inspect', target: 'reason', name: 'Implement in granted workspace', evidencePolicy: 'required',
      resultSchema: { type: 'object', required: ['targetPlatform', 'files'], properties: { targetPlatform: { type: 'string' }, files: { type: 'array', items: { type: 'string' } } } },
      evidenceChecks: [{ toolName: 'workspace.list', checks: [{ path: 'observation.result.targetPlatform', operator: 'equals', expectedPath: 'generated.targetPlatform' }] }] },
    { id: 'workspace_unavailable', source: 'inspect', target: 'blocked', name: 'Explain unavailable workspace',
      resultSchema: { type: 'object', required: ['answerMarkdown'], properties: { answerMarkdown: { type: 'string' } } } }
  );
  addCodeChangePlanner(definition);
  return definition;
}
