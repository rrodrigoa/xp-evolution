/** Decode only a complete JSON string envelope; do not unescape code or Windows paths heuristically. */
export function normalizeAssistantMarkdown(value,{encoding='plain'}={}){
  if(typeof value!=='string')return '';
  if(encoding==='json-string'){
    try{const decoded=JSON.parse(value);if(typeof decoded==='string')return decoded.replace(/\r\n/g,'\n');}catch{}
  }
  return value.replace(/\r\n/g,'\n');
}
/** A bounded cursor window; newer messages never push a detached reader away. */
export function mergeHistoryWindow(current,page,{direction='older',limit=240}={}){
  if(!Array.isArray(current)||!Array.isArray(page)||!Number.isSafeInteger(limit)||limit<1||!['older','newer'].includes(direction))throw new Error('Invalid page');
  const byId=new Map();for(const item of [...current,...page]){if(typeof item?.id!=='string'||!Number.isSafeInteger(item.sequence))throw new Error('Invalid message identity');byId.set(item.id,item);}
  const ordered=[...byId.values()].sort((a,b)=>a.sequence-b.sequence);const kept=direction==='older'?ordered.slice(0,limit):ordered.slice(-limit);
  return {messages:kept,evictedOlder:ordered[0]?.id!==kept[0]?.id,evictedNewer:ordered.at(-1)?.id!==kept.at(-1)?.id,before:kept[0]?.sequence??null,after:kept.at(-1)?.sequence??null};
}
