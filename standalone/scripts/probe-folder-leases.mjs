import Database from 'better-sqlite3';
import {fileURLToPath} from 'node:url';
const name=process.argv[2]??'v2-live';if(!['v2-live','v2-live04'].includes(name))throw new Error('Known disposable fixture required');
const db=new Database(fileURLToPath(new URL('../../.integration/'+name+'/workspace.sqlite',import.meta.url)),{readonly:true,fileMustExist:true});
try{
 const rows=db.prepare("SELECT workspace_id,summary,created_at,metadata_json FROM workspace_audit_events WHERE kind='folder-lease' ORDER BY rowid DESC LIMIT 10").all();
 console.log(JSON.stringify(rows.map(row=>({...row,metadata_json:JSON.parse(row.metadata_json)})),null,2));
 const models=db.prepare("SELECT status,started_at,ended_at,metadata_json FROM ai_execution_spans WHERE kind='model' AND json_extract(metadata_json,'$.purpose')='intent-classification' ORDER BY rowid DESC LIMIT 4").all();
 console.log(JSON.stringify(models.map(row=>({...row,metadata_json:JSON.parse(row.metadata_json)})),null,2));
}finally{db.close();}
