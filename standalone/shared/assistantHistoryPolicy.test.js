import test from 'node:test';
import assert from 'node:assert/strict';
import {canCancelAssistantConversation,canClearAssistantConversation} from './assistantHistoryPolicy.js';
test('a pending review remains stoppable after an interrupted UI snapshot; archived chats stay inactive',()=>{
 const conversation={state:'interrupted',archived:false,clarification:{status:'pending'}};
 assert.equal(canCancelAssistantConversation(conversation),true);
 assert.equal(canCancelAssistantConversation({...conversation,archived:true}),false);
 assert.equal(canCancelAssistantConversation({...conversation,clarification:null}),false);
 assert.equal(canClearAssistantConversation(conversation),false);
 assert.equal(canClearAssistantConversation({...conversation,clarification:null}),true);
});
