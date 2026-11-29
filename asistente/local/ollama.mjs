// Compatibilidad: el cerebro local ya no usa Ollama (desinstalado). Todo vive en cerebro.mjs.
export * from './cerebro.mjs'
export { ensureCerebro as ensureOllama } from './cerebro.mjs'
