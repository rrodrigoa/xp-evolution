import { Router } from 'express';
export function createBuiltinToolSkillsRouter(store) {
  const router=Router();
  const handle=fn=>(req,res)=>{try{res.json(fn(req));}catch(error){res.status(error.status??500).json({error:error.status?error.message:'Built-in skill request failed.'});}};
  router.get('/',handle(()=>({skills:store.list()})));
  router.get('/:id/history',handle(req=>({revisions:store.history(req.params.id)})));
  router.post('/:id/activate',handle(req=>store.activate(req.params.id,req.body??{})));
  router.put('/:id',handle(req=>store.save(req.params.id,req.body??{})));
  return router;
}
