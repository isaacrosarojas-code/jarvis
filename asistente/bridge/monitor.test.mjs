import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aqui, esLocal, leerNetstatE, leerNetstatWindows, leerTasklist, separar } from './monitor.mjs'

test('lee las conexiones de netstat -no en Windows en español, sin las locales', () => {
  const t = `
Conexiones activas

  Proto  Dirección local          Dirección remota        Estado           PID
  TCP    127.0.0.1:8787         127.0.0.1:51234        ESTABLECIDO     4412
  TCP    192.168.1.34:51870     142.250.79.110:443     ESTABLECIDO     9320
  TCP    192.168.1.34:51871     104.18.32.7:443        TIME_WAIT       0
  TCP    [2800:200:e840:1::5]:51990  [2a03:2880:f12f:83:face:b00c:0:25de]:443  ESTABLISHED     7720
  TCP    192.168.1.34:51880     192.168.1.1:80         ESTABLECIDO     1200
`
  assert.deepEqual(leerNetstatWindows(t), [
    { pid: 9320, ip: '142.250.79.110', puerto: 443 },
    { pid: 7720, ip: '2a03:2880:f12f:83:face:b00c:0:25de', puerto: 443 },
  ])
})

test('tasklist: nombre por PID y memoria sumada por programa, con el separador de miles que sea', () => {
  const t = `"chrome.exe","9320","Console","1","350.120 K"\r\n"chrome.exe","9400","Console","1","120.000 K"\r\n"JARVIS.exe","7720","Console","1","1,512,004 K"\r\n`
  const { nombres, memoria } = leerTasklist(t)
  assert.equal(nombres.get(9320), 'chrome')
  assert.equal(memoria.get('chrome'), 470120)
  assert.equal(memoria.get('JARVIS'), 1512004)
})

test('netstat -e: los bytes de la fila «Bytes»', () => {
  const t = `Estadísticas de interfaz\r\n\r\n                           Recibidos            Enviados\r\n\r\nBytes                    1234567890      987654321\r\nPaquetes de unidifusión  1          2\r\n`
  assert.deepEqual(leerNetstatE(t), { rx: 1234567890, tx: 987654321 })
})

test('separa IP y puerto, y reconoce las IP de la casa', () => {
  assert.deepEqual(separar('[2800::1]:443'), { ip: '2800::1', puerto: 443 })
  assert.ok(esLocal('10.0.0.3') && esLocal('172.20.1.1') && esLocal('fe80::1') && !esLocal('172.40.1.1') && !esLocal('8.8.8.8'))
})

test('ubica la zona horaria de Lima', () => {
  assert.equal(aqui('America/Lima').nombre, 'LIMA')
  assert.equal(typeof aqui('Asia/Desconocida').lon, 'number')
})
