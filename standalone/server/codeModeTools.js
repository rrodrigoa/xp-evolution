import { parseCodeMode } from './codeModeInterpreter.js';
import { CODE_SEARCH, CODE_EXECUTE } from '../shared/codeModeProtocol.js';

export const CODE_MODE_CAPABILITIES = [
  { name:CODE_SEARCH, version:1, risk:'read', description:'Discover ONLY the built-in tools currently permitted to this graph node. Returns exact names, types and brief schemas; never grants permissions.',
    schema:{type:'object',required:['query'],additionalProperties:false,properties:{query:{type:'string',minLength:1,maxLength:180}}} },
  { name:CODE_EXECUTE, version:1, risk:'read', description:'Run a bounded TypeScript program that composes permitted built-in tools with tools.call(name,args), tools.search(query), tools.describe(name); return one result. No direct OS/network access. Every mutation must exactly match an authorizedCalls entry that is approved before the program runs.',
    schema:{type:'object',required:['code'],additionalProperties:false,properties:{
      code:{type:'string',minLength:1,maxLength:16384},
      authorizedCalls:{type:'array',maxItems:16,items:{type:'object',additionalProperties:false,required:['name','arguments'],properties:{
        name:{type:'string',minLength:1,maxLength:128},arguments:{type:'object'}
      }}}
    }},
    preview(args){return {summary:'Execute one typed, bounded Code Mode program. Every privileged action is restricted to the exact manifest below; non-listed mutations are denied.',
      source:String(args?.code??'').slice(0,16384), authorizedCalls:args?.authorizedCalls??[],
      warning:'Approving this program permits only the listed exact mutating tool calls, not arbitrary scripts or filesystem/Windows access.'};},
    preflight(args){parseCodeMode(args.code);},
  },
];
