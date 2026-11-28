import {inferenceArtifact} from '../server/inferenceArtifact.js';
import fs from 'node:fs/promises';
const result=await inferenceArtifact();await fs.writeFile(new URL('../../.integration/v2-inference-artifact.json',import.meta.url),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
