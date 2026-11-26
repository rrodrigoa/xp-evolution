import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
// Keep all test fixtures and browser temporary files within this checkout.
const scratch=fileURLToPath(new URL('../../.integration/test-tmp/',import.meta.url));
fs.mkdirSync(scratch,{recursive:true});
process.env.TMP=scratch;process.env.TEMP=scratch;process.env.TMPDIR=scratch;
