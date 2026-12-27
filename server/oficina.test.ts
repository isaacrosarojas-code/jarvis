import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { EQUIPO } from '../shared/oficina.ts'
import { CONFIG_POR_DEFECTO, type TurnoPiloto, type VistaPiloto } from '../shared/piloto.ts'
import type { CalendarioRed, CuentaEnFlow } from '../shared/types.ts'
import type { EventoCharla } from '../shared/oficina.ts'
import { avanceDe, type FuentesOficina, horaDicha, informes, oficina } from './oficina.ts'
import { memoriaDeEquipo, mismaNota } from './oficina-memoria.ts'
import { dossier, LectorDeCharla } from './oficina-saber.ts'

const AHORA = new Date(2026, 11, 23, 15, 0).getTime()
const vista = (o: Partial<VistaPiloto> = {}): VistaPiloto => ({
  config: { ...CONFIG_POR_DEFECTO, auto: { ...CONFIG_POR_DEFECTO.auto, encendido: true, tope: 3 } },
  ultimos: [], estilos: [], material: { carpeta: '', archivos: [] }, hoy: { hechos: 1, horas: ['18:00'], conectada: true }, ...o
})
const turno = (o: Partial<TurnoPiloto>): TurnoPiloto => ({ id: 'a', modo: 'auto', fecha: '2026-12-23', cardId: 'vende-tu-app', gancho: '', tema: 'Vender de noche', sesion: 's1', estado: 'haciendo', creado: AHORA - 3_600_000, ...o })
const cuenta: CuentaEnFlow = { correo: 'a@b.c', deLaVoz: true, generando: false, hoy: { videos: 0, creditos: 0 }, saldo: { creditos: 20, leido: AHORA }, gemini: { usado: 30, porClip: 7, video: true, leido: AHORA } }

function montar(t: { after(f: () => void): void }, o: { turnos?: TurnoPiloto[]; vista?: VistaPiloto; cuentas?: CuentaEnFlow[]; trabajando?: boolean; calendario?: CalendarioRed[]; falla?: string; contesta?: string; tendencias?: VistaPiloto['tendencias'] } = {}) {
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
    redactar: async (pedido) => { hecho.push(...(pedido.includes('PREGUNTA') ? [`preguntó ${pedido.length}`] : [])); return JSON.stringify({ respuesta: o.contesta ?? '' }) },
    buscar: async () => void hecho.push('buscar'),
    memoria: memoriaDeEquipo(join(carpeta, 'oficina'), () => AHORA),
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
  assert.equal(de('investiga').pide, undefined)
})

test('Mi equipo: el guion por aprobar se enseña entero, y lo que falta lo pide quien lo necesita', (t) => {
  const { carpeta, de, f } = montar(t, { turnos: [turno({ aprobar: 'espera', guionDesde: AHORA - 1000 })], cuentas: [], falla: 'La cuenta de investigación de TikTok no tiene sesión: entra con el código QR.' })
  writeFileSync(join(carpeta, 'guion.md'), 'Lu: Hola.')
  const g = de('guiones').pide
  assert.ok(g?.tipo === 'guion' && g.guion === 'Lu: Hola.' && g.turno === 'a' && g.hasta === AHORA - 1000 + 2 * 3_600_000)
  assert.match(de('imagenes').dice, /Espero tu sí/)
  // Le falta la cuenta de buscar, pero tiene qué contar: pide ayuda sin decir que la tuya está desconectada.
  assert.equal(de('investiga').estado, 'listo')
  assert.match(de('investiga').dice, /la tuya que publica está bien/)
  assert.match(de('video').dice, /hace falta otra cuenta de Google/)
  assert.match(de('coordina').dice, /Necesitamos 3 cosas de ti: Tadeo, entrar a TikTok; Renata, tu sí al guion; Noa, otra cuenta de Google/)
  assert.equal(informes(f).length, 8)
})

test('Mi equipo: al hablarles, un video se propone, un pendiente se apunta y tu sí aprueba el guion', async (t) => {
  const video = montar(t, { contesta: '[Renata] Me gusta. Confírmalo con el botón.\n@@ {"hacer":[{"que":"video","detalle":"Regalos digitales de última hora"}]}' })
  assert.deepEqual(await oficina(video.f).decir('haz un video de regalos', undefined, []), { agente: 'guiones', dice: 'Me gusta. Confírmalo con el botón.', propone: { tipo: 'video', tema: 'Regalos digitales de última hora' } })
  // Gasta: no se hace sin tu clic.
  assert.deepEqual(video.hecho, [])

  const pend = montar(t, { contesta: '[Abril] Listo, te aviso.\n@@ {"hacer":[{"que":"pendiente","detalle":"el viernes a las 9 renovar el dominio"}]}' })
  await oficina(pend.f).decir('recuérdame…', undefined, [])
  assert.deepEqual(pend.hecho, ['pendiente el viernes a las 9 renovar el dominio'])

  const si = montar(t, { turnos: [turno({ aprobar: 'espera', guionDesde: AHORA })], contesta: '[Renata] Vamos con ese.\n@@ {"hacer":[{"que":"aprobar_guion"}]}' })
  writeFileSync(join(si.carpeta, 'guion.md'), 'Lu: Hola.')
  assert.equal((await oficina(si.f).decir('dale', 'guiones', [])).hecho, 'Guion aprobado')
  assert.deepEqual(si.hecho, ['guion a true'])

  // Sin guion que aprobar, un «sí» suelto no aprueba nada; sin decir quién habla, contesta a quien tenías delante.
  const nada = montar(t, { contesta: 'Claro que sí.\n@@ {"hacer":[{"que":"aprobar_guion"},{"que":"borrar_todo"}]}' })
  assert.deepEqual(await oficina(nada.f).decir('sí', 'mide', []), { agente: 'mide', dice: 'Claro que sí.' })
  await assert.rejects(oficina(montar(t).f).decir('hola', undefined, []), /No te entendí/)
})

