import { useEffect, useState } from 'react'
import { alCambiarAsistente, nombreAsistente } from './trato'

/** El nombre del asistente («JARVIS» o el que le puso el usuario), y se actualiza solo al cambiarlo. */
export function useNombreAsistente() {
  const [n, setN] = useState(nombreAsistente())
  useEffect(() => alCambiarAsistente(setN), [])
  return n
}
