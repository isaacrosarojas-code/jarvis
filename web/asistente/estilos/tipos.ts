export type IdEstilo =
  | 'clasico' | 'sol' | 'agujero' | 'nebulosa' | 'galaxia' | 'planeta'
  | 'plasma' | 'metal' | 'cristal' | 'burbuja' | 'fuego' | 'aurora' | 'tormenta'

export type Estilo = {
  id: IdEstilo
  nombre: string
  descripcion: string
  /** El cuerpo del sombreador (sin la cabecera de glsl.ts). «clasico» no tiene: es la escena 3D de siempre. */
  frag?: string
  /** Cuánto del reactor HUD se dibuja encima: el completo (clásico) o solo marcas finas, ondas y chispas. */
  hud?: 'completo' | 'suave'
}
