import { useEffect, useMemo, useRef, useState } from 'react'

/**
 * Tu pantalla en la reunión con tu equipo (`Sala.tsx`). Compartes, sigues en lo tuyo y les preguntas: con cada cosa que
 * dices va una foto de lo que hay en la pantalla. JARVIS tapa lo demás cuando es la ventana de adelante, así que se guarda
 * una cada dos segundos mientras miras otra cosa, y si preguntas desde JARVIS va la última de esas.
 */
const ANCHO = 1440
const CADA = 2000
/** Lo que vale la última foto de otra ventana si preguntas desde JARVIS. */
const VALE = 3 * 60_000

export function usePantalla() {
  const [flujo, setFlujo] = useState<MediaStream>()
  const video = useRef<HTMLVideoElement>(undefined)
  const fuera = useRef<{ t: number; jpeg: string }>(undefined)
  const lienzo = useRef<HTMLCanvasElement>(undefined)

  useEffect(() => {
    if (!flujo) return
    const v = Object.assign(document.createElement('video'), { muted: true })
    v.srcObject = flujo
    video.current = v
    void v.play().catch(() => {})
    const t = setInterval(() => {
      if (document.hasFocus()) return
      const jpeg = sacar(v)
      if (jpeg) fuera.current = { t: Date.now(), jpeg }
    }, CADA)
    const fin = () => setFlujo(undefined)
    flujo.getVideoTracks()[0]?.addEventListener('ended', fin)
    return () => {
      clearInterval(t)
      flujo.getTracks().forEach((x) => x.stop())
      v.srcObject = null
      video.current = undefined
      fuera.current = undefined
    }
  }, [flujo])

  function sacar(v: HTMLVideoElement): string | undefined {
    if (v.readyState < 2 || !v.videoWidth) return undefined
    const k = Math.min(1, ANCHO / v.videoWidth)
    const c = (lienzo.current ??= document.createElement('canvas'))
    c.width = Math.round(v.videoWidth * k)
    c.height = Math.round(v.videoHeight * k)
    c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height)
    return c.toDataURL('image/jpeg', 0.72).split(',')[1]
  }

  return useMemo(() => ({
    viva: !!flujo,
    /** El recuadro donde se ve lo que compartes. */
    ver: (el: HTMLVideoElement | null) => { if (el && el.srcObject !== (flujo ?? null)) el.srcObject = flujo ?? null },
    async compartir() {
      const s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 5 }, audio: false }).catch((e: unknown) => {
        if (e instanceof DOMException && e.name === 'NotAllowedError') return undefined
        throw new Error('No pude tomar tu pantalla. Prueba otra vez.')
      })
      if (s) setFlujo(s)
    },
    dejar: async () => setFlujo(undefined),
    /** La foto que va con tu pregunta. */
    foto: () => {
      const v = video.current
      if (!v) return undefined
      return (document.hasFocus() && fuera.current && Date.now() - fuera.current.t < VALE ? fuera.current.jpeg : undefined) ?? sacar(v)
    }
  }), [flujo])
}
