import {useEffect,useState} from 'react';

export default function ModelUsage({workspaceId,conversationId}) {
  const [usage,setUsage]=useState(null);
  useEffect(()=>{
    setUsage(null);
    if(!workspaceId||!conversationId)return;
    const controller=new AbortController();let timer;
    async function refresh(){
      try{
        const response=await fetch(`/api/assistant/conversations/${encodeURIComponent(conversationId)}/usage?workspaceId=${encodeURIComponent(workspaceId)}`,{signal:controller.signal});
        if(!response.ok)throw new Error('Usage unavailable');
        const value=await response.json();if(!controller.signal.aborted)setUsage(value);
      }catch{if(!controller.signal.aborted)setUsage(null);}
      if(!controller.signal.aborted)timer=setTimeout(refresh,3000);
    }
    refresh();return()=>{controller.abort();clearTimeout(timer);};
  },[workspaceId,conversationId]);
  if(!usage)return <span>Token usage unavailable</span>;
  const count=value=>value?.measured==null?'—':`${value.measured.toLocaleString()}${value.complete?'':' measured (partial)'}`;
  const context=usage.latestContext;
  return <span title="Conversation totals from persisted model requests, including failed and canceled requests. Missing provider counters remain unknown. Cached input is included in input, not added again.">
    Input {count(usage.tokens.input)} · Output {count(usage.tokens.output)} · Requests {usage.requests}
    {usage.inFlight>0?` · Running ${usage.inFlight}`:''}{usage.failed>0?` · Failed ${usage.failed}`:''}{usage.canceled>0?` · Canceled ${usage.canceled}`:''}
    {context?` · Context requested ${context.requestedContext??'—'} / allocated ${context.allocatedPerSlot??'—'} / effective ${context.capacity??'—'}`:''}
  </span>;
}
