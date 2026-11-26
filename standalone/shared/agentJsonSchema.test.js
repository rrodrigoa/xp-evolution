import test from 'node:test';
import assert from 'node:assert/strict';
import {validateAgentSchema} from './agentJsonSchema.js';

test('schema corrections identify the rejected key and allowed enum without echoing supplied values', () => {
  const schema={type:'object',additionalProperties:false,required:['title'],properties:{title:{type:'string'},status:{enum:['pending','active','completed']}}};
  const errors=validateAgentSchema(schema,{status:'secret-value',unexpected:'secret-body'}).join('; ');
  assert.match(errors,/"title"/);
  assert.match(errors,/"unexpected"/);
  assert.match(errors,/allowed: \["pending","active","completed"\]/);
  assert.doesNotMatch(errors,/secret-/);
  assert.deepEqual(validateAgentSchema(schema,{title:'Game',status:'active'}),[]);
});
