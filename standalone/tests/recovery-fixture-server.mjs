// Child-process fixture only: trusted constructor injection, never a production
// HTTP transport override. Model responses and usage below are synthetic.
import fs from 'node:fs';import path from 'node:path';
import {startStandaloneService} from '../server/index.js';
import {conservativeLlamaBudget} from '../server/observedLlamaBudget.js';
import {codingAgent} from '../shared/codingAgent.js';import {compactCodingDefinition} from '../shared/compactCodingAgent.js';
import {saveAiProfile,saveAssistantWorkflow,selectAssistantWorkflow,selectWorkspaceAiProfile,createConversation,closeAssistantStore} from '../server/assistantStore.js';
import {recoveryDigest} from '../server/recoveryJournal.js';
import {INKLING_ENDPOINT,INKLING_MODEL} from '../server/inferenceConfig.js';
const metadataFile=path.join(process.env.LANGVISION_DATA_DIR,'fixture-metadata.json');
const corrected=process.env.RECOVERY_FIXTURE_PHASE==='corrected',prior=corrected?JSON.parse(fs.readFileSync(metadataFile,'utf8')):null;
const prefix=Number(process.env.RECOVERY_FIXTURE_PREFIX??2);if(!Number.isInteger(prefix)||prefix<2||prefix>110)throw new Error('Invalid declared fixture prefix');
const decisions=[];let calls=0,folderId=prior?.folderId;
const service=await startStandaloneService({recoveryRuntimeRevision:corrected?'declared-fixture-runtime-v2':'declared-fixture-runtime-v1',compatibilityDecisions:decisions,budgetResolver:async profile=>conservativeLlamaBudget(profile),artifactResolver:async()=>null,
 modelGateway:async(resource,options)=>{
  const body=JSON.parse(options.body??'{}');if(!new URL(resource).pathname.endsWith('/chat'))return Response.json({models:[{name:INKLING_MODEL}]});
  if(!body.tools?.length)return Response.json({message:{content:JSON.stringify({intent:'execute',mutationRequested:true,options:[]})}});
  calls++;if(!corrected&&calls===prefix+1)return Response.json({code:'model_transport',error:'Declared recovery fixture response failure after '+prefix+' boundaries'},{status:502});
  const call=!corrected&&calls<=prefix?{name:'code.execute',arguments:{template:'apply_actions',authorizedCalls:[{name:'workspace.edit',arguments:{folderId,operation:'write',path:calls===1?'A.txt':calls===2?'B.txt':'fixture-'+calls+'.txt',contents:'approved prefix '+calls}}]}}:{name:'finish_step',arguments:{exit:'ready_to_verify',result:{answerMarkdown:'Declared fixture recovered. This is not a Tetris acceptance result.'},evidenceReferences:[]}};
  return Response.json({message:{content:'',tool_calls:[{id:'fixture-'+process.pid+'-'+calls,type:'function',function:call}]},usage:{prompt_tokens:20,completion_tokens:5}});
 }});
process.on('message',async message=>{try{
 if(message.command==='seed'){
  const project=service.projects.create({name:'Recovery restart fixture'}),registered=service.projects.addFolder(project.id,{path:message.root}),folder=registered.folders[0];folderId=folder.id;
  service.coding.grant(folder.path,true,false,project.id,folder.id);service.projects.authorizeFolder(project.id,folder.id,{write:true,terminal:false});
  const profile=saveAiProfile({displayName:'Declared fixed Inkling transport fixture',provider:'llamacpp',baseUrl:INKLING_ENDPOINT,model:INKLING_MODEL});selectWorkspaceAiProfile(project.id,profile.id);
  const graph=compactCodingDefinition(codingAgent());graph.name='Declared recovery fixture, not production Tetris';graph.profileId=profile.id;graph.nodes.find(node=>node.id==='reason').settings.requirePlan=false;const finish=graph.edges.find(edge=>edge.id==='ready_to_verify');finish.evidenceChecks=[];finish.evidencePolicy='optional';
  saveAssistantWorkflow('restart-fixture',graph,0);selectAssistantWorkflow(project.id,'restart-fixture');const conversation=createConversation({workspaceId:project.id,surface:'ai'});
  const metadata={projectId:project.id,folderId,conversationId:conversation.id,graphRevision:recoveryDigest(JSON.parse(JSON.stringify(graph))),...service.recovery.currentIdentity()};fs.writeFileSync(metadataFile,JSON.stringify(metadata));process.send({request:message.request,value:metadata});
 }else if(message.command==='stats')process.send({request:message.request,value:{pid:process.pid,syntheticModelCalls:calls,syntheticTokens:calls*25,actualModelCalls:0,actualTokens:0}});
 else if(message.command==='close'){await service.close();closeAssistantStore();process.send({request:message.request,value:{closed:true}});process.disconnect();process.exit(0);}
 else throw new Error('Unknown fixture command');
 }catch(error){process.send({request:message.request,error:error.stack});}});
process.send({ready:true,pid:process.pid,port:service.server.address().port});
