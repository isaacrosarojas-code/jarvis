# Paso 9. Revisión cada 2 días (analizar y optimizar)

**Preguntas al inicio:** ninguna obligatoria. Si el usuario pide algo especial (un producto, una fecha), pregúntalo.
**Preguntas al final:** los cambios propuestos, una vez y con opciones.

## Cada cuánto

- **Revisión completa cada 2 días.**
- **Los tests duran 2 días** y se deciden en la revisión de ese día.
- El presupuesto de cada campaña se cambia como mucho **una vez cada 3–4 días**. Si tuvo un cambio hace menos, en esta revisión solo se mira.

## Meta del negocio

ROAS de la cuenta (ingresos ÷ gasto) **≥ 2 en 7 y 14 días**, medido en el panel de ventas (Utmify u otro). El tope diario está en `configuracion.md`. Empate: ROAS ≈ 1,15–1,2 (por comisiones).

## Orden del análisis: campañas → conjuntos → anuncios

**Ventanas:**
- Últimos 2–3 días, día por día (hoy va incompleto: dilo).
- 7 días y 14 días.
- **Historia, SIEMPRE antes de bajar o apagar algo:** por meses y quincenas (del 1 al 15, del 16 a fin de mes y el mes completo) de los últimos 2–3 meses.

### Leer Utmify (fuente de verdad de las ventas)

Panel: `app.utmify.com.br/dashboards/<código>/campanhas/?level=campaign|adset|ad&dateOption=custom&customDateFrom=DD/MM/AAAA%2000:00&customDateTo=DD/MM/AAAA%2023:59` (navegador de trabajo; si pide sesión, entra el usuario).

Con `scripts/utmify_leer.js` (pégalo con `javascript_tool` en la pestaña de Utmify):
1. `__U.configurar('<código>')`
2. Sin esperar: `__U.leerVarios([['campaign','3d','<desde>','<hasta>'], ['campaign','7d',…], ['campaign','14d',…], ['adset','7d',…], ['ad','7d',…], …])`
3. `__U.estado()` hasta que diga "listo" (unos 7 s por tabla).
4. `__U.texto('campaign_7d', 0)`, luego `15`, `30`… (las respuestas largas se cortan: siempre en trozos).

- Cada fila trae el **id de Meta** (los últimos 6 dígitos en el texto, completo en `__U.datos`): úsalo para separar anuncios con el mismo nombre y para buscarlos en Meta.
- La tabla muestra máximo 100 filas, ordenadas por ventas. El lector reconoce columnas en español, portugués e inglés; si no encuentra la de ventas, gasto o ingresos, da un error con las columnas que ve.
- **Si el total dice 0 ventas y Meta muestra compras, NO decidas nada:** revisa a mano en Utmify (puede ser otra fecha, otro panel o un cambio de la página).
- El estado de conjuntos y anuncios en Utmify es el suyo propio, no el de la campaña: el estado real se mira en Meta.
- Nunca imprimas la dirección completa de la página ni la sección de ventas con correos de compradores.

**Sin Utmify:** usa compras y ROAS de Meta (columnas "Compras" y "ROAS de compras") y di siempre que Meta puede contar menos ventas de las reales.

### Leer Meta (frecuencia, CTR, presupuestos y estado real)

Navegador de Meta. Vista de anuncios con columnas en la dirección: `columns=name,delivery,ad_id,adset_name,spend,frequency,ctr` (sin `columns`, la tabla muestra los interruptores).

Filtros por dirección (la tabla solo muestra ~8 filas: filtra para que quepa lo que buscas):
- Anuncios activos: `filter_set=ADGROUP_DELIVERY_STATUS-STRING_SET%1EIN%1E["active"]`
- Por nombre de campaña: `filter_set=SEARCH_BY_CAMPAIGN_GROUP_NAME-STRING_SET%1ECONTAINS_ALL%1E["texto"]`
- Por nombre de anuncio: `filter_set=SEARCH_BY_ADGROUP_NAME-STRING_SET%1ECONTAINS_ALL%1E["texto"]`
- Por ids de anuncio: `filter_set=SEARCH_BY_ADGROUP_IDS-STRING_SET%1EANY%1E["id1","id2"]`
- Solo los conjuntos o anuncios de unas campañas: `selected_campaign_ids=id1,id2` (o `selected_adset_ids=`)
- Fechas: `date=AAAA-MM-DD_AAAA-MM-DD`

Si un filtro deja de funcionar (Meta cambia sus direcciones), usa el buscador de la página y anótalo en `aprendizajes.md`.

## Reglas de presupuesto (mandan sobre cualquier otra)

1. **Subir** presupuesto (+20–30 %) solo a lo que gana bien: ROAS por encima de **1,70–2** en el panel de ventas.
2. **Por debajo** de eso: se **mantiene** el presupuesto.
3. **Si venía vendiendo bien y en los últimos 3–5 días dejó de vender: se BAJA el presupuesto 20–30 %. NO se apaga.**
4. **A los 2 días de bajarlo:** si se recupera → se mantiene; si no vende o no se recupera → mira su historia por quincenas y propón apagarlo o mantenerlo (decide el usuario).
5. **Solo se apaga lo que NUNCA fue ganador**: nunca tuvo ventas con ROAS ≥ 1,5 en ninguna quincena o mes, y ya gastó **al menos 2 veces el precio del producto** sin vender. **Un ganador histórico nunca se apaga mirando solo 7 días.**
6. Dentro de un conjunto ganador, los anuncios que nunca vendieron se apagan y queda el que vende.
7. **Tests (2 días) — excepción a la regla 5:** en un test nuevo no se espera el gasto mínimo: al terminar el día 2 ganan los que tienen ventas y ROAS ≥ 1,5 (siguen y pasan a escalar, paso 10); los que no vendieron nada se apagan; si un idioma entero no vendió, se apaga ese idioma. Si el test casi no gastó (Meta no lo entregó), dilo y pregunta si darle 1 día más.
8. Nunca apagues por "0 ventas en Meta" sin mirar el panel de ventas.
9. **Cansancio:** frecuencia > 3–3,5 en 7 días + el CTR cae 20 % → ganchos nuevos (mismo cuerpo, primeros 3 s nuevos). El ganador no se apaga.
10. Pagos iniciados sin ventas → mira pedidos rechazados y pendientes en el panel (tarjetas rechazadas, moneda, medios de pago).

**Dónde se rompe el embudo:** CTR bajo → el anuncio (gancho de 0–3 s). Clics sin visitas a la página → la página tarda. Visitas sin pagos iniciados → la página no convence. Pagos iniciados sin compras → el pago (moneda, métodos, confianza).

## Informe (tabla corta)

1. Fuente y fecha ("Utmify, revisado hoy a las 21:50; hoy va incompleto").
2. Cuenta: ventas · gasto · ingresos · ROAS en 2–3 d, 7 d y 14 d.
3. Campañas → conjuntos → anuncios (ventas · ROAS · gasto en cada ventana + frecuencia de Meta).
4. Qué se **sube**, se **mantiene**, se **baja** o se **apaga**, y por qué (con la regla que aplica).
5. Campañas que quedan activas y gasto aproximado por día (contra el tope).

Con el OK: haces los cambios en Meta, los confirmas con captura y los anotas con fecha en `anuncios.md` (qué, de cuánto a cuánto, por qué).
