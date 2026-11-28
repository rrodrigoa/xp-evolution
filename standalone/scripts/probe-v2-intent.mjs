// Tool-free diagnostic against the disposable acceptance service.
import {createIntentClassifier} from '../server/harnessRuntimeIntegration.js';
import {TETRIS_PROMPT} from '../tests/tetris-scenario.mjs';
import {INKLING_MODEL,INKLING_ENDPOINT} from '../server/inferenceConfig.js';
import {localModelGateway} from '../server/modelGateway.js';
const infer=createIntentClassifier({serviceBaseUrl:'http://127.0.0.1:8890',connectionForProfile:()=>({provider:'llamacpp',baseUrlSource:'literal'}),fetchImpl:async(...args)=>{
 const response=await localModelGateway(...args);const value=await response.clone().json();
 console.log(JSON.stringify({status:response.status,content:value.message?.content,thinkingChars:value.message?.thinking?.length,usage:value.usage,finishReason:value.finishReason,error:value.error}));return response;
}});
try{console.log(await infer({request:TETRIS_PROMPT,contract:{intent:'answer|plan|execute|write|mixed|clarify',mutationRequested:'boolean',options:[{id:'string',title:'string',tradeoff:'string'}]}},{profile:{model:INKLING_MODEL,baseUrl:INKLING_ENDPOINT,numCtx:32768}}));}catch(error){console.error(error.message);process.exitCode=1;}
