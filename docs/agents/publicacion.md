# Publicar una versión de JARVIS 2.0

JARVIS 2.0 no tiene servidores propios: cada versión sale en **GitHub Releases** del repo de descargas
(`ACTUALIZACIONES` en `shared/marca.ts`, público, solo con instaladores), y la app instalada se actualiza sola de ahí.

1. Sube la versión en `package.json` y escribe en `novedad.txt` lo que trae, en español sencillo.
2. Comprueba: `npm run typecheck`, `npm test` y, si tocaste `skills/`, `npm run comprobar-skills`. Si cambiaste una skill
   que también va suelta, `npm run empaquetar-skills`.
3. Sube a `main` y crea la etiqueta: `git tag v<versión> && git push --tags`. El flujo `.github/workflows/publicar.yml`
   compila en Windows, Mac (Apple Silicon e Intel) y Linux y sube todo a la Release (necesita el secreto
   `RELEASES_TOKEN`, con permiso de escribir en el repo de descargas).
4. Abre la Release y prueba la descarga en una computadora limpia.

A mano, en un sistema: `npm run compilar` deja el instalador en `dist/instalador/`, y
`gh release upload v<versión> dist/instalador/* --repo <dueño>/<repo de descargas>` lo sube.

Antes de subir, revisa que no entre nada privado: `data/`, `trabajo/`, llaves, cuentas ni datos de clientes.

## Los videos de muestra de los estilos

No van en el instalador: viven en la rama `muestras` del repo, de un solo commit que se reemplaza entero
(`shared/muestras.ts`), y la app los baja al mirarlos. Para añadir o rehacer uno: hazlo con JARVIS sobre un tema neutro,
sin la marca, la voz, la cara ni los datos de nadie; mira el video entero; déjalo en 9:16 a 540×960, CRF 28 y audio AAC
de 96 kb/s (de 1 a 4 MB), con su portada JPG; ponle versión en el nombre (`motion-graphics-2.mp4`) y su renglón en
`muestras.json`. Luego, en una carpeta aparte: `git init -b muestras`, commit y `git push -f origin muestras`.
