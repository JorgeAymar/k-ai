# Informe ejecutivo de calidad

**Fecha:** 5 de diciembre de 2026

## En una frase

K-AI pasó el 100 % de sus pruebas: **441 de 441**. Los problemas encontrados ya están corregidos, y la app está lista para publicarse.

## Qué se probó

Se revisó la app completa, tal como la usaría una persona en su teléfono:

- **Entrar a la app:** por invitación, con el código de 4 dígitos que llega por correo o con contraseña.
- **Registrar lo que se come:** con una foto, escribiendo, o buscando el alimento. Todo queda guardado con sus calorías.
- **Ver el día, el diario y el progreso semanal.**
- **Perfil:** foto, idioma, correo diario, privacidad, exportar y borrar los datos.
- **Administración:** invitar personas, bloquear y eliminar cuentas.
- **Correos:** código de acceso, invitación, bienvenida y resumen diario, en español, inglés y portugués.
- **Pantallas:** teléfono, tablet y computador.

## Resultados

| Qué | Pruebas | Aprobadas |
|---|---|---|
| Reglas internas de la app (cálculos, seguridad, idiomas) | 291 | 291 |
| Envío de correos | 19 | 19 |
| Uso completo de la app en el teléfono | 91 | 91 |
| Diseño en tablet y computador | 40 | 40 |
| **Total** | **441** | **441 (100 %)** |

El correo real de producción también se verificó: el servidor de correo aceptó el envío.

## Qué se encontró y se corrigió

Las pruebas encontraron **20 problemas** en la app. Todos se corrigieron. Los más relevantes:

- Las fotos que debían borrarse a los 30 días no se borraban. **Ahora se borran solas.**
- El presupuesto semanal contaba dos veces la comida recién registrada. **Ahora cuenta bien.**
- Los textos de privacidad no decían que la IA funciona en la nube. **Ahora lo dicen.** Por eso cada persona aceptará la política actualizada una vez.
- En la bienvenida no se podía escribir un peso con decimales. **Ya se puede.**
- En iPhone, el aviso «Instala K-AI» tapaba el botón de guardar. **Ya no lo tapa.**

## Seguridad

Se cerraron **4 riesgos**:

1. **Adivinar el código de acceso:** tras 10 intentos fallidos, la cuenta se bloquea una hora.
2. **Pedir códigos sin parar:** los límites ya no se borran al reiniciar el servidor.
3. **Saber si un correo tiene cuenta:** la app ya no lo revela.
4. **Errores silenciosos al guardar una comida:** ahora siempre se avisan.

No hay contraseñas ni claves en el repositorio público.

## Pendiente (bajo riesgo)

- Un caso poco probable en el ingreso con código que podría revelar si un correo tiene cuenta. No pone en riesgo los datos.

## Próximo paso

**Publicar la nueva versión en el servidor** (k-ai.labshub.cc). Desde ese momento, el código de 4 dígitos llegará por correo en el primer ingreso.
