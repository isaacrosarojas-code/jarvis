import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { EQUIPO } from '../shared/oficina.ts'
import { CONFIG_POR_DEFECTO, type TurnoPiloto, type VistaPiloto } from '../shared/piloto.ts'
import type { CalendarioRed, CuentaEnFlow } from '../shared/types.ts'
import { avanceDe, type FuentesOficina, horaDicha, informes, oficina } from './oficina.ts'

const AHORA = new Date(2026, 11, 23, 15, 0).getTime()
const vista = (o: Partial<VistaPiloto> = {}): VistaPiloto => ({
  config: { ...CONFIG_POR_DEFECTO, auto: { ...CONFIG_POR_DEFECTO.auto, encendido: true, tope: 3 } },
  ultimos: [], estilos: [], material: { carpeta: '', archivos: [] }, hoy: { hechos: 1, horas: ['18:00'], conectada: true }, ...o
})
const turno = (o: Partial<TurnoPiloto>): TurnoPiloto => ({ id: 'a', modo: 'auto', fecha: '2026-12-23', cardId: 'vende-tu-app', gancho: '', tema: 'Vender de noche', sesion: 's1', estado: 'haciendo', creado: AHORA - 3_600_000, ...o })
const cuenta: CuentaEnFlow = { correo: 'a@b.c', deLaVoz: true, generando: false, hoy: { videos: 0, creditos: 0 }, saldo: { creditos: 20, leido: AHORA }, gemini: { usado: 30, porClip: 7, video: true, leido: AHORA } }

function montar(t: { after(f: () => void): void }, o: { turnos?: TurnoPiloto[]; vista?: VistaPiloto; cuentas?: CuentaEnFlow[]; trabajando?: boolean; calendario?: CalendarioRed[]; falla?: string; contesta?: object } = {}) {
  const carpeta = mkdtempSync(join(tmpdir(), 'oficina-'))
  t.after(() => rmSync(carpeta, { recursive: true, force: true }))
  const hecho: string[] = []
  const f: FuentesOficina = {
    piloto: () => ({
      vista: o.vista ?? vista(), turnos: o.turnos ?? [],
      estudio: { t: AHORA - 5 * 3_600_000, videos: [{ cuenta: '@otra', url: 'https://t/1', vistas: 12_400, texto: 'Vende dormida', veces: 4.4, de: 'x' }], ...(o.falla ? { falla: o.falla } : {}) }
    }),
    hilo: () => ({ carpeta, trabajando: o.trabajando ?? true, ia: 'Claude' }),
    ia: () => 'ChatGPT',
    cuentas: () => o.cuentas ?? [cuenta],
    chatgpt: () => true,
    calendario: () => o.calendario ?? [{ red: 'tiktok', porDia: 3, dias: [{ dia: '2026-12-23', videos: [{ cuando: '2026-12-23 11:30', estado: 'programado' }, { cuando: '2026-12-23 18:00', estado: 'programado' }] }], siguiente: '' }],
    pendientes: () => [],
    guion: (id, r) => void hecho.push(`guion ${id} ${r.si} ${r.cambio ?? ''}`.trim()),
    hacerVideo: (tema) => void hecho.push(`video ${tema}`),
    aprobarGuion: (si) => void hecho.push(`aprobar ${si}`),
    apuntar: (texto) => void hecho.push(`pendiente ${texto}`),
    redactar: async () => JSON.stringify(o.contesta ?? {}),
    ahora: () => AHORA
  }
  const de = (id: string) => informes(f).find((i) => i.agente === id)!
  return { carpeta, f, de, hecho }
}

