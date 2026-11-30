/**
 * Modo ligero de la cara de JARVIS: en una computadora sencilla (4 hilos o menos, 4 GB de memoria o menos) o en una
 * laptop que va con batería, las animaciones van a 30 cuadros y sin los desenfoques de cristal, que son lo que más
 * gasta la tarjeta. Nadie lo elige: se mira solo al abrir y cada vez que se enchufa o se desenchufa la laptop.
 * Pone `ligero` en <html> para el CSS; el núcleo (`Nucleo.tsx`) lo lee con `esLigero()`.
 */
let ligero = false
let enBateria = false

const sencilla = () => {
  const n = navigator as Navigator & { deviceMemory?: number }
  return (navigator.hardwareConcurrency || 8) <= 4 || (typeof n.deviceMemory === 'number' && n.deviceMemory <= 4)
}

function aplicar() {
  ligero = sencilla() || enBateria
  document.documentElement.classList.toggle('ligero', ligero)
}

export const esLigero = () => ligero

/** Empieza a mirar el equipo y la batería. */
export function vigilarEquipo() {
  aplicar()
  type Bateria = EventTarget & { charging: boolean }
  const n = navigator as Navigator & { getBattery?: () => Promise<Bateria> }
  n.getBattery?.().then((b) => {
    const mirar = () => { enBateria = !b.charging; aplicar() }
    mirar()
    b.addEventListener('chargingchange', mirar)
  }).catch(() => {})
}
