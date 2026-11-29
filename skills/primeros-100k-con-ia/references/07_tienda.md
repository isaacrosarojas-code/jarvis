# Paso 7. Tienda (Kachin-Go u otra)

**Preguntas al inicio (obligatorias):**
1. ¿Una tienda por idioma? ¿Con qué moneda cada una?
2. ¿Planes? (uno solo o básico + completo, con precios)
3. ¿Agregados en el pago (order bumps) y ofertas después de pagar (upsells)? Nombre, precio y archivo de cada uno.

## Kachin-Go

- Panel **kachin-go.com/panel** → "Crear tienda con IA" (5 pasos). Origen: **"Usar mi propia página HTML (tal cual)"**, con un .zip de la carpeta del idioma (`index.html`, `privacidad.html`, `terminos.html` e `img/`), de menos de 10 MB.
- Cobro: un plan o "Varios planes". Cada botón de la página lleva `data-plan` con el nombre del plan: conéctalos.
- Order bumps: marca **"Mostrar en el checkout"**. Upsells con nombre y precio. Nada de marcas protegidas.
- **Entrega:** cada producto, bono, bump y upsell necesita su archivo o enlace. **Si queda "Sin archivo", NO se manda tráfico**: avisa al usuario.
- Kachin-Go pone el píxel de Meta: comprueba en el Administrador de eventos de Meta que llegan PageView, InitiateCheckout y Purchase (haz una visita de prueba; la compra de prueba la hace el usuario si quiere).

## Otra plataforma (Hotmart, Shopify, Gumroad, enlace de pago…)

- Publica la página en Cloudflare Pages o Netlify (gratis y con uso comercial) o en el hosting del usuario. Vercel gratis no permite uso comercial.
- `url_pago` de `datos.json` = el enlace de pago de cada plan.
- El evento `Purchase` lo manda la plataforma de pago (no la página de venta). Para no perder el origen de cada venta, pasa las UTM al enlace de pago si la plataforma lo acepta.

## Antes de mandar tráfico (lista)

- [ ] La página abre en el celular en menos de 3 s.
- [ ] Todos los botones llevan al pago correcto.
- [ ] Cada cosa que se vende tiene su archivo de entrega.
- [ ] El píxel registra la visita.
- [ ] Moneda y precio correctos en cada idioma.
- [ ] Los enlaces de privacidad y términos abren (Meta revisa la página de destino).

## Entrega

Tabla: idioma · dirección · planes · archivos de entrega OK · píxel OK. Anota todo en la ficha del producto.

**Pregunta al final:** ¿la apruebas para lanzar?