test('Mi equipo: cada uno cuenta lo que hay en la carpeta del video que se hace, y nada más', (t) => {
  const { carpeta, f, de } = montar(t, { turnos: [turno({})] })
  assert.deepEqual(informes(f).map((i) => i.agente), EQUIPO.map((a) => a.id))
  assert.equal(de('guiones').estado, 'trabajando')
  assert.deepEqual(['guiones', 'imagenes', 'video', 'publica'].map((a) => de(a).con), ['Claude', 'ChatGPT', 'Google Gemini', 'TikTok'])
  assert.match(de('imagenes').dice, /En cuanto Renata termine el guion/)

  writeFileSync(join(carpeta, 'guion.md'), '﻿Lu: ¿Quién vende a las *tres*?\nRuth: Tu tienda.\n')
  writeFileSync(join(carpeta, 'momentos.json'), '﻿' + JSON.stringify({ momentos: [{ plano: 'clip' }, { plano: 'clip' }, { plano: 'cierre' }] }))
  mkdirSync(join(carpeta, 'cuadros'))
  mkdirSync(join(carpeta, 'clips'))
  writeFileSync(join(carpeta, 'cuadros', 'esc-01.jpg'), 'x')
  // Con el BOM que deja PowerShell, igual se lee.
  assert.deepEqual([avanceDe(carpeta).escenas, avanceDe(carpeta).cuadros.length], [2, 1])
  assert.match(de('guiones').dice, /Tiene 2 frases/)
  assert.match(de('imagenes').dice, /Llevo 1 de 2 escenas dibujadas con ChatGPT/)
  writeFileSync(join(carpeta, 'cuadros', 'esc-02.jpg'), 'x')
  writeFileSync(join(carpeta, 'clips', 'esc-01.mp4'), 'x')
  assert.equal(de('imagenes').estado, 'listo')
  assert.match(de('video').dice, /Llevo 1 de 2 clips.*Me alcanza para unos 12 clips más con Gemini/)
  assert.equal(de('video').estado, 'trabajando')
  writeFileSync(join(carpeta, 'clips', 'esc-02.mp4'), 'x')
  assert.equal(de('edita').estado, 'trabajando')
  assert.match(de('publica').dice, /El siguiente sale hoy a las 6 de la tarde/)
  assert.match(de('investiga').dice, /otra, con 12.400 vistas, 4,4 veces lo normal/)
})

test('Mi equipo: el guion por aprobar se enseña entero, y lo que falta lo pide quien lo necesita', (t) => {
  const { carpeta, de, f } = montar(t, { turnos: [turno({ aprobar: 'espera', guionDesde: AHORA - 1000 })], cuentas: [], falla: 'La cuenta de investigación de TikTok no tiene sesión: entra con el código QR.' })
  writeFileSync(join(carpeta, 'guion.md'), 'Lu: Hola.')
  const g = de('guiones').pide
  assert.ok(g?.tipo === 'guion' && g.guion === 'Lu: Hola.' && g.turno === 'a' && g.hasta === AHORA - 1000 + 2 * 3_600_000)
  assert.match(de('imagenes').dice, /Espero tu sí/)
  assert.equal(de('investiga').estado, 'problema')
  assert.match(de('video').dice, /hace falta otra cuenta de Google/)
  assert.match(de('coordina').dice, /Necesitamos 3 cosas de ti: Tadeo, entrar a TikTok; Renata, tu sí al guion; Noa, otra cuenta de Google/)
  assert.equal(informes(f).length, 8)
})

test('Mi equipo: al hablarles, un video se propone, un pendiente se apunta y tu sí aprueba el guion', async (t) => {
  const video = montar(t, { contesta: { agente: 'guiones', respuesta: 'Me gusta. Confírmalo con el botón.', accion: 'video', detalle: 'Regalos digitales de última hora' } })
  assert.deepEqual(await oficina(video.f).decir('haz un video de regalos', undefined, []), { agente: 'guiones', dice: 'Me gusta. Confírmalo con el botón.', propone: { tipo: 'video', tema: 'Regalos digitales de última hora' } })
  // Gasta: no se hace sin tu clic.
  assert.deepEqual(video.hecho, [])

  const pend = montar(t, { contesta: { agente: 'coordina', respuesta: 'Listo.', accion: 'pendiente', detalle: 'el viernes a las 9 renovar el dominio' } })
  await oficina(pend.f).decir('recuérdame…', undefined, [])
  assert.deepEqual(pend.hecho, ['pendiente el viernes a las 9 renovar el dominio'])

  const si = montar(t, { turnos: [turno({ aprobar: 'espera', guionDesde: AHORA })], contesta: { agente: 'guiones', respuesta: 'Vamos.', accion: 'aprobar_guion', detalle: '' } })
  writeFileSync(join(si.carpeta, 'guion.md'), 'Lu: Hola.')
  assert.equal((await oficina(si.f).decir('dale', 'guiones', [])).hecho, 'Guion aprobado')
  assert.deepEqual(si.hecho, ['guion a true'])

  // Sin guion que aprobar, un «sí» suelto no aprueba nada; y una respuesta vacía se dice.
  const nada = montar(t, { contesta: { agente: 'x', respuesta: 'Claro.', accion: 'aprobar_guion', detalle: '' } })
  assert.deepEqual(await oficina(nada.f).decir('sí', 'mide', []), { agente: 'mide', dice: 'Claro.' })
  await assert.rejects(oficina(montar(t).f).decir('hola', undefined, []), /No te entendí/)
})

test('Mi equipo: las horas se dicen como se hablan', () => {
  assert.deepEqual(['06:00', '11:30', '18:00', '13:05', '00:15', '21:53'].map(horaDicha), ['las 6 de la mañana', 'las 11 y media de la mañana', 'las 6 de la tarde', 'la 1 y 5 de la tarde', 'las 12 y 15 de la madrugada', 'las 9 y 53 de la noche'])
})
