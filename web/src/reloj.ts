/** `1:05` o, con `fino`, `1:05.32`. */
export function reloj(s: number, fino = false) {
  s = Math.max(0, s || 0)
  const m = Math.floor(s / 60)
  const r = s - m * 60
  return fino ? `${m}:${r.toFixed(2).padStart(5, '0')}` : `${m}:${String(Math.floor(r)).padStart(2, '0')}`
}
