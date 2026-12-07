/** Invalidate saved read projections as well as their receipts. Otherwise a
 * pinned graph can hide its re-inspection exit while requiring stale evidence.
 * Only declared variables with a matching producer and saved-input gate change.
 * Counters, mutations, graph definitions and unrelated variables are untouched. */
export function invalidateRecoveryReadProjections(values,definition,invalidated){
 const tools=new Set((values.native?.observations??[]).filter(item=>invalidated.has(item.requestId)).map(item=>item.name));
 const removed=[];
 for(const edge of definition.edges){
  const match=/^input\.saved\.([A-Za-z_][A-Za-z0-9_]*)$/.exec(edge.availableWhen?.path??'');if(!match)continue;
  const key=match[1],producer=definition.nodes.find(node=>node.settings?.outputs?.[key]?.path==='result'&&(node.settings.toolNames??[]).some(name=>tools.has(name)));
  if(!producer)continue;
  if(Object.hasOwn(values.variables??{},key)){delete values.variables[key];removed.push(key);}
  for(const session of Object.values(values.native?.sessions??{}))if(session.input?.saved&&Object.hasOwn(session.input.saved,key))delete session.input.saved[key];
 }
 return [...new Set(removed)];
}
