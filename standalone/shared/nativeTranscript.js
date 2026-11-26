// Model-only projection. Durable requests, source, approvals and evidence stay intact.
export function projectNativeTranscript(messages=[]){
 const projected=[];
 for(let i=0;i<messages.length;i++){
  const message=messages[i],call=message.role==='assistant'&&message.tool_calls?.length===1?message.tool_calls[0]:null,next=messages[i+1];
  if(call?.function?.name!=='code.execute'||next?.role!=='tool'||next.tool_call_id!==call.id){projected.push(message);continue;}
  let body,args;try{body=JSON.parse(next.content);args=typeof call.function.arguments==='string'?JSON.parse(call.function.arguments):call.function.arguments;if(!args||typeof args!=='object')throw new Error('Missing arguments');}catch{projected.push(message);continue;}
  const receipts=body.receipts??[],planning=body.success===true&&receipts.length>0&&receipts.every(r=>r.success&&['agent.report_changes','agent.report_progress'].includes(r.name));
  const edits=args.authorizedCalls?.length>0&&args.authorizedCalls.every(a=>a.name==='workspace.edit');
  if(!planning&&!edits){projected.push(message);continue;}
  projected.push({role:'user',content:JSON.stringify({historicalOperation:true,requestId:body.requestId??call.id,success:body.success,
   receipts,...(edits?{fileActions:args.authorizedCalls.map(a=>({operation:a.arguments?.operation,path:a.arguments?.path}))}:{}),
   ...(body.error?{error:body.error}:{}),
   note:planning?'The current checklist and file plan are in the final runtime checkpoint. This older plan is historical.':'The operation has already returned. Do not replay it. Full source remains in the workspace and immutable audit; follow the current planned file in the final runtime checkpoint.'})});
  i++;
 }
 return projected;
}
