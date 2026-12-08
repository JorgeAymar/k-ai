# Diseño de K-AI (Google Stitch)

Proyecto Stitch: **K-AI · Lima fresca** (`projects/15526169947275644242`, https://stitch.withgoogle.com/projects/15526169947275644242).
Sistema de diseño: **K-AI Lima** (`assets/14311757037748999649`).

Se diseñó desde cero el 2026-12-08, tomando como referencia solo el estilo, los colores y la tipografía de un mockup de terceros (no se reutiliza su nombre, logo ni fotos; la imagen de referencia no está en el repositorio). Todo el texto de las pantallas está en español y los datos son de demostración (por ejemplo, "Lucía Demo").

## Tokens

| Token | Valor |
|---|---|
| Fondo / tarjeta / chip | `#F5F6F4` / `#FFFFFF` / `#F2F3F0` |
| Primario (lima) | `#9FD12E`, texto encima en tinta `#111411` |
| Lima suave (tarjeta principal, día elegido) | `#D8F3A2` |
| Tinta / texto tenue / divisor | `#111411` / `#6B706A` / `#E9EBE6` |
| Calorías (llama) | `#F5A623` sobre `#FFF1D6` |
| Agua / peso | `#22AEEA` / `#FF9F43` |
| Proteína / carbohidratos / grasas | `#F0645A` / `#F5B82E` / `#8B7CF6` |
| Tipografía | Inter para el texto e Inter Tight para titulares y cifras (así se implementa en la app: `font-display`); cifras de 40-48 px, peso 600, tracking apretado |
| Forma | tarjetas de 24 px sin borde ni sombra; botones y chips tipo píldora; botones de icono circulares de 44 px |
| Espaciado | margen 20 px, separación 12 px |

Principios: solo móvil; una acción principal por pantalla; botón central de escanear siempre a mano; números como protagonistas; nunca rojo por pasarse de la meta. Solo se muestran datos que la app tiene: calorías, macros, agua, peso, comidas y racha (sin pasos, pulso, ejercicio ni recompensas).

## Pantallas

Capturas en `stitch-2026-12-08/nuevo/`.

| Pantalla | Archivo | Screen id |
|---|---|---|
| Acceso | `login.png` | `019c07b6eb8640f29a40db4f6960303a` |
| Hoy | `hoy.png` | `b05848988ac04000bed168824eb51c5d` |
| Progreso | `progreso.png` | `8bec74bd0da7424db7af5bebca0cf478` |
| Detalle de comida | `comida.png` | `1711c9dbd9044fdb8638e999545dc008` |
| Escanear · Foto | `escanear-foto.png` | `3a35cc53664d41449953435e053b2a26` |
| Escanear · Texto | `escanear-texto.png` | `b440dbb0261f4d439dde37d1e12bcd0e` |
| Escanear · Audio | `escanear-audio.png` | `90c1740d82f146e1a42403d271150db0` |
| Revisar comida | `revisar.png` | `83c0ac2c72a84dc2be2de14f76fe8bff` |
| Diario | `diario.png` | `cf7a0da357134a2785d412cfb111612d` |
| Perfil | `perfil.png` | `a2116489544443aea8bd6b623e9fb4c1` |
| Onboarding (paso 4 de 6, objetivo) | `onboarding.png` | `9a9bb44950644afd8efb3cd97e864f7b` |

### Asistente nutricionista (chat)

Capturas en `stitch-2026-12-08/nuevo/` (780x1768 px, es decir 390 px a 2x). Mismo proyecto y sistema de diseño; datos de demostración.

| Pantalla | Archivo | Screen id |
|---|---|---|
| Estado vacío (saludo y 4 sugerencias) | `chat-vacio.png` | `d0f8da1770bd49e39c1a67899912bac2` |
| Conversación (foto, respuesta con lista, chips, Copiar/Regenerar) | `chat-conversacion.png` | `89d4da68290244ce8d7cc7571ef6eb50` |
| Respuesta en curso (caret y Detener) | `chat-streaming.png` | `744326d07fb44644a6db32aa1ee30d56` |
| Compositor con hoja Tomar foto / Elegir de galería | `chat-adjuntar.png` | `6ba54a5285214175a919f039dd86e7ce` |
| Voz: escuchando y texto para revisar | `chat-voz.png` | `26cbb24f03a6427faff905c7b694525c` |
| Límite diario alcanzado | `chat-limite.png` | `9fecb3f3e756463f88127a151da00480` |
| Navegación inferior con pestaña Asistente (390 px; nota para 320 px) | `chat-nav-asistente.png` | `59e7657119bf496195da5f24b0a36252` |

Reglas: mensajes del usuario en burbuja lima suave a la derecha; respuestas del asistente como texto plano a la izquierda con avatar lima; "Detener" oscuro reemplaza al botón de enviar mientras responde; el límite se comunica en tono amable, sin rojo. Limitaciones de Stitch: la nota de 320 px es solo texto (no genera una variante a ese ancho) y el contenido exacto de la hoja, la voz y el límite lo interpretó Stitch con libertad.

Pendientes: resto de pasos del onboarding, registrar peso, verificación del código, privacidad y datos, panel de administración.

## Implementación y validación

La app implementa estos tokens en `apps/web/src/app/globals.css`. Las capturas de la app actual para comparar están en `stitch-2026-12-08/actual/`; el informe de la validación anterior está en `../docs/qa/diseno-stitch-2026-12-08.md`.
