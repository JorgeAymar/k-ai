# Diseño — Google Stitch

Proyecto: https://stitch.withgoogle.com/projects/15657920600985109394
Sistema de diseño: **K-AI Natural** (`assets/9468021876927504941`, antes K-AI Fresh): verde hoja #2F7D4F, blanco herbal #F6F8F2, tinta bosque #24302A, verde agua #23766F; macros tomate #D25C4D, grano #D9A21B, aguacate #6E9F3C; avisos terracota #C0562F.

| Token | Valor |
|---|---|
| Primario (kcal, CTA) | `#FF6B3D` (texto sobre claro: `#AF3204`) |
| Secundario (privacidad, éxito) | `#2E7D5B` |
| Proteína / Carbos / Grasas | `#E5484D` / `#F2B705` / `#3E8ED0` |
| Fondo / tarjetas / borde | `#FBF8F4` / `#FFFFFF` / `#EEE8E0` |
| Tipografía | Plus Jakarta Sans (títulos), Inter (texto) |

Principios: solo móvil, una acción principal por pantalla, cámara siempre a mano (botón central), números como protagonistas, nunca rojo por pasarse de la meta, privacidad visible en cada pantalla con fotos.

## Pantallas (screen id)

| Pantalla | id |
|---|---|
| Bienvenida + login por invitación | `5603a4fb9a0e47b9aa2699582723d955` |
| Onboarding · objetivo (paso 4/6) | `cba0e1b3a1854095b58124ace7b19319` |
| Hoy (dashboard) | `66929a2b58434a5aa35842bf895341cb` |
| Cámara / escanear | `0c873ec9ca96475e853e84562d27f538` |
| Resultado IA editable | `5f9f8229ff95424e845c9b22ad8cdb1f` |
| Progreso | `311221be35a04813986b15c86a4216d1` |
| Privacidad y datos | `ac968c4d64d9490198f4173af99162b6` |

Pendientes: onboarding pasos 1–3, 5 y 6; Diario; Perfil; registrar peso; búsqueda/código de barras; confirmar borrado de cuenta; panel admin (invitaciones).

## Pantallas nuevas (diciembre 2026)

- `Email de bienvenida - K-AI` (3e7541c3f0db4306b0646be45833c019): correo al crear la cuenta; implementado en `apps/web/src/lib/mail.ts` (`sendWelcome`).
- `Hoy - K-AI Natural` (541e074aa7bb4bf8909e313186689c11): referencia de la paleta natural aplicada a la pantalla principal.
