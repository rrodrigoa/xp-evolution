/** Resolve only actual node namespaces from a pinned v5 graph. Never accept a
 * workflow name from a caller or interpret a native cursor as the root graph. */
export function recoveryCursorWorkflow(definition,namespace=''){
 let workflowId='assistant',workflow=definition;
 for(const segment of namespace.split('|').filter(Boolean)){
  const name=segment.split(':')[0];if(!name.startsWith('operation__'))throw Object.assign(new Error('Unsupported nested native namespace'),{code:'NESTED_CURSOR_UNSUPPORTED'});
  const node=workflow.nodes.find(value=>value.id===name.slice('operation__'.length));
  if(node?.handler!=='workflow'||!definition[node.settings.workflowRef])throw Object.assign(new Error('Nested cursor does not match the pinned workflow'),{code:'NESTED_CURSOR_UNSUPPORTED'});
  workflowId=node.settings.workflowRef;workflow=definition[workflowId];
 }
 return {workflowId,workflow};
}
