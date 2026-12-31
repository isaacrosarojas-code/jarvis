import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

/**
 * El motor común de los estilos que se hacen con `momentos.json` (`skills/video-base/MOTOR.md`): lo que comparten sus
 * `hacer.py` (`skills/video-base/scripts/momentos.py`) y el `--revisa` del documental, que dice todo lo que falla de una
 * vez. Con el Python del sistema; sin él (o sin numpy y OpenCV, que pide el documental) se saltan.
 */
const REPO = join(import.meta.dirname, '..')
const BASE = join(REPO, 'skills', 'video-base', 'scripts')
const python = ['python', 'python3'].find((p) => spawnSync(p, ['--version']).status === 0)
const py = (codigo: string, cwd = REPO) => spawnSync(python!, ['-I', '-B', '-X', 'utf8', '-c', codigo], { cwd, encoding: 'utf8' })
const conNumpy = python && py('import numpy, cv2').status === 0

test('momentos.py ancla cada momento a su palabra y dice lo que falla', { skip: !python }, () => {
  const r = py(`
import json, sys
sys.path.insert(0, r"${BASE}")
from momentos import anclar, busca, normal, palabras_de
dichas = palabras_de("Tu tamal lleva cal. Sí, la de pintar paredes. Y tu tamal, feliz.")
indices, errores = anclar([{"palabra": "Tu tamal"}, {"palabra": "la de pintar"}, {"palabra": "tu tamal", "vez": 2},
                           {"palabra": "paredes"}, {"palabra": "no se dice"}], dichas, "el guion")
print(json.dumps({"normal": normal("¿Niñez, CAFÉ al 50 %?"), "busca": busca(dichas, "tu tamal", 2), "indices": indices, "errores": errores}))
`)
  assert.equal(r.status, 0, r.stderr)
  const d = JSON.parse(r.stdout)
  assert.equal(d.normal, 'ninezcafeal50%')
  assert.equal(d.busca, 10)
  assert.deepEqual(d.indices, [0, 5, 10, -1, -1])
  assert.equal(d.errores.length, 2, 'un momento fuera de orden y una palabra que no se dice')
  assert.match(d.errores[0], /momento 4 .*antes que el momento anterior/)
  assert.match(d.errores[1], /momento 5 .*no dice «no se dice»/)
})

