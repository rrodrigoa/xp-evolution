/** Render the actual task timeline components against real React/Vite SSR.
 * Run after npm ci (Node >=24): node --test tests/timeline-render.test.mjs
 * Does not launch an agent or touch projects, tools, approvals, or model state.
 */
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

const vite=await createServer({configFile:false,root:new URL('../client',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1'),server:{middlewareMode:true},appType:'custom',logLevel:'silent'});
after(async()=>{await vite.close();});
const {TaskOverview,TaskTimelineEvent}=await vite.ssrLoadModule('/src/components/assistant/TaskTimeline.jsx');
const task=(id,status='pending',extras={})=>({id,title:id,status,...extras});
const sample={id:'turn1',currentTaskId:'turn1-outcome-build',currentSubtaskId:'verify',tasks:[
 task('build','active',{subtasks:[task('inspect','completed',{evidenceReferences:['read1']}),task('verify','active',{kind:'verification'})]}),task('deploy')],
 planEvents:[{revision:1,eventOrdinal:0,type:'created',title:'build',createdAt:'2026-01-01T00:00:00.000Z'}]};
test('overview renders accessible nested tasks, progressbar and audit history',()=>{
 const html=renderToStaticMarkup(React.createElement(TaskOverview,{plan:sample,working:true}));
 assert.match(html,/data-testid="lv-task-overview"/);
 assert.match(html,/aria-valuenow="1"/);
 assert.match(html,/data-plan-outline-task-id="verify"/);
 assert.match(html,/data-testid="lv-plan-audit"/);
 assert.match(html,/inspect/);
});
test('timeline revision displays real recorded transitions, reasons and references',()=>{
 const msg={id:'m2',createdAt:'2026-01-01T12:00:00.000Z',payload:{messageKind:'progress',userMessageId:'user1',progress:{revision:2,summary:'Tests failed; replanning',
  tasks:[task('build','active',{subtasks:[task('inspect','completed',{evidenceReferences:['read1']}),task('verify','active',{kind:'verification'})]})],
  planChangeReason:'Tests require a different fix',currentTaskId:'build',currentSubtaskId:'verify',
  changes:[{type:'removed',id:'obsolete',title:'Unneeded migration',status:'removed',depth:1,reason:'Not in scope'},
           {type:'completed',id:'inspect',title:'Inspect source',status:'completed',kind:'inspection',depth:1,evidenceReferences:['read1']}]}}};
 const html=renderToStaticMarkup(React.createElement(TaskTimelineEvent,{message:msg,detail:'normal'}));
 assert.match(html,/data-testid="lv-plan-timeline-event"/);
 assert.match(html,/v2/);
 assert.match(html,/Unneeded migration/);
 assert.match(html,/Tests require a different fix/);
 assert.match(html,/tool receipt/);
 assert.match(html,/data-timeline-task-id="obsolete"/);
});
test('summary mode hides low-priority details without erasing the event',()=>{
 const msg={id:'m3',payload:{messageKind:'progress',progress:{summary:'Reviewed files',revision:1,tasks:[task('a','active')],changes:[{type:'created',id:'a',title:'a',status:'active'}]}}};
 const html=renderToStaticMarkup(React.createElement(TaskTimelineEvent,{message:msg,detail:'summary'}));
 assert.match(html,/Reviewed files/);
 assert.match(html,/data-testid="lv-plan-timeline-event"/);
 assert.match(html,/plan change/);
});
