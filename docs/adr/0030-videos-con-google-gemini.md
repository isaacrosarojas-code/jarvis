# Videos con Google Gemini, en la misma fila que Flow

Fecha: 2026-12-23

## Contexto

El piloto se quedaba sin videos: con una cuenta de Google, los créditos de Flow dan para cinco clips al día y Google Vids
se acaba hasta el día 1. La misma cuenta tiene «Crear vídeo» en la página de Gemini, con su propio uso, y no se usaba.

Se probó el 23 de diciembre de 2026 con una cuenta de Google AI Pro, con un cuadro hecho con ChatGPT:

- Un clip vertical salió en menos de un minuto, de 10 s, en 720×1280, con su voz en español y la boca a su ritmo. Empieza
  justo en la imagen y el personaje no cambia.
- Gastó un 7 % del uso de esas horas y nada que se note del de la semana. Lo dice su página «Límites de uso» (`/usage`). El
  de ahora vuelve cada 5 horas (ayuda de Google, artículo 16275805).
- Cuando está lleno contesta «I'm experiencing unusually high traffic right now generating videos and am at full
  capacity», y no gasta.

## Decisión

- **Un modelo más de `generar_video`** («Google Gemini», `MODELO_GEMINI`), con las mismas cuentas, la misma fila y el mismo
  ritmo que Flow, como Vids (ADR 0027). `server/flow/gemini.ts` maneja la página.
- **Se lee el uso antes y después de cada video**, y de ahí sale lo que gasta un clip en esa cuenta (`porClip`) y para
  cuántos alcanza. Sin uso, la cuenta descansa de Gemini hasta la hora que dice la página.
- **El piloto y la skill lo prefieren** a Flow, Vids y Kie: no cuesta y es el que mejor respeta el primer cuadro.
- **Se busca por el nombre de los iconos** (`fonticon`) y las etiquetas propias de la página, que no cambian con el idioma.
- «Uso adicional», que cobra, no se toca nunca.
- Se quitan los personajes que hablaban por código (`habla.py`, 2.0.85): los videos los hacen las IAs de video.

## Consecuencias

- Cada clip deja una conversación en el historial de Gemini de la cuenta.
- Una cuenta sin «Crear vídeo» (depende del plan y del país) no se vuelve a probar hasta el día siguiente.
- Sin comprobar: lo que gasta un clip en una cuenta gratis, y el texto exacto del aviso al acabarse el uso.
