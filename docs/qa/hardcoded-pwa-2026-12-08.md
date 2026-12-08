# QA fase 5: valores fijos, código muerto y PWA móvil (2026-12-08)

Revisión por lectura de código; no se ejecutaron pruebas ni se leyeron archivos `.env`.

## Corregido

| Archivo | Cambio |
|---|---|
| `apps/vision-svc/scripts/bench.ts` | El modelo por defecto ya no está fijo: usa `VISION_MODEL_NAME` y `DEFAULT_MODEL` de `config.ts` (`BENCH_MODELS` sigue mandando). |
| `docs/architecture.md` | Orden de la URL de Ollama actualizado: `OLLAMA_BASE_URL`, luego `OLLAMA_URL` (heredada), luego el valor local por defecto; indica que vive en `config.ts`. |
| `apps/web/src/app/layout.tsx` | Se agrega `icons.apple` apuntando a `/icons/apple-touch-icon.png`; el archivo existía pero nada lo enlazaba, y iOS ignora el manifiesto para el ícono de inicio. |

Ya estaba bien: `OLLAMA_KEEP_ALIVE` y el fallback `http://127.0.0.1:11434` ya están solo en `apps/vision-svc/src/config.ts`; `ollama.ts` y `tips.ts` los importan (sin duplicados). Los alias heredados (`OLLAMA_URL`, `OLLAMA_MODEL`) se mantienen.

## Pendiente

1. `.env.example` (bloqueado): aplicar el contenido de `docs/env-example-sugerido.md`. **Pendiente** (el archivo no se puede editar desde aquí; docs y README ya corregidos).

## Corregido después

2. **Corregido** - Horas de push fijas en diccionarios: se quitó la hora literal (es/en/pt en `email.ts`, `profile.ts`, `auth.ts`) y se usa "por la mañana / por la noche"; así no se desfasan de `PUSH_MORNING_HOUR`/`PUSH_EVENING_HOUR`/`DIGEST_HOUR`.
3. **Corregido** - `TIPS_MODEL`, `OLLAMA_MODEL_FALLBACK`, `TEXT_MODEL_LOCAL` y `ALLOW_CLOUD_MODELS` ahora se leen en `apps/vision-svc/src/config.ts`; `ollama.ts` y `tips.ts` los importan. La comprobación de cloud ahora también cubre `TIPS_MODEL`.
4. **Corregido** - `isCloud` vive solo en `config.ts`.
5. **Corregido** - `pw()` en `scripts/prod-setup.sh` falla con mensaje claro si falta `DB_PASSWORD_<S>`/`PW_<S>` (verificación previa antes de escribir archivos).
6. **Corregido** - `public/sw.js`: regla de versión documentada en el código y versión subida a `kai-v2`; los handlers push no cambian.
7. **Corregido** - `docs/operations.md` y `README.md`: variables sin uso (`TEXT_MODEL`, `AUTH_SECRET`, `INTERNAL_JWT_*_PATH`, `ADMIN_INITIAL_PASSWORD`) aclaradas; las pruebas de i18n que comparen la hora literal podrían necesitar ajuste (no se ejecutaron).

## Código muerto

Se revisó cada módulo de `apps/web/src/lib` y `components`: todos tienen al menos un importador. No se eliminó nada. Las claves de i18n y acciones de auditoría no se auditaron una a una (se conservan las etiquetas históricas); queda como tarea.

## PWA móvil

- Manifiesto (`app/manifest.ts`): nombre, `short_name`, `display: standalone`, `start_url: /`, `scope`, `orientation: portrait`, colores de fondo y tema desde `THEME_BG`, íconos 192, 512 y maskable 512. Correcto.
- Service worker (`public/sw.js`): precarga `/offline`; versión `kai-v1` con limpieza de cachés viejos; solo cachea estáticos (no `/api` ni páginas con datos); navegación sin red muestra `/offline`; handlers `push` y `notificationclick` con URL restringida a rutas internas. Observación: la versión es manual, hay que subirla si cambia `PRECACHE`; `/manifest.webmanifest` se precachea pero el manifiesto varía por idioma.
- Banner de instalación (`components/pwa.tsx`): prompt nativo en Android, instrucciones en Safari iOS, se oculta en modo standalone, recuerda el cierre, botones de 44 px. Correcto.
- Viewport: `device-width`, `viewportFit: cover`, `themeColor`, zoom permitido. Correcto.
- Safe-area: barra inferior y páginas principales usan `env(safe-area-inset-*)`. Correcto.
- Táctil: barra inferior `min-h-14`, botones `min-h-11`/`size-11`, `tap-highlight` desactivado.
