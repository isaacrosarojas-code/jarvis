// Pantalla compartida por decision visible del usuario. getDisplayMedia solo
// puede abrirse desde un clic; JARVIS no puede encenderla a escondidas.
let stream: MediaStream | null = null
let video: HTMLVideoElement | null = null

export async function startScreenShare(): Promise<void> {
  stopScreenShare()
  const s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false })
  const el = document.createElement('video')
  el.autoplay = true
  el.playsInline = true
  el.muted = true
  el.srcObject = s
  await el.play()
  stream = s
  video = el
  s.getVideoTracks()[0]?.addEventListener('ended', () => stopScreenShare(), { once: true })
}

export function stopScreenShare(): void {
  stream?.getTracks().forEach((t) => t.stop())
  if (video) {
    video.pause()
    video.srcObject = null
  }
  stream = null
  video = null
}

export function screenLive(): boolean {
  return Boolean(stream?.active && video?.videoWidth)
}

export function grabScreen(): { data: string; mimeType: string } {
  if (!screenLive() || !video) throw new Error('La pantalla no está compartida.')
  const maxW = 1536
  const scale = Math.min(1, maxW / video.videoWidth)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No se pudo preparar la captura.')
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
  const url = canvas.toDataURL('image/jpeg', 0.78)
  return { data: url.slice(url.indexOf(',') + 1), mimeType: 'image/jpeg' }
}