test('Mi equipo: lo que decides queda apuntado una vez, y el siguiente lo sabe', async (t) => {
  const x = montar(t, { contesta: '[Iker] Hecho, sin música desde hoy.\n@@ {"notas":[{"de":"Iker","tipo":"orden","texto":"Los videos van sin música"}]}' })
  const o = oficina(x.f)
  const frases: string[] = []
  const fin = await o.conversar('Iker, los videos sin música', undefined, [], (e) => void frases.push(`${e.agente}: ${e.texto}`))
  assert.deepEqual(frases, ['edita: Hecho, sin música desde hoy.'])
  assert.deepEqual(fin.notas?.map((n) => [n.de, n.tipo, n.texto]), [['edita', 'orden', 'Los videos van sin música']])
  // Repetida no se apunta dos veces.
  assert.equal((await o.conversar('sin música, ¿no?', 'edita', [], () => {})).notas, undefined)
  assert.equal(o.vista().notas.length, 1)
  // Otra JARVIS que abre después la lee del disco, y va a los guiones.
  assert.deepEqual(memoriaDeEquipo(join(x.carpeta, 'oficina')).ordenes(), ['Los videos van sin música'])
  assert.ok(mismaNota('Los videos van sin música', 'los videos, sin música') && !mismaNota('Los videos van sin música', 'Los videos salen a las seis'))
})

test('Mi equipo: quien va a averiguar algo levanta la mano al volver, y la baja cuando le preguntas', async (t) => {
  const x = montar(t, { contesta: '[Tadeo] Voy a mirar ahora mismo.\n@@ {"hacer":[{"que":"buscar_tiktok"}]}' })
  const o = oficina(x.f)
  assert.match((await o.decir('Tadeo, revisa otra vez', undefined, [])).hecho!, /Tadeo está mirando/)
  await new Promise((r) => setTimeout(r, 0))
  assert.deepEqual(x.hecho, ['buscar'])
  const de = () => o.vista().informes.find((i) => i.agente === 'investiga')!
  assert.match(de().novedad!, /Ya terminé/)
  x.f.redactar = async () => JSON.stringify({ respuesta: '[Tadeo] Mira, esto encontré.' })
  await o.decir('¿Qué encontraste, Tadeo?', undefined, [])
  assert.equal(de().novedad, undefined)
})

test('Mi equipo: cada frase sale completa y con quien la dice, llegue como llegue', () => {
  const entero = '[Abril] ¡Hola! Hoy salen tres. El primero, a las 6.\n[Leo] Sí. Y ayer tuvimos 1.200 vistas; vamos bien…\n@@ {"notas":[{"de":"Leo","tipo":"idea","texto":"Repetir el dilema"}]}'
  const leer = (trozos: string[]) => {
    const van: string[] = []
    const l = new LectorDeCharla('mide', (e: Extract<EventoCharla, { t: 'frase' }>) => void van.push(`${e.agente}: ${e.texto}`))
    for (const x of trozos) l.oir(x)
    return { van, fin: l.fin() }
  }
  const esperado = ['coordina: ¡Hola! Hoy salen tres.', 'coordina: El primero, a las 6.', 'mide: Sí. Y ayer tuvimos 1.200 vistas; vamos bien…']
  for (const trozos of [[entero], [...entero], entero.match(/.{1,7}/gs)!]) {
    const { van, fin } = leer(trozos)
    assert.deepEqual(van, esperado)
    assert.equal(fin.notas[0].texto, 'Repetir el dilema')
  }
  // Unas órdenes rotas no se llevan lo dicho.
  assert.deepEqual(leer(['Va.\n@@ {mal']).fin.hacer, [])
})

test('Mi equipo: saben lo que JARVIS sabe, con sus números', (t) => {
  const medido = turno({ id: 'm', estado: 'programado', usado: { gancho: 'El cuaderno de la abuela' }, angulo: 'Novela con vuelta', metricas: { url: 'u', vistas: 512, likes: 20, comentarios: 3, compartidos: 1, guardados: 2, publicado: AHORA - 86_400_000, leido: AHORA } })
  const { f } = montar(t, { turnos: [medido], falla: 'no tiene sesión' })
  const { vista: v, turnos, estudio } = f.piloto()
  const d = dossier({ ahora: AHORA, usuario: 'Ana', vista: { ...v, tendencias: { t: AHORA, videos: [{ titulo: 'La gata que cobraba', canal: 'x', vistas: 399_000, url: 'u', de: 'historia' }] } }, turnos, estudio, informes: informes(f), calendario: [], pendientes: [], redes: [{ red: 'TikTok', cuenta: '@la.mia' }], notas: [{ id: '1', t: AHORA, de: 'edita', tipo: 'orden', texto: 'Sin música' }], actas: [{ t: AHORA, texto: 'Decidió probar novelas.' }], negocio: '### Sus productos\nPatrones' })
  for (const que of ['Ana', '512 vistas', 'El cuaderno de la abuela', 'La gata que cobraba', '@la.mia', 'Sin música', 'Decidió probar novelas', 'Patrones', 'no tiene sesión']) assert.ok(d.includes(que), que)
})

test('Mi equipo: las horas se dicen como se hablan', () => {
  assert.deepEqual(['06:00', '11:30', '18:00', '13:05', '00:15', '21:53'].map(horaDicha), ['las 6 de la mañana', 'las 11 y media de la mañana', 'las 6 de la tarde', 'la 1 y 5 de la tarde', 'las 12 y 15 de la madrugada', 'las 9 y 53 de la noche'])
})
