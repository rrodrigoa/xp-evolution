import {Router} from 'express';
/** Routes are mounted only by xp-evolution's loopback protected desktop host. */
export function createGraphEvolutionRouter({evolution,profiles=()=>[]}={}){
  const router=Router();
  const wrap=fn=>async(req,res)=>{try{res.json(await fn(req));}catch(error){res.status(error.status??422).json({error:error.message});}};
  const project=req=>{const id=req.query?.workspaceId??req.body?.workspaceId;if(typeof id!=='string'||!id||id.length>160)throw Object.assign(new Error('Workspace project is required.'),{status:400});return id;};
  router.get('/settings',wrap(req=>({enabled:evolution.enabled(project(req)),evaluatorConfigured:evolution.evaluatorConfigured})));
  router.post('/settings',wrap(req=>evolution.setEnabled(project(req),req.body?.enabled)));
  router.get('/candidates',wrap(req=>({candidates:evolution.list(project(req))})));
  router.post('/candidates',wrap(req=>evolution.propose(project(req),req.body?.mutation,{expectedVersion:req.body?.expectedVersion??null,
    allowedModels:profiles().map(p=>p.id)})));
  router.post('/candidates/:id/evaluate',wrap(req=>evolution.evaluate(project(req),req.params.id,req.body?.cases)));
  // Explicit human action; never reachable through an agent-registered tool.
  router.post('/candidates/:id/create-draft',wrap(req=>evolution.promoteToDraft(project(req),req.params.id,{expectedDraftVersion:req.body?.expectedDraftVersion??0})));
  return router;
}
