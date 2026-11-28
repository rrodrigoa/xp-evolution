import { parseCodeMode } from './codeModeInterpreter.js';
import { CODE_SEARCH, CODE_EXECUTE,codeModeSource } from '../shared/codeModeProtocol.js';

export const CODE_MODE_CAPABILITIES = [
  { name:CODE_SEARCH, version:1, risk:'read', description:'Discover ONLY the built-in tools currently permitted to this graph node. Returns exact names, types and brief schemas; never grants permissions.',
    schema:{type:'object',required:['query'],additionalProperties:false,properties:{query:{type:'string',minLength:1,maxLength:180}}} },
  { name:CODE_EXECUTE, version:2, risk:'read', description:'Code Mode only. For file writes, use template:"apply_actions" plus exact authorizedCalls; put Python/source text only in each manifest contents string. The host renders the fixed program for review. For custom composed reads use code with bounded TypeScript statements. Never provide both code and template. No direct OS/network access; all mutations still require exact approval and revisions.',
    schema:{type:'object',oneOf:[{required:['code'],properties:{code:{}}},{required:['template'],properties:{template:{}}}],additionalProperties:false,properties:{
      code:{type:'string',minLength:1,maxLength:16384},
      template:{const:'apply_actions'},
      authorizedCalls:{type:'array',maxItems:16,items:{type:'object',additionalProperties:false,required:['name','arguments'],properties:{
        name:{type:'string',minLength:1,maxLength:128},arguments:{type:'object'}
      }}}
    }},
    preview(args){return {summary:'Execute one typed, bounded Code Mode program. Every privileged action is restricted to the exact manifest below; non-listed mutations are denied.',
      source:codeModeSource(args),sourceKind:args?.template?'host-template':'provided-code',authorizedCalls:args?.authorizedCalls??[],
      warning:'Approving this program permits only the listed exact mutating tool calls, not arbitrary scripts or filesystem/Windows access.'};},
    preflight(args){parseCodeMode(codeModeSource(args));},
  },
];
