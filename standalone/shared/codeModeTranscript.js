/** Display-only representation of known actual operations. Never execute or approve this synthetic text. */
export function formatExpandedToolTranscript(observations,lookup=()=>undefined){
  if(!Array.isArray(observations))return '';
  return observations.map((step,i)=>{
    const known=step.inputPreview??lookup(step.toolCallId);
    const name=JSON.stringify(String(step.name??'unknown'));
    const input=known===undefined||known===null?'/* input unavailable; inspect receipt */':JSON.stringify(known,null,2);
    return `// ${i+1}. ${step.success===true?'completed':'failed or incomplete'}${step.toolCallId?' · receipt '+step.toolCallId:''}\nawait tools.call(${name}, ${input});`;
  }).join('\n\n');
}