test('voz_frases reparte lo dicho de corrido entre sus frases: por el segundo que da la voz, o por los silencios', { skip: !conNumpy }, () => {
  // «Voz» de prueba: tres frases como tres tonos, con un silencio de 0,6 s entre ellas.
  const dir = mkdtempSync(join(tmpdir(), 'jarvis-corrido-'))
  try {
    const r = py(`
import hashlib, json, sys, wave
from pathlib import Path
import numpy as np
sys.path.insert(0, r"${BASE}")
import voz_frases as v
raiz = Path(r"${dir}")
frases = [{"texto": t, "voz": "fish:x", "tono": 1.0, "ritmo": 1.0} for t in ("Probé cocinar.", "Se quemó.", "Probé cantar delante de todos.")]
dura = [0.8, 0.5, 1.6]
wav = raiz / "fuentes/voz" / ("t-" + hashlib.sha1(("fish:x|" + " ".join(f["texto"] for f in frases)).encode()).hexdigest()[:14] + ".wav")
wav.parent.mkdir(parents=True)
x = np.concatenate([np.concatenate([np.sin(np.arange(int(d * 24000)) * 0.09) * 0.4, np.zeros(int(0.6 * 24000))]) for d in dura])
with wave.open(str(wav), "wb") as w:
    w.setnchannels(1), w.setsampwidth(2), w.setframerate(24000), w.writeframes((x * 32000).astype("<i2").tobytes())
largo = lambda ds: [round(len(d["audio"]) / v.SR, 2) for d in ds]
a = v.decir(raiz, [dict(f) for f in frases])
Path(f"{wav}.palabras.json").write_text(json.dumps([["Probé", 0, .4], ["cocinar.", .4, .8], ["Se", 1.4, 1.6], ["quemó.", 1.6, 1.9], ["Probé", 2.5, 2.8], ["cantar", 2.8, 3.2], ["delante", 3.2, 3.6], ["de", 3.6, 3.7], ["todos.", 3.7, 4.1]]), encoding="utf-8")
b = v.decir(raiz, [dict(f) for f in frases])
print(json.dumps({"silencios": largo(a), "voz": largo(b), "palabras": [[w for w, _, _ in d["palabras"]] for d in b], "cantar": [round(x, 2) for x in b[2]["palabras"][1][1:]]}))
`)
    assert.equal(r.status, 0, r.stderr)
    const d = JSON.parse(r.stdout) as { silencios: number[]; voz: number[]; palabras: string[][]; cantar: number[] }
    // Los 0,6 s de cada punto se quedan en unos 0,2.
    for (const largos of [d.silencios, d.voz]) [1, 0.7, 1.66].forEach((s, k) => assert.ok(Math.abs(largos[k] - s) < 0.09, `frase ${k + 1}: ${largos[k]} s`))
    assert.deepEqual(d.palabras, [['Probé', 'cocinar.'], ['Se', 'quemó.'], ['Probé', 'cantar', 'delante', 'de', 'todos.']])
    assert.ok(Math.abs(d.cantar[0] - 0.33) < 0.08, `«cantar» cae en ${d.cantar[0]} s de su frase`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Reloj deja los segundos de cada paso en revision/tiempos.json, acabe bien o mal', { skip: !python }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'jarvis-reloj-'))
  try {
    const r = py(`
import sys
from pathlib import Path
sys.path.insert(0, r"${BASE}")
from momentos import Reloj
r = Reloj(Path("."))
r.paso("material")
r.nota("espera", "la GPU")
r.paso("render")
sys.exit("✗ falló")
`, dir)
    assert.equal(r.status, 1)
    const t = JSON.parse(readFileSync(join(dir, 'revision', 'tiempos.json'), 'utf8'))
    assert.equal(t.listo, false)
    assert.deepEqual(t.pasos.map((p: { paso: string }) => p.paso), ['material', 'render'])
    assert.equal(t.pasos[0].espera, 'la GPU')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('la portada con IA de todo estilo: recuerda con qué, y si no llega o falla va la de respaldo', { skip: !python }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'jarvis-portada-'))
  try {
    // Flow sin contestar (nadie escucha en ese puerto): el pedido es de verdad y falla al momento, sin gastar nada.
    const r = spawnSync(
      python!,
      [
        '-I',
        '-B',
        '-X',
        'utf8',
        '-c',
        `
import json, sys, time
from pathlib import Path
sys.path.insert(0, r"${BASE}")
from momentos import con_imagenes, esperar_portada, opcion, pedir_portada
raiz, dichos = Path(r"${dir}"), []
args = ["--studio", "Kore", "--imagenes", "Nano Banana 2.1"]
con = con_imagenes(raiz, opcion(args, "--imagenes"))
sin = pedir_portada(raiz, "", "El ciclo del agua", "Style.", "What.", decir=dichos.append)
p = pedir_portada(raiz, con, "El ciclo del agua.", "Style.", "What.", decir=dichos.append)
hecha = esperar_portada(raiz, p, time.time(), "la del cuadro del video", tope=60, decir=dichos.append)
print(json.dumps({"con": con, "args": args, "recordada": con_imagenes(raiz, None), "chatgpt": con_imagenes(raiz, "Codex"), "sin": sin is None,
                  "hecha": hecha is None, "dichos": dichos, "estado": json.loads((raiz / "portada" / "ia.png.json").read_text(encoding="utf-8"))}))
`,
      ],
      { encoding: 'utf8', env: { ...process.env, JARVIS_URL: 'http://127.0.0.1:9' } }
    )
    assert.equal(r.status, 0, r.stderr)
    const d = JSON.parse(r.stdout)
    assert.equal(d.con, 'Nano Banana 2.1')
    assert.deepEqual(d.args, ['--studio', 'Kore'])
    assert.equal(d.recordada, 'Nano Banana 2.1')
    assert.equal(d.chatgpt, 'chatgpt')
    assert.ok(d.sin && d.hecha)
    assert.equal(d.estado.estado, 'fallo')
    assert.match(d.dichos[0], /^portada con IA \(Flow, Nano Banana 2\.1\), de fondo/)
    assert.match(d.dichos[1], /^la portada con IA no salió \(no contesta JARVIS en .*\): va la del cuadro del video$/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('el --revisa del documental dice todo lo que falla de una vez, y ✓ cuando está bien', { skip: !conNumpy }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'jarvis-doc-'))
  try {
    mkdirSync(join(dir, 'work', 'tx'), { recursive: true })
    writeFileSync(join(dir, 'remotion.config.ts'), '')
    // Veintiuna palabras, una cada 0,4 s: 8,3 s de grabación.
    const dicho = 'Hoy tres empresas pelean por lo mismo y nadie gana nada pero yo creo que la respuesta es otra muy distinta'.split(' ')
    writeFileSync(join(dir, 'work', 'tx', 'words.json'), JSON.stringify(dicho.map((w, k) => ({ w, s: k * 0.4, e: k * 0.4 + 0.3 }))))
    const hacer = (m: unknown) => {
      writeFileSync(join(dir, 'momentos.json'), JSON.stringify(m))
      return spawnSync(python!, ['-I', '-B', '-X', 'utf8', join(REPO, 'skills', 'video-documental', 'scripts', 'hacer.py'), '--revisa'], { cwd: dir, encoding: 'utf8' })
    }
    const material = { carrera: { clip: 'mixkit:9024' }, sede: { foto: 'commons:File:Sede.jpg' } }
    const mal = hacer({
      // `sobra` no la usa nadie: no se baja ni es un error.
      material: { ...material, sobra: { foto: 'https://example.com/a.jpg' }, raro: { clip: 'https://example.com/pagina' } },
      momentos: [
        { palabra: 'Hoy', ve: ['carrera', 'raro'] },
        { palabra: 'empresas', ve: 'no-existe' },
        { palabra: 'nadie gana', ve: 'negro', grande: 'un eslogan' },
        { palabra: 'pelean', ve: 'sede' },
        { palabra: 'yo creo', ve: 'cara', forma: 'espiral' },
      ],
    })
    assert.equal(mal.status, 1)
    const errores = mal.stderr.split('\n').filter((l) => l.startsWith('  '))
    for (const esperado of [/no hay «no-existe» en `material`/, /«un eslogan»\) no se dice/, /momento 4 .*antes que el momento anterior/, /no hay forma «espiral»/,
      /material «raro»: `clip` con una URL/])
      assert.ok(errores.some((e) => esperado.test(e)), `falta ${esperado} en:\n${mal.stderr}`)
    const bien = hacer({
      material: { carrera: material.carrera, marca: { pagina: 'https://example.com/precios', marca: 'veinte' } },
      momentos: [
        { palabra: 'Hoy', ve: 'carrera' },
        { palabra: 'empresas', ve: 'marca', grande: 'empresas' },
        { palabra: 'nadie gana', ve: 'negro' },
        { palabra: 'nada pero', ve: 'cara', mega: 'yo' },
        // Una referencia puesta tal cual en `ve` es una cosa más, sin nombrarla en `material`.
        { palabra: 'la respuesta', ve: 'mixkit:4939' },
      ],
    })
    assert.equal(bien.status, 0, bien.stderr)
    assert.match(bien.stdout, /^✓ momentos\.json bien: 5 momentos/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('el --revisa de Low-Poly dice todo lo que falla de una vez, y ✓ cuando está bien', { skip: !python }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'jarvis-lowpoly-'))
  try {
    writeFileSync(join(dir, 'guion.md'), '# El ciclo del agua\n\nEl sol calienta el mar. El vapor sube y se junta en una nube. Llueve en el monte y un río lo devuelve al mar otra vez.\n')
    const hacer = (m: unknown) => {
      writeFileSync(join(dir, 'momentos.json'), JSON.stringify(m))
      return spawnSync(python!, ['-I', '-B', '-X', 'utf8', join(REPO, 'skills', 'video-low-poly', 'scripts', 'hacer.py'), '--revisa'], { cwd: dir, encoding: 'utf8' })
    }
    const mal = hacer({
      momentos: [
        { palabra: 'el mar', en: 'mar', bandera: 'Una bandera demasiado larga', entra: ['vapor'] },
        { palabra: 'se junta', en: 'cielo', entra: ['casas', 'dragon'] },
        { palabra: 'Llueve', en: 'montaña', entra: [{ tipo: 'camion', a: 'mar' }] },
        { palabra: 'no se dice', en: 'rio' },
      ],
    })
    assert.equal(mal.status, 1)
    const errores = mal.stderr.split('\n').filter((l) => l.startsWith('  '))
    for (const esperado of [/momento 1 .*su palabra va al principio/, /bandera «Una bandera demasiado larga» es larga/, /«casas» no va en «cielo»/, /no hay cosa «dragon»/,
      /«camion» no va en «montaña»/, /el camión dice `a`/, /momento 4 .*no dice «no se dice»/, /el último momento va `en: "todo"`/])
      assert.ok(errores.some((e) => esperado.test(e)), `falta ${esperado} en:\n${mal.stderr}`)
    const bien = hacer({
      formato: 'horizontal',
      momentos: [
        { palabra: 'El sol', en: 'mar', bandera: 'Evaporación', entra: ['vapor'] },
        { palabra: 'se junta', en: 'cielo', bandera: 'Condensación', entra: ['nube'] },
        { palabra: 'Llueve', en: 'montaña', bandera: 'Lluvia', entra: ['lluvia'] },
        { palabra: 'un río', en: 'río', bandera: 'Río', entra: ['rio'] },
        { palabra: 'otra vez', en: 'todo', entra: ['anillo'] },
      ],
    })
    assert.equal(bien.status, 0, bien.stderr)
    assert.match(bien.stdout, /^✓ momentos\.json bien: 5 momentos, de mar → cielo → montaña → rio → todo/)
    // Sin voz, como la referencia: cada momento en su segundo, sin palabras del guion.
    const sinVoz = hacer({ voz: false, momentos: [{ segundo: 0, en: 'mar', bandera: 'Evaporación', entra: ['vapor'] }, { segundo: 1.2, en: 'cielo', entra: ['nube'] }, { segundo: 1.0, en: 'todo' }] })
    assert.equal(sinVoz.status, 1)
    assert.match(sinVoz.stderr, /momento 3: su `segundo` \(1\) va antes que el del anterior/)
    const sinVozBien = hacer({ voz: false, momentos: [{ segundo: 0, en: 'mar', bandera: 'Evaporación', entra: ['vapor'] }, { segundo: 1.2, en: 'cielo', entra: ['nube'] }, { segundo: 6.85, en: 'todo', entra: ['anillo'] }] })
    assert.equal(sinVozBien.status, 0, sinVozBien.stderr)
    assert.match(sinVozBien.stdout, /8\.5 s sin voz/)
    // Una pieza a la medida: tiene que estar su archivo, con registrarPieza.
    const conPieza = { voz: false, momentos: [{ segundo: 0, en: 'llanura', bandera: 'Taza', entra: [{ pieza: 'taza' }] }, { segundo: 2, en: 'todo' }] }
    assert.match(hacer(conPieza).stderr, /falta piezas\/taza\.js/)
    mkdirSync(join(dir, 'piezas'))
    writeFileSync(join(dir, 'piezas', 'taza.js'), "registrarPieza('taza', { crear() { return { objeto: null } } })")
    assert.equal(hacer(conPieza).status, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('el --revisa de En este pueblo: el ejemplo pasa, y uno malo dice todo lo que falla de una vez', { skip: !python }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'jarvis-pueblo-'))
  const skill = join(REPO, 'skills', 'en-este-pueblo')
  const revisa = () => spawnSync(python!, ['-I', '-B', '-X', 'utf8', join(skill, 'scripts', 'hacer.py'), '--revisa'], { cwd: dir, encoding: 'utf8' })
  try {
    for (const f of ['guion.md', 'momentos.json']) writeFileSync(join(dir, f), readFileSync(join(skill, 'ejemplo', f), 'utf8'))
    const bien = revisa()
    assert.equal(bien.status, 0, bien.stderr)
    assert.match(bien.stdout, /^✓ bien: \d+ palabras \(~\d+ s\), 33 tomas/)
    writeFileSync(join(dir, 'guion.md'), '# X\n\nVecina: Hola a todos.\nHoy les traigo la mejor plataforma y el link está en mi perfil.\nDragon: Grrr, soy yo.\n')
    writeFileSync(join(dir, 'momentos.json'), JSON.stringify({
      elenco: { extrano: { peinado: 'cresta', extra: ['alas'] } },
      momentos: [
        { palabra: 'Hola', lugar: 'luna', camara: 'dron', quienes: ['yo:vuela'] },
        { palabra: 'Hoy les', camara: 'dron', quienes: ['marciano'], cosas: ['ovni'] },
        { palabra: 'no se dice', camara: 'dron' }
      ]
    }))
    const mal = revisa()
    assert.equal(mal.status, 1)
    for (const esperado of [/van de 40 a 175/, /abre el narrador/, /la primera frase abre con «hola»/, /la primera toma enseña lo raro/, /suena a anuncio: la app, el link/, /falta la última línea de guion\.md: «Cierre:/, /peinado «cresta» no existe/, /`extra` «alas» no existe/, /le habla a la cámara al menos dos veces/, /lugar «luna» no existe/, /acción «vuela» no existe/, /«marciano» no está en el elenco/, /cosa «ovni» no existe/,
      /no dice «no se dice»/, /no se ve nada/, /tercera toma seguida/, /todo pasa en uno o dos lugares/, /habla «dragon»/])
      assert.match(mal.stderr, esperado)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
