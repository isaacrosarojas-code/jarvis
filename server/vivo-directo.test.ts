import assert from 'node:assert/strict'
import test from 'node:test'
import { eventosDe, leerDirecto, probarLlave, type AbrirSocket } from './vivo-directo.ts'
import type { LectorVivo } from './vivo.ts'

/** Un WebSocket de mentira: las pruebas mandan los mensajes y los cierres. */
function socketFalso() {
  type Falso = { onopen: Escucha; onmessage: Escucha; onclose: Escucha; onerror: Escucha; close(c?: number): void; cerrado?: number }
  type Escucha = ((e: never) => void) | null
  const abiertos: { url: string; s: Falso }[] = []
  const abrir: AbrirSocket = (url) => {
    const s: Falso = { onopen: null, onmessage: null, onclose: null, onerror: null, close(c?: number) { s.cerrado = c ?? 1000 } }
    abiertos.push({ url, s })
    return s as unknown as WebSocket
  }
  return { abrir, abiertos }
}

test('vivo-directo: entiende comentarios, entradas, regalos, likes y espectadores, con los nombres de TikTok o cortos', () => {
  const msg = JSON.stringify({
    messages: [
      { type: 'WebcastChatMessage', data: { user: { uniqueId: 'ana_23', nickname: 'Ana' }, comment: '¿Cuánto cuesta?' } },
      { type: 'member', data: { user: { uniqueId: 'luis' } } },
      { type: 'WebcastGiftMessage', data: { user: { nickname: 'toni_44' }, repeatCount: '5', repeatEnd: 1, giftDetails: { giftName: 'Rosa', diamondCount: 1, giftType: 1 } } },
      { type: 'WebcastLikeMessage', data: { user: { nickname: 'Ana' }, likeCount: 12, totalLikeCount: '340' } },
      { type: 'WebcastRoomUserSeqMessage', json: JSON.stringify({ viewerCount: '27' }) },
      { type: 'WebcastControlMessage', data: { action: 3 } },
      { type: 'algo-raro', data: {} }
    ]
  })
  assert.deepEqual(eventosDe(msg), [
    { tipo: 'comentario', usuario: 'Ana', texto: '¿Cuánto cuesta?' },
    { tipo: 'entra', usuario: 'luis' },
    { tipo: 'regalo', regalo: { usuario: 'toni_44', regalo: 'Rosa', cantidad: 5, diamantes: 1 } },
    { tipo: 'likes', usuario: 'Ana', cantidad: 12, total: 340 },
    { tipo: 'espectadores', cantidad: 27 },
    { tipo: 'alAire', si: false }
  ])
  assert.deepEqual(eventosDe('no es json'), [])
})

test('vivo-directo: de una racha de rosas solo cuenta el aviso final; un regalo sin racha cuenta siempre', () => {
  const gift = (repeatEnd: number, giftType: number) => JSON.stringify({ messages: [{ type: 'WebcastGiftMessage', data: { user: { nickname: 'x' }, repeatCount: 3, repeatEnd, giftDetails: { giftName: 'Rosa', diamondCount: 1, giftType } } }] })
  assert.deepEqual(eventosDe(gift(0, 1)), [])
  assert.equal(eventosDe(gift(1, 1)).length, 1)
  assert.equal(eventosDe(gift(0, 2)).length, 1)
})

test('vivo-directo: lee, vuelve a intentar si no transmite y se rinde con una llave mala', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { abrir, abiertos } = socketFalso()
  const visto: string[] = []
  const al: LectorVivo = {
    comentario: (u, x) => visto.push(`c:${u}:${x}`),
    entra: (u) => visto.push(`e:${u}`),
    alAire: (si) => visto.push(`aire:${si}`),
    falla: (por) => visto.push(`falla:${por}`),
    regalo: (r) => visto.push(`r:${r.usuario}:${r.regalo}x${r.cantidad}`)
  }
  const parar = await leerDirecto('@mi.cuenta', 'llave-123', al, abrir)
  assert.equal(abiertos.length, 1)
  assert.match(abiertos[0].url, /^wss:\/\/ws\.eulerstream\.com\?uniqueId=mi\.cuenta&apiKey=llave-123$/)
  abiertos[0].s.onopen!({} as never)
  abiertos[0].s.onmessage!({ data: JSON.stringify({ messages: [{ type: 'chat', data: { user: { nickname: 'Ana' }, comment: 'hola' } }] }) } as never)
  // No transmite: avisa y vuelve en un minuto.
  abiertos[0].s.onclose!({ code: 4404 } as never)
  assert.equal(abiertos.length, 1)
  t.mock.timers.tick(60_000)
  assert.equal(abiertos.length, 2)
  abiertos[1].s.onclose!({ code: 4401 } as never)
  t.mock.timers.tick(600_000)
  assert.equal(abiertos.length, 2)
  assert.deepEqual(visto, ['aire:true', 'c:Ana:hola', 'aire:false', 'falla:Euler Stream no aceptó tu llave: revísala en Opciones → Integraciones.'])
  parar()
})

test('vivo-directo: al parar cierra y no vuelve a abrir', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { abrir, abiertos } = socketFalso()
  const al: LectorVivo = { comentario() {}, entra() {}, alAire() {}, falla() {} }
  const parar = await leerDirecto('cuenta', 'k', al, abrir)
  parar()
  assert.equal(abiertos[0].s.cerrado, 1000)
  abiertos[0].s.onclose?.({ code: 1000 } as never)
  t.mock.timers.tick(600_000)
  assert.equal(abiertos.length, 1)
})

test('vivo-directo: probar una llave', async () => {
  const mala = socketFalso()
  const p1 = probarLlave('mala', mala.abrir)
  mala.abiertos[0].s.onclose!({ code: 4401 } as never)
  await assert.rejects(p1, /no aceptó/)
  const buena = socketFalso()
  const p2 = probarLlave('buena', buena.abrir)
  buena.abiertos[0].s.onclose!({ code: 4404 } as never)
  await p2
})
