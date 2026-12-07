// Model context only. Original receipts and their source bytes remain in Historia.
export function projectObservation(receipt,byteLimit=12288){
 if(byteLimit===-1)return receipt;
 const serialized=JSON.stringify(receipt),bytes=new TextEncoder().encode(serialized).length;
 if(bytes<=byteLimit)return receipt;
 const compact={...Object.fromEntries(['name','requestId','toolCallId','success','errorCode','partial'].filter(key=>receipt[key]!==undefined).map(key=>[key,receipt[key]])),
  ...(typeof receipt.error==='string'?{error:receipt.error.slice(0,512)}:{}),
  contextOmission:{reason:'observed-allocation-budget',originalBytes:bytes,byteLimit,durableReceiptUnchanged:true}};
 const children=receipt.receipts??receipt.result?.observations;
 if(Array.isArray(children))compact.receipts=children.slice(0,32).map(item=>Object.fromEntries(['requestId','toolCallId','name','success','errorCode'].filter(key=>item[key]!==undefined).map(key=>[key,item[key]])));
 const size=()=>new TextEncoder().encode(JSON.stringify(compact)).length;
 while(compact.receipts?.length&&size()>byteLimit){compact.receipts.pop();compact.contextOmission.omittedReceiptCount=(children.length-compact.receipts.length);}
 if(size()>byteLimit)delete compact.error;
 if(size()>byteLimit)delete compact.toolCallId;
 return compact;
}
export function projectObservationMessages(messages,byteLimit=12288){
 return messages.map(message=>{
  if(message.role!=='tool'||typeof message.content!=='string')return message;
  try{return {...message,content:JSON.stringify(projectObservation(JSON.parse(message.content),byteLimit))};}catch{return message;}
 });
}
