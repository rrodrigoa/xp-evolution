/** Turn prepared action metadata into an understandable, bounded approval rationale.
 *  The authoritative approval fingerprint remains in the runtime and is never
 *  derived from this presentation text.
 */
const clean = text => String(text ?? '').replace(/[\r\n\t]+/g, ' ').replace(/(authorization\s*:\s*bearer\s+|api[_-]?key\s*[=:]\s*)\S+/gi,'$1[redacted]').slice(0,260);
const human = name => String(name ?? 'operation').replace(/[._-]/g,' ');
export function approvalBrief(prepared = [], proposed = null) {
  if (!prepared.length) return { reason: 'The agent requested a change but provided no prepared actions.', expectedOutcome: 'No action may execute before a valid, prepared approval.' };
  const names = [...new Set(prepared.map(item => String(item.name ?? 'unknown')))].slice(0, 3);
  const mutation = prepared.some(item => ['write','destructive','run-control'].includes(item.risk));
  const requested = proposed && prepared.length === 1 && proposed.name === prepared[0].name && JSON.stringify(proposed.arguments) === JSON.stringify(prepared[0].arguments) ? proposed : null;
  const reason = requested?.reason ? clean(requested.reason) : `The agent needs permission to ${names.map(human).join(' and ')} before continuing this task.`;
  const outcome = requested?.expectedOutcome ? clean(requested.expectedOutcome) : `If approved, LangVision will execute ${prepared.length} exact prepared action${prepared.length === 1 ? '' : 's'}, record each result in Historia, and return the observed outcome to the agent.`;
  const risk = mutation ? 'These operations may change files, run commands or affect external application state. Review paths, commands and arguments before approving.' : 'Review the exact requested operation and its destination before approving.';
  return { reason, expectedOutcome: outcome, riskExplanation: risk, requestedActions: names, count: prepared.length,
    scope: 'Single-use approval for exact prepared arguments and revision; no future commands are approved.' };
}
