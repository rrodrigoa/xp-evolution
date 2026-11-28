import test from 'node:test';
import assert from 'node:assert/strict';
import {ggufMetadata} from './inferenceArtifact.js';
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
const u64=n=>{const b=Buffer.alloc(8);b.writeBigUInt64LE(BigInt(n));return b;};
const string=s=>Buffer.concat([u64(Buffer.byteLength(s)),Buffer.from(s)]);
test('bounded GGUF reader selects actual scalar metadata and skips vocabulary bodies',()=>{
 const header=Buffer.concat([Buffer.from('GGUF'),u32(3),u64(42),u64(3),string('general.architecture'),u32(8),string('inkling2_loop'),
  string('tokenizer.ggml.tokens'),u32(9),u32(8),u64(2),string('private vocabulary token'),string('other token'),string('inkling2_loop.context_length'),u32(4),u32(1048576)]);
 const result=ggufMetadata(header);assert.equal(result.version,3);assert.equal(result.tensors,42);assert.equal(result.fields['inkling2_loop.context_length'],1048576);
 assert.equal(Object.getPrototypeOf(result.fields),Object.prototype);
 assert.equal(result.fields['general.architecture'],'inkling2_loop');assert.ok(!JSON.stringify(result).includes('private vocabulary'));
 assert.throws(()=>ggufMetadata(header.subarray(0,header.length-1)),/truncated/);
});
test('GGUF counts, versions and lengths fail closed before unbounded allocation',()=>{
 assert.throws(()=>ggufMetadata(Buffer.from('bad!')),/Not a GGUF/);
 assert.throws(()=>ggufMetadata(Buffer.concat([Buffer.from('GGUF'),u32(99)])),/Unsupported/);
 assert.throws(()=>ggufMetadata(Buffer.concat([Buffer.from('GGUF'),u32(3),u64(0),u64(100001)])),/count exceeds/);
 assert.throws(()=>ggufMetadata(Buffer.concat([Buffer.from('GGUF'),u32(3),u64(0),u64(1),u64(9007199254740992n)])),/safe integer/);
});
