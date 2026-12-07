import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../..', import.meta.url));
const localBinary = path.join(root, '.runtime', 'llama-mainline', 'llama-server.exe');
process.env.LANGVISION_LLAMA_SERVER_BIN ??= localBinary;
process.env.LANGVISION_LLAMA_AUTOSTART ??= '1';
if (process.env.LANGVISION_LLAMA_AUTOSTART === '1' && !fs.existsSync(process.env.LANGVISION_LLAMA_SERVER_BIN))
  throw new Error('Set LANGVISION_LLAMA_SERVER_BIN to a local llama-server.exe or install it in .runtime/llama.cpp.');
const {startStandaloneService}=await import('../server/index.js');
await startStandaloneService();
