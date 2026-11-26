// One inference model serves both Thinking and Coding. No training runtime.
export const INKLING_MODEL = 'inkling-2-mini';
export const INKLING_ENDPOINT = 'http://127.0.0.1:18781/v1';
// https://unsloth.ai/docs/models/inkling-2-mini#recommended-settings
export const INKLING_SAMPLING=Object.freeze({temperature:1,top_p:1,top_k:0,min_p:0});
export const INKLING_PATH = 'C:\\Users\\rrodr\\Downloads\\Canvas2\\Inkling-2-Mini-UD-Q4_K_XL.gguf';
export const inferenceDefaults = Object.freeze({ mode: 'single', modelPath: INKLING_PATH,
  alias: INKLING_MODEL, port: 18781, context: 32768, parallel: 1, gpuLayers: 999,
  batch: 512, microBatch: 128, flashAttention: 'auto', cacheTypeK: 'q8_0', cacheTypeV: 'q8_0', threads: 8 });

export function requireInklingConfig(config) {
  if (config.mode !== 'single' || config.modelPath !== INKLING_PATH || config.alias !== INKLING_MODEL || config.port !== 18781)
    throw Object.assign(new Error('This release uses the supplied Inkling-2-Mini GGUF for Thinking and Coding.'), { status: 422 });
  return config;
}
