const secret=/password|api[_-]?key|authorization|credential|secret|token/i;
/** Compact, explicitly redacted UI copy. Never use for approval, execution or fingerprinting. */
export function previewToolArguments(args){
  const walk=(value,depth=0)=>{
    if(depth>5)return '[nested data omitted]';
    if(typeof value==='string')return value.length>2000?value.slice(0,2000)+'… [truncated]':value;
    if(Array.isArray(value))return [...value.slice(0,20).map(v=>walk(v,depth+1)),...(value.length>20?['[additional items omitted]']:[])];
    if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).slice(0,40).map(([k,v])=>[k,secret.test(k)?'[redacted]':walk(v,depth+1)]));
    return value??null;
  };const preview=walk(args);const json=JSON.stringify(preview);return Buffer.byteLength(json)>12000?{preview:json.slice(0,8000),truncated:true}:preview;
}
