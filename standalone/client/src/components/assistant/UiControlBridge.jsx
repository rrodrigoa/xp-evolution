import React, {useEffect,useRef,useState} from 'react';
import {useAssistantStore} from '../../stores/assistantStore.ts';
const post=async(path,body)=>{const r=await fetch('/api/acceptance/'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});if(!r.ok)throw new Error((await r.json()).error);};
const pause=()=>new Promise(resolve=>setTimeout(resolve,100));
async function until(check){for(let i=0;i<150;i++){const result=check();if(result)return result;await pause();}throw new Error('Visible UI did not become ready.');}
const paint=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
export function UiControlBridge({workspaceId,view,onOpen}){
  const current=useRef({workspaceId,view,onOpen});current.current={workspaceId,view,onOpen};
  const [label,setLabel]=useState('Connecting');
  useEffect(()=>{
    const sessionId=crypto.randomUUID(),seen=new Set();let disposed=false;
    const events=new EventSource('/api/acceptance/ui/events?sessionId='+sessionId);
    const state=()=>{const s=useAssistantStore.getState();void post('ui/state',{sessionId,workspaceId:current.current.workspaceId,view:current.current.view,conversationId:s.conversation?.id,loading:s.loading,visible:document.visibilityState==='visible'}).catch(()=>{});};
    events.addEventListener('connected',()=>{setLabel('Connected · waiting for API commands');state();});
    events.onerror=()=>setLabel('Disconnected · commands wait for UI');
    events.addEventListener('command',async event=>{
      const command=JSON.parse(event.data);if(seen.has(command.id))return;seen.add(command.id);
      let ok=false,error;setLabel('Acting · '+command.kind);
      try{
        if(document.visibilityState!=='visible')throw new Error('Show this page before sending UI commands.');
        if(!['start','show','decision','cancel','checkpoint'].includes(command.kind))throw new Error('Unsupported UI command.');
        const initial=useAssistantStore.getState();
        if(initial.loading&&initial.conversation?.id!==command.conversationId)throw new Error('Another conversation is busy; UI was not switched.');
        await current.current.onOpen(command.workspaceId);
        await until(()=>current.current.workspaceId===command.workspaceId&&current.current.view==='Agent');
        await until(()=>useAssistantStore.getState().workspaceId===command.workspaceId);
        if(useAssistantStore.getState().conversation?.id!==command.conversationId){
          await until(()=>!useAssistantStore.getState().loading);
          await useAssistantStore.getState().openConversation(command.conversationId);
        }
        await paint();
        if(command.kind==='start'){
          if(useAssistantStore.getState().loading)throw new Error('Conversation already running.');
          window.dispatchEvent(new CustomEvent('xp-evolution:composer-draft',{detail:command}));await paint();
          const input=await until(()=>document.querySelector('[data-testid="assistant-message-input"]'));
          if(input.value!==command.prompt.replace(/\r\n?/g,'\n'))throw new Error('Composer draft did not match the API prompt.');
          const button=await until(()=>{const b=document.querySelector('[aria-label="Send to assistant"]');return b&&!b.disabled?b:null;});
          input.scrollIntoView({block:'center'});input.focus();await paint();await new Promise(resolve=>setTimeout(resolve,250));if(document.visibilityState!=='visible')throw new Error('Page hidden before submission.');button.click();
          await until(()=>useAssistantStore.getState().loading);
        }else if(command.kind==='decision'){
          const card=await until(()=>[...document.querySelectorAll('[data-testid="assistant-clarification"]')].find(c=>c.dataset.clarificationId===command.clarificationId));
          const button=await until(()=>{const b=card.querySelector(command.response==='approve'?'.lv-review-allow':'.lv-review-deny');return b&&!b.disabled?b:null;});
          card.scrollIntoView({block:'center'});button.focus();await paint();await new Promise(resolve=>setTimeout(resolve,250));if(document.visibilityState!=='visible')throw new Error('Page hidden before review decision.');button.click();
        }else if(command.kind==='checkpoint'){
          if(!document.querySelector('[data-testid="recovery-canvas"]')){const button=await until(()=>[...document.querySelectorAll('button')].find(button=>button.textContent==='Checkpoints'));button.click();}
          await until(()=>document.querySelector('[data-testid="recovery-canvas"]'));
          window.dispatchEvent(new CustomEvent('xp-evolution:inspect-checkpoint',{detail:{checkpointId:command.checkpointId}}));
          await until(()=>document.querySelector('[aria-label="Selected checkpoint"]')?.dataset.checkpointId===command.checkpointId);await paint();
        }else if(command.kind==='cancel'){
          const button=document.querySelector('[aria-label="Stop assistant"]');
          if(!button||button.disabled)throw new Error('Visible Stop button is unavailable.');button.click();
        }
        ok=true;setLabel('Applied · '+command.kind);
      }catch(e){error=e.message;setLabel('Failed · '+error);}
      if(!disposed)await post('ui/ack',{sessionId,commandId:command.id,conversationId:command.conversationId,ok,error,phase:'visible-'+command.kind}).catch(e=>setLabel('Acknowledgement failed · '+e.message));
      state();
    });
    const timer=setInterval(state,1500);
    document.addEventListener('visibilitychange',state);
    return()=>{disposed=true;events.close();clearInterval(timer);document.removeEventListener('visibilitychange',state);};
  },[]);
  return <div role="status" aria-live="polite" data-testid="ui-api-control" style={{padding:'5px 16px',fontSize:12,color:'#b9cce0',background:'#202832'}}>UI API · {label}</div>;
}
