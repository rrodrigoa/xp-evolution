import {capabilityByName,validateCapabilityArguments} from './assistantCapabilities.js';
import {PRIMITIVE_REGISTERED_TOOLS} from './primitiveAgentAdapters.js';
import {protectedCheckSummary,executionStopEvidence} from '../shared/recoveryDiagnostics.js';
import {parseCodeMode} from './codeModeInterpreter.js';
import {codeModeSource} from '../shared/codeModeProtocol.js';
import {nativeFinishTool,availableNativeExits} from '../shared/primitiveNativeProtocol.js';
import {invalidateRecoveryReadProjections} from '../shared/recoveryReadProjections.js';
import {validateAgentSchema} from '../shared/agentJsonSchema.js';
import {nativeProtocolFeedback} from '../shared/nativeProtocolFeedback.js';
import {adoptedPromptIdentity} from './acceptancePromptIdentity.js';
import {projectObservation} from '../shared/nativeObservationProjection.js';
// Fixed pure adapters: captured text is data, never a program or shell command.
export const recoveryReproducerAdapters=new Map([
 ['capability.validate',record=>{const spec=capabilityByName(record.input?.name)??PRIMITIVE_REGISTERED_TOOLS.find(value=>value.name===record.input?.name);if(!spec)return {valid:false,code:'UNKNOWN_TOOL'};const errors=validateCapabilityArguments(spec,record.input.arguments);return {valid:errors.length===0,errors};}],
 ['protected.check-summary',record=>protectedCheckSummary(record.input)]
 ,['stop.evidence',record=>executionStopEvidence(record.input)]
 ,['code-mode.parse',record=>{try{parseCodeMode(codeModeSource(record.input));return {valid:true,code:null};}catch(error){return {valid:false,code:error.code??'CODE_PARSE'};}}]
 ,['native.finish.validate',(record,context)=>{const node=context.definition.nodes.find(value=>value.id===record.input.nodeId),spec=node?nativeFinishTool(context.definition,node):null;if(!spec)return {valid:false,code:'UNKNOWN_NODE'};const errors=validateAgentSchema(spec.function.parameters,record.input.arguments);return {valid:errors.length===0,errors};}]
 ,['native.response-feedback',(record,context)=>{const node=context.definition.nodes.find(value=>value.id===record.input.nodeId);if(!node)throw new Error('Pinned node unavailable');return {message:nativeProtocolFeedback({workflow:context.definition,node,native:{planReported:record.input.planReported===true},finishReason:record.input.finishReason})};}]
 ,['acceptance.adopted-prompt-identity',record=>adoptedPromptIdentity(record.input.user,record.input.origin)]
 ,['native.source-projection',record=>{const receipt=record.input.receipt,projected=projectObservation(receipt,record.input.byteLimit);return {omitted:Boolean(projected.contextOmission),originalBytes:Buffer.byteLength(JSON.stringify(receipt)),projectedBytes:Buffer.byteLength(JSON.stringify(projected))};}]
 ,['recovery.read-projections',(record,context)=>{const values=structuredClone(record.input.values),removed=invalidateRecoveryReadProjections(values,context.definition,new Set(record.input.invalidated));return {removed,inspectionPresent:Boolean(values.variables?.codingInspection),inspectExit:availableNativeExits(context.definition,context.definition.nodes.find(node=>node.id==='approach'),{input:values.native.sessions.approach.input}).some(edge=>edge.id==='inspect_workspace')};}]
]);
