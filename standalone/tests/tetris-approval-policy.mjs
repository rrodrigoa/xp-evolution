// Explicit test consent applies only to a separately checked disposable project root.
export function allowsTetrisReview(approval,{consent=false}={}){
  const actions=approval?.presentation?.actions;
  if(!consent||!Array.isArray(actions)||!actions.length)return false;
  return actions.every(action=>action.name==='code.execute'&&Array.isArray(action.preview?.authorizedCalls)&&action.preview.authorizedCalls.length>0&&action.preview.authorizedCalls.every(call=>{
    const a=call.arguments??{};
    if(call.name==='workspace.edit')return ['write','mkdir'].includes(a.operation)&&typeof a.path==='string'&&/^[A-Za-z0-9_][\w./-]*$/.test(a.path)&&a.path.split('/').every(s=>s&&!s.startsWith('.'))&&(a.operation==='mkdir'||/\.(py|md|txt|json)$/i.test(a.path));
    if(call.name==='workspace.run')return ['python','bash'].includes(a.shell); // Existing no-network/no-host-mount runner only.
    if(call.name==='web.fetch'){try{const u=new URL(a.url);return u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.port&&['tetris.com','play.tetris.com','en.wikipedia.org','tetris.wiki','www.tetris.com'].includes(u.hostname);}catch{return false;}}
    return false;
  }));
}
