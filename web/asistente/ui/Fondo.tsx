import { useCallback, useState } from 'react'
import { HAY_WEBGL } from '../lib/webgl'
import { Scene } from '../scene/Scene'
import { ReactorPlano } from './ReactorPlano'
import { Orbe } from './Orbe'
import { Operaciones } from './Operaciones'
import { Hoy } from './Hoy'
import { useEstilo, ponerEstilo } from '../estilos'

/**
 * Lo que se ve en el centro: el estilo elegido (estilos/). «Clásico» es la escena 3D de siempre; los demás, el núcleo
 * realista de `Orbe`. Sin WebGL, o si el estilo no compila en esa tarjeta, vuelve al clásico (y lo deja guardado).
 */
export function Fondo() {
  const estilo = useEstilo()
  const [fallo, setFallo] = useState('')
  const alFallar = useCallback((e: string) => {
    console.warn('[jarvis] el estilo no funciona en esta computadora:', e)
    setFallo(e)
    ponerEstilo('clasico')
  }, [])
  // No usa WebGL: un lienzo 2D, funciona en cualquier computadora.
  if (estilo.hud === 'operaciones') return <Operaciones />
  if (estilo.hud === 'hoy') return <Hoy />
  if (!HAY_WEBGL) return <ReactorPlano />
  if (estilo.frag && !fallo) return <Orbe key={estilo.id} estilo={estilo} alFallar={alFallar} />
  return <Scene />
}
