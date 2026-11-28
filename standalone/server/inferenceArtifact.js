import {open,stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {INKLING_PATH} from './inferenceConfig.js';
// GGUF v2/v3 little-endian metadata. Vocabulary/tensor bodies are never exposed.
// Specification: https://github.com/ggml-org/ggml/blob/master/docs/gguf.md
export function ggufMetadata(buffer){
 let cursor=0;
 const take=n=>{if(!Number.isSafeInteger(n)||n<0||cursor+n>buffer.length)throw new Error('GGUF metadata exceeds bounded header or is truncated');const at=cursor;cursor+=n;return at;};
 const u32=()=>buffer.readUInt32LE(take(4));
 const u64=()=>{const value=buffer.readBigUInt64LE(take(8));if(value>BigInt(Number.MAX_SAFE_INTEGER))throw new Error('GGUF count exceeds safe integer');return Number(value);};
 const string=(selected=true)=>{const size=u64(),at=take(size);return selected?buffer.toString('utf8',at,at+size):null;};
 if(buffer.toString('ascii',take(4),4)!=='GGUF')throw new Error('Not a GGUF artifact');
 const version=u32();if(![2,3].includes(version))throw new Error('Unsupported GGUF version');
 const tensors=u64(),count=u64();if(count>100000)throw new Error('GGUF metadata count exceeds bound');
 const sizes={0:1,1:1,2:2,3:2,4:4,5:4,6:4,7:1,10:8,11:8,12:8};
 function value(type,selected,depth=0){
  if(depth>4)throw new Error('GGUF array nesting exceeds bound');
  if(type===8)return string(selected);
  if(type===9){const element=u32(),length=u64();if(length>2000000)throw new Error('GGUF array exceeds bound');if(sizes[element])take(length*sizes[element]);else for(let i=0;i<length;i++)value(element,false,depth+1);return selected?{elementType:element,length}:null;}
  const size=sizes[type];if(!size)throw new Error('Unknown GGUF metadata type');const at=take(size);if(!selected)return null;
  return [()=>buffer.readUInt8(at),()=>buffer.readInt8(at),()=>buffer.readUInt16LE(at),()=>buffer.readInt16LE(at),()=>buffer.readUInt32LE(at),()=>buffer.readInt32LE(at),()=>buffer.readFloatLE(at),()=>buffer.readUInt8(at)!==0,null,null,
   ()=>buffer.readBigUInt64LE(at).toString(),()=>buffer.readBigInt64LE(at).toString(),()=>buffer.readDoubleLE(at)][type]();
 }
 const fields=Object.create(null);
 for(let i=0;i<count;i++){
  const key=string();if(key.length>1024)throw new Error('GGUF metadata key exceeds bound');
  const selected=/^(?:general\.(?:architecture|name|file_type|quantization_version)|[a-z0-9_]+\.(?:context_length|block_count|embedding_length))$/.test(key);
  const entry=value(u32(),selected);if(selected){if(Object.hasOwn(fields,key))throw new Error('Duplicate selected GGUF metadata key');fields[key]=entry;}
 }
 return {version,tensors,metadataCount:count,headerBytes:cursor,fields:{...fields}};
}
const fingerprint=s=>[s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs].join(':');
let cached=null;
export async function inferenceArtifact(){
 const before=await stat(INKLING_PATH),key=fingerprint(before);
 if(cached?.key===key)return cached.promise;
 const promise=(async()=>{
  const file=await open(INKLING_PATH,'r');let metadata;
  try{const header=Buffer.alloc(Math.min(before.size,32*1024*1024));const {bytesRead}=await file.read(header,0,header.length,0);metadata=ggufMetadata(header.subarray(0,bytesRead));}finally{await file.close();}
  const digest=createHash('sha256');for await(const bytes of createReadStream(INKLING_PATH,{highWaterMark:1024*1024}))digest.update(bytes);
  if(fingerprint(await stat(INKLING_PATH))!==key)throw new Error('Inference artifact changed during hashing');
  return {sha256:digest.digest('hex'),size:before.size,metadata,source:'operator-supplied fixed GGUF; independently read and hashed'};
 })();cached={key,promise};try{return await promise;}catch(error){if(cached?.promise===promise)cached=null;throw error;}
}
