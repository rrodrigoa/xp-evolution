import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const file=fileURLToPath(new URL('../server/harnessAcceptance.todo.test.js',import.meta.url));
const result=spawnSync(process.execPath,['--test','--test-reporter=tap',file],{encoding:'utf8',timeout:300000,maxBuffer:4*1024*1024});
process.stdout.write(result.stdout??'');process.stderr.write(result.stderr??'');
const counts=Object.fromEntries([...String(result.stdout??'').matchAll(/^# (tests|pass|fail|cancelled|skipped|todo) (\d+)$/gm)].map(m=>[m[1],Number(m[2])]));
if(result.status!==0||!(counts.tests>0)||counts.pass!==counts.tests||counts.todo!==0||counts.skipped!==0||counts.fail!==0||counts.cancelled!==0){console.error('Acceptance incomplete: every declared case needs an actual passing test.');process.exitCode=1;}
