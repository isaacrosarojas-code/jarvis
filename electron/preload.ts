/**
 * Lo que la ventana de JARVIS (main.ts) le da a la interfaz: `window.jarvis` (`PuenteJARVIS`). Corre antes que la página,
 * aislado de ella.
 */
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { EstadoNavegador, EstadoReunion, SalaReunion, PuenteJARVIS } from '../shared/types.ts'

/** La de macOS 12 (scripts/compilar.mjs). */
declare const __MAC12__: boolean

const puente: PuenteJARVIS = {
  macViejo: __MAC12__,
  actualizacion: () => ipcRenderer.invoke('actualizacion'),
  actualizar: () => ipcRenderer.invoke('actualizar'),
  traer: () => ipcRenderer.send('traer'),
  pintar: (fondo, claro) => ipcRenderer.send('pintar', fondo, claro),
  despierta: (si) => ipcRenderer.send('despierta', si === true),
  burbuja: (e) => ipcRenderer.send('burbuja', e),
  siempre: (si) => ipcRenderer.invoke('siempre', si),
  alFondo: (cb) => {
    const oir = (_e: IpcRendererEvent, si: boolean) => cb(si === true)
    ipcRenderer.on('jarvis:fondo', oir)
    return () => void ipcRenderer.off('jarvis:fondo', oir)
  },
  // JARVIS en una videollamada por link (reunion.ts).
  reunion: {
    entrar: (link, nombre, equipo) => ipcRenderer.invoke('reunion:entrar', link, nombre, equipo === true),
    camara: (jpeg) => ipcRenderer.send('reunion:camara', jpeg),
    salir: () => ipcRenderer.invoke('reunion:salir'),
    decir: (audio) => ipcRenderer.send('reunion:decir', audio),
    callar: () => ipcRenderer.send('reunion:callar'),
    oirHabla: (cb) => {
      const oir = (_e: IpcRendererEvent, t: number, que: 'empieza' | 'termina') => cb(t, que)
      ipcRenderer.on('reunion:habla', oir)
      return () => void ipcRenderer.off('reunion:habla', oir)
    },
    presentar: (que) => ipcRenderer.invoke('reunion:presentar', que),
    mover: (accion) => ipcRenderer.invoke('reunion:mover', accion),
    mirar: () => ipcRenderer.invoke('reunion:mirar'),
    ver: (si) => ipcRenderer.invoke('reunion:ver', si),
    oir: (cb) => {
      const oir = (_e: IpcRendererEvent, audio: ArrayBuffer, desde: number, hasta: number) => cb(audio, desde, hasta)
      ipcRenderer.on('reunion:oido', oir)
      return () => void ipcRenderer.off('reunion:oido', oir)
    },
    frases: (cb) => {
      const oir = (_e: IpcRendererEvent, quien: string, texto: string, t: number) => cb(quien, texto, t)
      ipcRenderer.on('reunion:frase', oir)
      return () => void ipcRenderer.off('reunion:frase', oir)
    },
    sala: (cb) => {
      const oir = (_e: IpcRendererEvent, s: SalaReunion) => cb(s)
      ipcRenderer.on('reunion:sala', oir)
      return () => void ipcRenderer.off('reunion:sala', oir)
    },
    estado: (cb) => {
      const oir = (_e: IpcRendererEvent, e: EstadoReunion) => cb(e)
      ipcRenderer.on('reunion:estado', oir)
      return () => void ipcRenderer.off('reunion:estado', oir)
    }
  },
  anclada: () => ipcRenderer.invoke('anclada'),
  anclar: () => ipcRenderer.invoke('anclar'),
  disco: {
    donde: () => ipcRenderer.invoke('disco:donde'),
    llevar: () => ipcRenderer.invoke('disco:llevar')
  },
  // El navegador integrado (navegador.ts).
  navegador: {
    ver: (hilo, caja, pantalla) => ipcRenderer.send('navegador:ver', hilo, caja, pantalla),
    ir: (hilo, url) => ipcRenderer.send('navegador:ir', hilo, url),
    hacer: (hilo, accion) => ipcRenderer.send('navegador:hacer', hilo, accion),
    oir: (cb) => {
      const oir = (_e: IpcRendererEvent, estado: EstadoNavegador) => cb(estado)
      ipcRenderer.on('navegador:estado', oir)
      return () => void ipcRenderer.off('navegador:estado', oir)
    },
    oirPestana: (cb) => {
      const oir = (_e: IpcRendererEvent, hilo: string, url: string) => cb(hilo, url)
      ipcRenderer.on('navegador:pestana', oir)
      return () => void ipcRenderer.off('navegador:pestana', oir)
    },
    estados: () => ipcRenderer.invoke('navegador:estados')
  }
}

contextBridge.exposeInMainWorld('jarvis', puente)
