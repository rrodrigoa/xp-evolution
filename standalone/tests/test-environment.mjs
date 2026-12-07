import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
// Keep all test fixtures and browser temporary files within this checkout.
const scratch=fileURLToPath(new URL('../../.integration/test-tmp/',import.meta.url));
fs.mkdirSync(scratch,{recursive:true});
process.env.TMP=scratch;process.env.TEMP=scratch;process.env.TMPDIR=scratch;
process.env.XP_EVOLUTION_TEST_ROOT=scratch;
// Finite-limit fixtures opt in explicitly. Production defaults to the operator's
// unlimited baseline; dedicated -1 tests exercise that policy without inference.
process.env.LANGVISION_AGENT_EXECUTION_LIMITS??='saved';
// Node's test workers inherit their parent's environment. Allocate a distinct
// native store on every process import; never fall back to a profile database or
// share the test-runner parent's SQLite file among concurrent test workers.
process.env.CHRONOSQL_WORKSPACE_DB=path.join(scratch,`node-test-${process.pid}-${randomUUID()}.sqlite`);
delete process.env.CHRONOSQL_ASSISTANT_CHECKPOINT_DB;
