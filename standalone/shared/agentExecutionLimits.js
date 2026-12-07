/** -1 disables operator execution caps. This never affects capabilities,
 * approvals, sandbox limits or the model's measured context capacity. */
export const validExecutionLimit=(value,maximum)=>Number.isInteger(value)&&(value===-1||value>=1&&value<=maximum);
export function effectiveExecutionLimit(saved,identity,config){return config?.configurable?.executionLimits===-1||identity?.executionLimits===-1?-1:saved;}
export function executionRecursionLimit(graph,identity,config){const limit=effectiveExecutionLimit(graph.maxSteps,identity,config);return limit===-1?Number.MAX_SAFE_INTEGER:limit+5;}
export function configuredExecutionLimits(env){const value=env.LANGVISION_AGENT_EXECUTION_LIMITS??'-1';if(value==='-1')return -1;if(value==='saved')return null;throw new Error('LANGVISION_AGENT_EXECUTION_LIMITS must be -1 or saved.');}
