import {createHash} from 'node:crypto';
import {parseCodeMode} from './codeModeInterpreter.js';
/** A display projection: inserts whitespace only at parsed statement/block
 * boundaries. Never serializes literals or strips types/comments. Original
 * source is the sole input to approval, hashing, copying and execution. */
export function formatCodeModeSource(source){
 const {body,sourceOffset}=parseCodeMode(source),breaks=new Map();
 const mark=(position,depth)=>{const at=position-sourceOffset;if(at>=0&&at<=source.length)breaks.set(at,Math.min(breaks.get(at)??depth,depth));};
 let count=0;
 function visit(node,depth=0){
  if(!node||typeof node!=='object'||++count>20000)throw new Error('Bounded parser tree required');
  if(['Literal','TemplateLiteral'].includes(node.type))return;
  if(node.type==='BlockStatement'){
   mark(node.start+1,depth+1);for(const child of node.body)visit(child,depth+1);mark(node.end-1,depth);return;
  }
  if(node.type?.endsWith('Statement')||node.type==='VariableDeclaration'){mark(node.start,depth);mark(node.end,depth);}
  for(const [key,value]of Object.entries(node)){
   if(['start','end','loc','range'].includes(key))continue;
   if(Array.isArray(value)){for(const item of value)if(item&&typeof item.type==='string')visit(item,depth);}
   else if(value&&typeof value.type==='string')visit(value,depth);
  }
 }
 body.forEach(node=>visit(node));let formatted='',cursor=0;
 for(const [at,depth]of [...breaks].sort((a,b)=>a[0]-b[0])){
  formatted+=source.slice(cursor,at);
  if(at>0&&at<source.length&&!formatted.endsWith('\n'))formatted+='\n';
  if(at<source.length)formatted+='  '.repeat(Math.min(depth,60));cursor=at;
 }
 formatted+=source.slice(cursor);
 return {displayOnly:true,sourceSha256:createHash('sha256').update(source).digest('hex'),formatted};
}
