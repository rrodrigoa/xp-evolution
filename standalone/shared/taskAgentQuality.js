/** Small versioned guidance for planning and verification only.
 * Attach to an editable draft; it grants no tool permissions and cannot
 * modify any activated/pinned graph definition.
 */
export const TASK_HIERARCHY_SKILL = Object.freeze({
 id:'coding-task-decomposition-v2', title:'Evidence-driven task and subtask planning',version:2,
 description:'Turn coding goals into a bounded and navigable plan, revise it explicitly, and verify each completed child.',
 body:`Publish all known requested outcomes as top-level tasks before implementation. For a substantial coding outcome, define a small number of subtasks such as inspect source, implement change, and verify behavior; do not create subtasks for trivial questions. Use stable ID values for the entire turn and include each parent and all its subtasks in every complete agent.report_progress snapshot. Exactly one top-level task may be active, and it may have one active child. Never complete a parent while a child remains unfinished. Report successful recorded tool request IDs for EACH completed task and subtask. Mark test subtasks kind:"verification" and cite successful behavior-test receipts; ordinary file reads and writes do not verify a test. Failed command exits and unverified model statements are not evidence. When new information changes the work, use planChangeReason to explain new, removed, reordered, renamed or reopened tasks. Omit obsolete pending tasks, but never remove a completed outcome or its evidence. Before finish_step, report final status for all requested outcomes. Progress is public execution metadata, not private reasoning.`,
});
export function enhanceCodingTaskDefinition(definition) {
 if(!definition?.nodes || !Array.isArray(definition.nodes)) throw new TypeError('An editable coding agent graph is required.');
 definition.resources??={};definition.resources.skills??=[];
 let changed=false;
 if(!definition.resources.skills.some(s=>s.id===TASK_HIERARCHY_SKILL.id)){
   definition.resources.skills.push(structuredClone(TASK_HIERARCHY_SKILL));changed=true;
 }
 for(const node of definition.nodes){
   if(node.handler!=='llm' || !['plan','approach','plan_changes','reason','verify'].includes(node.id))continue;
   const settings=node.settings??(node.settings={});
   if(!settings.toolNames?.includes('agent.report_progress'))continue;
   settings.instructionSkillIds??=[];
   if(!settings.instructionSkillIds.includes(TASK_HIERARCHY_SKILL.id)){
     settings.instructionSkillIds.push(TASK_HIERARCHY_SKILL.id);changed=true;
   }
   if(settings.skillIds!==undefined&&!settings.skillIds.includes(TASK_HIERARCHY_SKILL.id)){
     settings.skillIds.push(TASK_HIERARCHY_SKILL.id);changed=true;
   }
 }
 return changed;
}
