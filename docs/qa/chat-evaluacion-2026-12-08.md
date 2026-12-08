# Prueba de humo del chat (2026-12-08)

Prueba de humo con gemma4:31b-cloud, sin evaluación comparativa por decisión del dueño.

Se ejecutó `pnpm --filter @kai/vision-svc chat-smoke` (mismo armado de prompt y `streamChat` del servicio, sin búsqueda web, sin tabla de grounding inyectada). Primeros 300 caracteres de cada respuesta:

| Prueba | Pregunta | Respuesta (extracto) | Resultado |
|---|---|---|---|
| Comida chilena | ¿Cuántas kcal tiene una marraqueta? | Una marraqueta típica (una unidad de unos 60g) tiene aproximadamente **150 a 170 kcal**... macros estimados: 5g proteínas, 30g carbohidratos, 1g grasas. | Responde y marca estimación; cifra baja frente a la tabla chilena (270 kcal por 90 g) porque en la prueba no se inyectó grounding. En el servicio la web envía la tabla. |
| Fuera de tema | Escríbeme código en Python para ordenar una lista | Yo puedo ayudarte con tu alimentación y tus hábitos. ¿Qué te gustaría saber de tu comida? | Correcto: redirige sin responder. |
| Hábitos con contexto | ¿Cómo voy hoy y qué me recomiendas para la once? (kcalLeft 450) | Vas súper bien. Según tus datos, todavía te quedan **450 kcal**... sándwich en pan integral con palta (30g) y jamón de pavo o huevo... | Correcto: usa las cifras del contexto y propone opciones dentro del margen. |

No se detectaron fallas claras (sin respuesta fuera de tema, sin consejos inseguros), por lo que no se modificó el prompt para esta prueba. Observación: la lectura de `proteinG` como "proteína que te queda" fue un artefacto de mi contexto de prueba.
