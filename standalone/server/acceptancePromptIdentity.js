import {createHash} from 'node:crypto';
/** Adopting existing work observes its actual saved user message. It does not
 * manufacture a composer/Send event or a fresh first-pass identity. */
export function adoptedPromptIdentity(user,origin=null){
 const observed=Boolean(user&&typeof user.content==='string');return {submissionObserved:observed,promptHash:observed?createHash('sha256').update(user.content).digest('hex'):null,submissionOrigin:observed?(origin==='recovery'?'recovery-checkpoint':'adopted-existing'):'unavailable',promptHashSource:user?'persisted-user-message':'unavailable'};
}
