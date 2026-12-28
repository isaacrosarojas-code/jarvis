import { useEffect, useMemo, useState } from 'react'

/** Los segundos de los que se saca un cuadro, o en cuántas partes iguales se divide el video. */
type Momentos = readonly number[] | number

/**
 * Cuadros pequeños de un video, uno por momento, con un solo reproductor escondido; llegan de uno en uno. Se cancela la
 * lectura al dejar el video. `src` sin nada: ninguno.
 */
export function useCuadros(src: string | undefined, momentos: Momentos): string[] {
  return useLectura(src, momentos).cuadros
}

function useLectura(src: string | undefined, momentos: Momentos) {
  const [cuadros, setCuadros] = useState<string[]>([])
  const [terminado, setTerminado] = useState(false)
  // Por lo que valen y no por la lista: el avance llega cada pocos segundos con una igual.
  const clave = typeof momentos === 'number' ? String(momentos) : momentos.map((t) => t.toFixed(2)).join()
  const pedidos = useMemo(() => momentos, [clave])
  useEffect(() => {
    setCuadros([])
    setTerminado(!src)
    if (!src) return
    const corte = new AbortController()
    const video = document.createElement('video')
    video.muted = true
    video.preload = 'metadata'
    video.playsInline = true
    function esperar(evento: string) {
      return new Promise<void>((ok, mal) => {
        const limpiar = () => {
          clearTimeout(reloj)
          video.removeEventListener(evento, listo)
          video.removeEventListener('error', fallo)
          corte.signal.removeEventListener('abort', fallo)
        }
        const listo = () => { limpiar(); ok() }
        const fallo = () => { limpiar(); mal(new Error('No se pudo leer el fotograma')) }
        const reloj = setTimeout(fallo, 15_000)
        video.addEventListener(evento, listo, { once: true })
        video.addEventListener('error', fallo, { once: true })
        corte.signal.addEventListener('abort', fallo, { once: true })
        if (corte.signal.aborted) fallo()
      })
    }
    async function leer(src: string) {
      const listo = esperar('loadeddata')
      video.src = src
      video.load()
      await listo
      if (!Number.isFinite(video.duration) || video.duration <= 0 || !video.videoWidth) return
      const lienzo = document.createElement('canvas')
      lienzo.width = 160
      lienzo.height = Math.max(1, Math.round(160 * video.videoHeight / video.videoWidth))
      // Los verticales tampoco necesitan decodificarse a tamaño de exportación.
      if (lienzo.height > 90) { lienzo.width = Math.max(1, Math.round(90 * video.videoWidth / video.videoHeight)); lienzo.height = 90 }
      const g = lienzo.getContext('2d')
      if (!g) return
      const imagenes: string[] = []
      const segundos = typeof pedidos === 'number' ? Array.from({ length: pedidos }, (_, i) => video.duration * (i + .5) / pedidos) : pedidos
      for (const segundo of segundos) {
        if (corte.signal.aborted) return
        const t = Math.min(Math.max(0, video.duration - .05), segundo)
        if (Math.abs(video.currentTime - t) > .001) {
          const buscado = esperar('seeked')
          video.currentTime = t
          await buscado
        }
        if (corte.signal.aborted) return
        g.drawImage(video, 0, 0, lienzo.width, lienzo.height)
        imagenes.push(lienzo.toDataURL('image/jpeg', .65))
        setCuadros([...imagenes])
      }
    }
    void leer(src).catch(() => {}).finally(() => { video.removeAttribute('src'); video.load(); if (!corte.signal.aborted) setTerminado(true) })
    return () => { corte.abort(); video.removeAttribute('src'); video.load() }
  }, [src, pedidos])
  return { cuadros, terminado }
}

/** Diez miniaturas seguidas: la tira de un video sin escenas. */
export function TiraVideo({ src }: { src: string }) {
  const { cuadros, terminado } = useLectura(src, 10)
  return <div className="tira-video" aria-label="Fotogramas del video" aria-busy={!terminado}>
    {cuadros.map((src, i) => <img key={i} src={src} alt="" draggable={false} style={{ left: `${i * 10}%`, width: '10%' }} />)}
  </div>
}
