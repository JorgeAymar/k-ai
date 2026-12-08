# Validación de pantallas con Google Stitch (Fase 2) · 2026-12-08

Motivo adicional, en palabras del usuario: «la app todavía no se ve profesional».

**Estado (actualizado tras el rediseño del 8 dic):** D-01 a D-21 corregidos en local (sin desplegar); D-22 (escala global) aplicado con tokens (ver rediseno-2026-12-08.md). Texto original: recomendación. No se tocó código de la app (otro agente está haciendo cambios de accesibilidad). Nada se corrigió en esta fase. Rutas relativas a `apps/web/src/`.

## Qué pudo comparar Stitch y qué no

- **No hay comparación automática.** El conector de Stitch no admite subir capturas ni puntúa pantallas. No «auditó» la app.
- **Sí se hizo:** crear en el proyecto K-AI (`15657920600985109394`) un sistema de diseño con los tokens reales de `app/globals.css` (**K-AI Fresh Lime**, `assets/d49628b9f02d4d0c85560ed8f376ad29`) y generar desde texto pantallas de referencia para comida (3 versiones), Hoy, Progreso y login.
- **Las discrepancias las juzgué yo**, comparando capturas reales (390 px, Chrome, usuarios `e2e-stitch-*` con datos de demostración, ya borrados) con esas referencias, con los tokens y con medidas del DOM (tamaños de letra, radios, objetivos táctiles).
- **Onboarding, escanear/describir, revisar, diario, perfil y admin no tienen referencia generada:** son solo criterio propio. La captura de admin no se envió a Stitch ni se guardó en el repositorio (lista cuentas de la base local).
- **Desvío del diseño de partida:** el proyecto Stitch tenía pantallas naranjas y dos sistemas verde hoja (#2F7D4F, Plus Jakarta Sans). La app usa lima #9ACD3C e Inter. `design/README.md` describe todavía las versiones antiguas.

### Las variantes son bocetos, no especificación

Tomar la estructura, no copiar. Defectos que hay que descartar: «350 kcal» partido en dos líneas (comida v1 y v2); chips cortados (v2); foto de login inventada con un formulario falso dentro; frase de privacidad no verificada («Tus fotos nunca se comparten»); fechas inventadas; campana y barra «K-AI» que la app no tiene; «objetivo» donde el glosario dice «máximo»; avatar con foto de una persona ficticia; lima y navegación inferior ligeramente distintos a los reales.

## Por qué no se ve profesional (diagnóstico propio)

1. **Sin jerarquía:** casi todo es una tarjeta blanca de 24 px con el mismo peso; en Hoy y Progreso nada manda después del primer número.
2. **Relleno en lugar de contenido:** el bloque lima plano con un tenedor (comida, revisar) y el mismo icono repetido en cada fila (Hoy, diario) parecen una imagen que no cargó.
3. **Formulario antes que dato:** en el detalle de comida, tipo, fecha y hora (tres campos con borde oscuro) van antes de las calorías.
4. **Cosas que se parten:** las píldoras de macros saltan a dos líneas, el total del diario cambia de sitio según el largo de la fecha y la papelera de admin cae a otra fila. Es lo que más se lee como «sin terminar».
5. **Escala irregular:** h1 de 28, 24 y 20 px; h2 de 18 y 14 px; textos de 10 y 11 px; radios de 12, 16, 24, 28 y píldora; relleno de tarjeta de 12, 16 y 20 px (los tokens piden pocos valores).

## Discrepancias por pantalla

Severidad: A (se nota de inmediato), M, B.

| ID | Pantalla | Sev. | Implementado | Esperado y arreglo concreto | Archivo | Fuente |
|---|---|---|---|---|---|---|
| D-01 | Comida sin foto | A | Banda `h-36` lima vacía con tenedor | Quitar la banda; barra compacta con Atrás y cabecera: icono de 48-64 px, título y «Desayuno · Hoy, 08:00». La foto grande solo si hay foto | `app/(app)/comida/[id]/editor.tsx` | Stitch + propio | **corregido (rediseño 8 dic)** |
| D-02 | Comida | A | Tipo, fecha y hora antes de las calorías; título como input subrayado | Orden: cabecera, calorías y macros, alimentos, metadatos en una tarjeta compacta de 3 columnas que abre los campos, eliminar | `comida/[id]/editor.tsx` | Stitch + propio | **corregido (rediseño 8 dic)** |
| D-03 | Comida | M | Calorías sin contexto; media tarjeta vacía | Añadir «19 % de tu máximo diario» y macros en 3 columnas. Requiere pasar el máximo desde `page.tsx` | `comida/[id]/page.tsx`, `editor.tsx` | Stitch | **corregido (rediseño 8 dic)** |
| D-04 | Hoy, diario | A | Píldoras P/C/G en dos líneas; título truncado | Una línea de texto «P 24 · C 45 · G 12 g» (con color) en la fila; píldoras solo en detalle. Miniatura `size-12` | `components/meal-card.tsx` | Stitch + propio | **corregido (rediseño 8 dic)** |
| D-05 | Detalle y filas | B | La píldora de carbohidratos usa `text-ink`; las otras, su color | `text-carbs-ink` | `components/meal-card.tsx` | propio | **corregido (rediseño 8 dic)** |
| D-06 | Hoy | A | Calorías y tres anillos en cuatro tarjetas; agua antes que las comidas | Una tarjeta principal: anillo y 3 barras finas de macros. Orden: resumen, comidas, agua, semana | `app/(app)/page.tsx` | Stitch + propio | **corregido (rediseño 8 dic)** |
| D-07 | Hoy | M | Agua ocupa unos 190 px: 2 filas de vasos y otra para − / + | Cabecera con − 0/8 + y una sola fila de marcas, respetando 44 px de toque (si no caben 8, barra segmentada) | `components/water-card.tsx` | Stitch + propio | **corregido (rediseño 8 dic)** |
| D-08 | Hoy | M | «kcal disponibles» toca el trazo del anillo; flecha de semana suelta arriba a la izquierda | Texto «disponibles» más corto o anillo mayor; rango a la izquierda y las dos flechas juntas a la derecha | `app/(app)/page.tsx` | Stitch + propio | **corregido (rediseño 8 dic)** |
| D-09 | Progreso | A | Gráfica de peso sin ejes ni fechas | 3 marcas de kg y fecha inicial y final en `WeightChart` | `app/(app)/progreso/page.tsx` | Stitch + propio | **corregido (rediseño 8 dic)** |
| D-10 | Progreso | A | Historial repite «máx. 1,800 kcal/día» en cada fila y va antes de calorías | Orden: peso, calorías, racha y máximo, macros, historial (3 filas y «Ver todo»). Mostrar el máximo solo cuando cambia | `progreso/page.tsx` | Stitch + propio | **corregido (rediseño 8 dic)** |
| D-11 | Progreso | M | Dos bloques grandes para máximo diario/semanal y otro para la racha | Dos mosaicos iguales en una fila: racha y máximo | `progreso/page.tsx` | Stitch | **corregido (rediseño 8 dic)** |
| D-12 | Login | M | No cabe en 844 px (unos 980): selector suelto, logo bajo la foto, 3 viñetas y 2 textos de ayuda | Logo y selector en una fila; foto `h-40`; una línea de privacidad; unir «¿Primera vez?» con el enlace de invitación | `app/login/page.tsx`, `login-form.tsx` | Stitch + propio | **corregido (rediseño 8 dic)** |
| D-13 | Login | B | Etiqueta «132 kcal» flotando sin sentido sobre la foto | Quitarla; dejar solo la de 520 kcal o ninguna | `app/login/page.tsx` | propio | **corregido (rediseño 8 dic)** |
| D-14 | Revisar | A | Mismo bloque lima vacío (`h-40`) sin foto; los alimentos, lo que hay que revisar, quedan fuera de la primera vista | Quitar bloque; subir alimentos; «¿Cuándo?» plegado en una línea | `app/(app)/revisar/page.tsx:130` | propio | **corregido (rediseño 8 dic)** |
| D-15 | Revisar | M | «Guardar» flota sobre la tarjeta y la tapa a medias | Pie con fondo sólido y borde superior en vez del degradado | `revisar/page.tsx:221` | propio | **corregido (rediseño 8 dic)** |
| D-16 | Admin | A | La papelera salta sola a una segunda fila en cada persona | Agrupar Bloquear y papelera en un contenedor `ml-auto flex gap-2`, o Bloquear solo con icono y `aria-label` | `app/(app)/admin/client.tsx:127-145` | propio | **corregido (rediseño 8 dic)** |
| D-17 | Admin | B | Placeholder de correo cortado; h1 20 px y h2 14 px, distintos al resto | Placeholder corto (la etiqueta ya lo explica); usar `.section-title` | `admin/client.tsx`, `admin/page.tsx` | propio | **corregido (rediseño 8 dic)** |
| D-18 | Diario | M | El total del día va a la derecha o debajo según la fecha | Fecha corta («dom 6 dic») y `flex-nowrap` | `app/(app)/diario/page.tsx` | propio | **corregido (rediseño 8 dic)** |
| D-19 | Onboarding | M | Barra de progreso descentrada (hueco del Atrás invisible); opciones sin indicador de selección; gran vacío | Barra en su propia fila en el paso 1; radio o check a la derecha de cada opción | `app/bienvenida/onboarding.tsx:77-80` | propio | **corregido (rediseño 8 dic)** |
| D-20 | Escanear | B | Esquinas del marco punteado se ven rotas | Esquinas en L, o el mismo radio en el borde y en su contenedor | `app/(app)/escanear/page.tsx:143` | propio | **corregido (rediseño 8 dic)** |
| D-21 | Describir | B | Botón deshabilitado verde oliva sucio sobre negro | Variante deshabilitada en fondo oscuro: `bg-white/10 text-white/50` | `components/describe-panel.tsx` | propio | **corregido (rediseño 8 dic)** |
| D-22 | Global | M | Escala tipográfica, radios y rellenos dispersos | h1 24 (28 solo en login y onboarding), h2 18, mínimo 12 px; radios 12/24/píldora; tarjeta `p-4` o `p-5`, no ambas en una pantalla | `app/globals.css` y pantallas | medido | **corregido con tokens `.title` 24 / `.headline` 28 / `.section-title` 18 / `.eyebrow` 12; radios 12 / 24 / píldora** |

**Perfil:** en la primera ronda solo recibió el estilo de tarjetas; se rehízo con jerarquía (ver rediseno-2026-12-08.md).

**Lo que ya está bien:** sin desbordamiento horizontal en ninguna pantalla; paleta e Inter consistentes con los tokens; botón principal y barra inferior uniformes. Objetivos menores de 44 px medidos (enlace de invitación 36 px, nombre de comida 33 px de alto, «Hoy»/«Ayer» 35-41 px de ancho, casilla de admin 20 px dentro de una fila mayor): dejarlos a la revisión de accesibilidad.

## Plan de rediseño por prioridad

Se mantiene la marca K-AI Fresh (lima, gris claro, Inter, tarjetas blancas, cámara central).

1. **Arreglos de maquetación (horas):** D-04, D-05, D-16, D-18. Quitan lo que parece roto.
2. **Detalle de comida y revisar (1 día):** D-01, D-02, D-03, D-14, D-15. Referencia recomendada: `comida-v3-grid.png`.
3. **Hoy (1 día):** D-06, D-07, D-08. Referencia: `hoy.png` (tarjeta única; conservar el número de comidas y la acción «Buscar alimento» actuales).
4. **Progreso (medio día a 1 día):** D-09, D-10, D-11. Referencia: `progreso.png`.
5. **Login y onboarding (medio día):** D-12, D-13, D-19. Referencia: `login.png` solo para la disposición.
6. **Pulido (medio día):** D-17, D-20, D-21, D-22.

Tras cada paso, repetir las capturas a 390 px y a 360 px, y revisar que las pruebas e2e que buscan clases o textos sigan pasando.

## Imágenes

Variantes de Stitch en `design/stitch-2026-12-08/variantes/`: `comida-v1.png`, `comida-v2-unificado.png`, `comida-v3-grid.png`, `hoy.png`, `progreso.png`, `login.png`.

Estado actual en `design/stitch-2026-12-08/actual/`: `login`, `onboarding`, `hoy`, `escanear`, `describir`, `revisar`, `comida`, `diario`, `progreso`, `perfil` (`.png`). La insignia «DEV» es del entorno local.
