/// <reference types="vite/client" />

interface Window {
  /** Lo que da la ventana de JARVIS (electron/preload.ts). En un navegador no está. */
  jarvis?: import('../../shared/types').PuenteJARVIS
}
