# Tus Primeros 100K con IA

Skill para Claude que vende productos digitales con anuncios de Meta, de principio a fin y paso a paso:
producto → competencia en la Biblioteca de anuncios → página de ventas → videos e imágenes con IA → tienda → test de 2 días → revisión cada 2 días → escalar.
En cada paso Claude pregunta antes de trabajar y espera tu "sigue".

## Qué necesitas

- Claude con skills y la extensión **Claude in Chrome** (para Meta, Utmify, Gemini y tu tienda).
- Claude de escritorio con una **carpeta de tu PC conectada** (ahí se guarda la memoria de tu negocio).
- Cuenta publicitaria de Meta con permiso de publicar.
- Recomendado: Kachin-Go (tienda), Utmify (ventas reales), Gemini o Flow (videos e imágenes de IA).

## Qué cuesta / qué activar

| Qué | Para qué | Costo |
|---|---|---|
| Claude (plan con skills y ejecución de código activada) | Todo el proceso | Plan de pago de Claude |
| Claude in Chrome | Usar Meta, Utmify, Gemini y tu tienda | Gratis |
| Meta Ads | Los anuncios | Tu presupuesto diario (tú lo eliges; el skill nunca paga nada) |
| Gemini (videos) | Tomas de la presentadora y de manos | Suele pedir plan de pago; ~4–5 videos por día |
| Google Flow (opcional) | Más tomas | Créditos |
| Utmify (recomendado) | Ventas reales por anuncio | Plan de Utmify. Sin él, se usan los datos de Meta |
| Kachin-Go (recomendado) | Tienda y cobro | Según Kachin-Go. También sirve Hotmart u otra |
| ElevenLabs (opcional) | Otra voz | Plan con licencia comercial |

**Tiempo:** el primer producto toma unos 4–7 días (las tomas de IA tienen límite diario). Los siguientes, menos.

## Instalar

1. En Claude: Configuración → Capacidades → Skills → **Subir skill** → elige `primeros-100k-con-ia.zip`.
2. Abre un chat nuevo y escribe: **"Quiero vender un producto digital"**.
3. La primera vez, Claude te hace la configuración guiada (unos 10 minutos).

**Si ya tienes JARVIS** (asistente de escritorio del autor, opcional; si no sabes qué es, no lo necesitas): al usarlo, Claude detecta tu JARVIS, usa su cerebro y se copia a `Documentos\jarvis\skills_para_claude\`.

## Actualizar

Sube el nuevo `.zip` en el mismo lugar (reemplaza la versión anterior). Tu configuración y tu memoria no se tocan: viven en tu carpeta, no en el skill. Mira `CHANGELOG.md` para saber qué cambió.

## Contenido

- `SKILL.md`: cómo trabaja Claude (los pasos y las reglas).
- `references/`: la guía de cada paso.
- `scripts/`: programas (página, imágenes, video, Biblioteca, Utmify). Prueba todo con `bash scripts/probar_todo.sh`.
- `assets/`: plantillas y la letra Montserrat (licencia OFL).

## Importante

- Claude nunca paga, nunca escribe datos de tarjeta ni contraseñas, y no publica ni cambia presupuestos sin tu OK.
- Nada inventado: sin testimonios, ventas ni urgencia falsa.
- Los resultados dependen de tu producto, tu oferta y tu presupuesto: el skill no garantiza ventas.
