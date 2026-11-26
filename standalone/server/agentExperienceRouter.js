import {Router} from 'express';
export function createAgentExperienceRouter({experiences}={}){
 const router=Router();
 const handle=fn=>async(req,res)=>{try{res.json(await fn(req));}catch(error){res.status(error.status??422).json({error:error.message});}};
 const project=req=>{const value=req.query.workspaceId??req.body.workspaceId;if(typeof value!=='string'||!value||value.length>160)throw Object.assign(new Error('Project ID required.'),{status:400});return value;};
 router.get('/',handle(req=>({experiences:experiences.list(project(req))})));
 router.get('/search',handle(req=>({results:experiences.search(project(req),req.query.query??'',{limit:Number(req.query.limit??8)})})));
 router.post('/record',handle(req=>experiences.capture(project(req),req.body.toolCallId,{repairCallId:req.body.repairCallId??null,resolution:req.body.resolution??''})));
 return router;
}
