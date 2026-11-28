import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {formatCodeModeSource} from './codeModeFormatter.js';
import {parseCodeMode,interpretCodeMode} from './codeModeInterpreter.js';
test('parser-aware display preserves literal strings, backslashes, comments, template contents and original fingerprint',async()=>{
 const source='// keep comment\nconst path:string="C:\\\\new\\\\test";const text=`line one ${"value"} line two`;for(const item of [1,2]){if(item===2){return {path,text,literal:"a;{b}"};}}';
 const before=source,result=formatCodeModeSource(source);assert.equal(source,before);assert.equal(result.displayOnly,true);
 assert.equal(result.sourceSha256,createHash('sha256').update(source).digest('hex'));
 for(const text of ['// keep comment','"C:\\\\new\\\\test"','`line one ${"value"} line two`','"a;{b}"','path:string'])assert.ok(result.formatted.includes(text),text);
 assert.ok(result.formatted.split('\n').length>source.split('\n').length);
 assert.doesNotThrow(()=>parseCodeMode(result.formatted));
 const run=code=>interpretCodeMode(code,{call:()=>assert.fail('Formatting never dispatches a tool')});
 assert.deepEqual((await run(result.formatted)).result,(await run(source)).result);
});
test('formatting rejects invalid or oversized source and never evaluates hostile text',()=>{
 assert.throws(()=>formatCodeModeSource('return "unterminated;'),/syntax|TypeScript/i);
 assert.throws(()=>formatCodeModeSource('x'.repeat(17000)),/16384/);
 assert.doesNotThrow(()=>formatCodeModeSource('process.exit();return 1;'));
});
