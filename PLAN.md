# K-AI — PWA de conteo de calorías con IA local

Plan de construcción. Stack: **Next.js (PWA) + microservicios + Ollama**.
Fecha: 2026-12-05

---

## 1. Qué hace una app tipo "Cal AI" (referencia de mercado)

Flujo principal que replicamos (con diseño y marca propios):

1. **Onboarding**: sexo, edad, altura, peso, nivel de actividad y objetivo (bajar, mantener o subir de peso). Con eso se calcula una meta diaria de kcal y macros.
2. **Escanear comida con foto**: la IA identifica los alimentos, estima porciones y devuelve kcal + proteína/carbohidratos/grasa.
3. **Ajuste manual**: el usuario corrige la porción o el ingrediente antes de guardar. Es clave porque las reseñas dicen que el error ronda ±20 %.
4. **Otras vías de registro**: escaneo de código de barras, búsqueda en base de datos y texto libre ("2 huevos y una tostada").
5. **Dashboard diario**: anillo de kcal restantes, barras de macros, racha, agua y ejercicio.
6. **Progreso**: peso en el tiempo y gráficos semanales.

Quejas comunes en reseñas, que conviene resolver desde el diseño:
- Precisión baja en calorías → **no dejar que el LLM "invente" kcal** (ver §3).
- Malinterpreta descripciones de texto → pedir confirmación antes de guardar.
- Muros de pago o cobros agresivos → al usar Ollama local, el costo por escaneo es ~0, así que el escaneo ilimitado puede ser gratis.

Proyectos open source para estudiar:
- `longestmt/librelog`: tracker con modo IA opcional por foto.
- `LowCarbCheck/openplate`: PWA en TypeScript, local-first.
- `tahaygun/ai-calorie-tracker`, `andrewnjoo/foodframe` (Expo + Vision), `phishy/magicmeal`.

---

## 2. Arquitectura

```
                    ┌──────────────────────────────┐
  Móvil / Desktop → │  web (Next.js 15, PWA)       │  App Router, Auth.js, UI
                    │  + BFF en route handlers     │
                    └──────────────┬───────────────┘
                                   │ HTTP (JWT interno)
          ┌────────────────┬───────┴────────┬──────────────────┐
          ▼                ▼                ▼                  ▼
   ┌────────────┐   ┌─────────────┐  ┌──────────────┐  ┌──────────────┐
   │ profile-svc│   │ meal-log-svc│  │ vision-svc   │  │ nutrition-svc│
   │ metas, TDEE│   │ diario,     │  │ foto → items │  │ USDA FDC,    │
   │ peso       │   │ progreso    │  │ (Ollama)     │  │ OpenFoodFacts│
   └─────┬──────┘   └──────┬──────┘  └──────┬───────┘  │ barcode      │
         │                 │                │          └──────┬───────┘
         ▼                 ▼                ▼                 ▼
    Postgres (un schema por servicio)   Redis + BullMQ    caché Redis
                                        SeaweedFS S3 (fotos)
                                            │
                                            ▼
                                     ┌─────────────┐
                                     │   Ollama    │  qwen2.5vl / gemma3 / qwen3
                                     └─────────────┘
```

### Servicios

| Servicio | Responsabilidad | Tech sugerida |
|---|---|---|
| **web** | UI PWA, auth, BFF/gateway que agrega llamadas | Next.js 15, Tailwind, shadcn/ui, Serwist (service worker), TanStack Query |
| **profile-svc** | Perfil, cálculo de BMR/TDEE (Mifflin-St Jeor), metas de macros, registro de peso | Hono o Fastify + Drizzle |
| **meal-log-svc** | CRUD de comidas, resumen diario/semanal, rachas | Hono/Fastify + Drizzle |
| **vision-svc** | Recibe la foto, la encola, llama a Ollama, devuelve alimentos + gramos estimados | Fastify + BullMQ worker |
| **nutrition-svc** | Resolver "alimento + gramos" → kcal/macros; búsqueda; código de barras | Fastify, USDA FoodData Central API, Open Food Facts API, caché Redis |

**Comunicación**: REST síncrono para lecturas; la cola (BullMQ sobre Redis) para el análisis de fotos, que tarda segundos. El cliente consulta el estado del job, o se usa SSE.

**Consejo pragmático**: arranca con 4 servicios, no más. Auth vive en `web` con Auth.js. Si el proyecto lo hace una sola persona, empieza los servicios como paquetes dentro de un monorepo y sepáralos en contenedores desde el día 1, pero sin service mesh ni Kubernetes al principio.

---

## 3. Pipeline de IA (la parte crítica)

**Principio: el LLM identifica, la base de datos calcula.** Los modelos de visión son malos estimando calorías directamente, pero razonables identificando alimentos y porciones aproximadas.

```
foto → vision-svc → Ollama (modelo visión, salida JSON con schema)
     → [{nombre_es, nombre_en, gramos_estimados, confianza}]
     → nutrition-svc: match en USDA/OFF por nombre_en → kcal/100g × gramos
     → UI muestra items editables → usuario confirma → meal-log-svc
```

### Modelos Ollama a evaluar
- **Visión**: `qwen2.5vl:7b` (buena salida estructurada), `gemma3:12b`, `qwen3-vl:8b`, `llama3.2-vision:11b`. Un benchmark de 2026 (OmniFood-Bench) muestra que Llama-3.2-Vision es débil estimando porciones, así que conviene medir antes de elegir.
- **Texto** (registro por texto y coach): `qwen3:8b` o `llama3.1:8b`.
- Alternativa especializada: **Food-R1 GGUF** (fine-tune de Qwen3-VL para comida), que se puede cargar en Ollama con un Modelfile.

### Salida estructurada
Usar el parámetro `format` de Ollama con JSON Schema, validado con Zod:

```ts
const MealSchema = z.object({
  items: z.array(z.object({
    name_es: z.string(),
    name_en: z.string(),        // para buscar en USDA
    grams: z.number().positive(),
    confidence: z.number().min(0).max(1),
  })),
  notes: z.string().optional(),
});

await ollama.chat({
  model: "qwen2.5vl:7b",
  messages: [{ role: "user", content: PROMPT, images: [base64] }],
  format: zodToJsonSchema(MealSchema),
  options: { temperature: 0 },
});
```

Trucos de precisión:
- Prompt con persona experta ("nutricionista") y razonamiento paso a paso. La literatura reporta hasta ~50 % menos de error.
- Pedir referencias de escala (plato estándar de 26 cm, cubiertos).
- Redimensionar la imagen a ~1024 px en el cliente antes de subirla.
- Guardar las correcciones del usuario: sirven como dataset para evaluar o hacer fine-tune más adelante.

### Infra de Ollama
- Desarrollo: Ollama en el Mac (Apple Silicon va bien con modelos de 7–12B).
- Producción: un servidor con GPU (≥16 GB de VRAM para 12B) y Ollama detrás de la red interna, nunca expuesto públicamente. `OLLAMA_NUM_PARALLEL` y una cola para controlar la concurrencia.

---

## 4. PWA

- **Serwist** (`@serwist/next`) para el service worker, más `manifest.webmanifest` con íconos y `display: standalone`.
- Cámara: `<input type="file" accept="image/*" capture="environment">` (funciona en iOS) y `getUserMedia` para la vista de escáner.
- Código de barras: `BarcodeDetector` nativo con fallback a `@zxing/browser`.
- **Offline**: el diario en IndexedDB (Dexie). Las fotos tomadas offline van a una cola y se sincronizan con Background Sync.
- Notificaciones push (Web Push; iOS ≥16.4 solo si la app está instalada) para recordatorios de comidas.

---

## 5. Modelo de datos (resumen)

```
profile:   users(id, email, sex, birth, height_cm, activity, goal)
           weights(user_id, date, kg)
           targets(user_id, kcal, protein_g, carbs_g, fat_g, from_date)
meal_log:  meals(id, user_id, eaten_at, type[breakfast|lunch|dinner|snack], photo_url, source[photo|barcode|search|text])
           meal_items(meal_id, food_ref, name, grams, kcal, protein, carbs, fat, ai_confidence, user_edited)
nutrition: foods_cache(source[usda|off], external_id, name, per100g_json)
vision:    jobs(id, user_id, status, image_key, result_json, model, latency_ms)
```

---

## 6. Monorepo

```
k-ai/
├─ apps/
│  ├─ web/                # Next.js PWA
│  ├─ profile-svc/
│  ├─ meal-log-svc/
│  ├─ vision-svc/
│  └─ nutrition-svc/
├─ packages/
│  ├─ contracts/          # schemas Zod compartidos + tipos (fuente única de la API)
│  ├─ db/                 # Drizzle config
│  └─ ui/                 # componentes compartidos
├─ infra/
│  └─ docker-compose.yml  # postgres, redis, minio, ollama, servicios
├─ turbo.json
└─ pnpm-workspace.yaml
```

Herramientas: pnpm + Turborepo, TypeScript estricto, Vitest, Playwright, Biome o ESLint.

---

## 7. Fases

| Fase | Entregable | Duración aprox. |
|---|---|---|
| **0. Setup** | Monorepo, docker-compose (Postgres, Redis, SeaweedFS S3, Ollama) en red interna, Caddy, CI | 2–3 días |
| **1. Spike de IA** | Script que evalúa 3–4 modelos de visión sobre ~50 fotos de comida con kcal conocidas (MAE, latencia). Elegir el modelo. | 3–4 días |
| **2. Identidad y aislamiento** | Auth.js (magic link + passkeys), invitaciones, roles, JWT interno, RLS, tests de aislamiento A/B, consentimiento | 1–1,5 semanas |
| **3. Núcleo** | Onboarding + cálculo de TDEE (profile-svc), diario manual + búsqueda (meal-log-svc, nutrition-svc), zona horaria | 1–2 semanas |
| **4. Foto → comida** | vision-svc + cola justa + cuotas, eliminación de EXIF, URLs firmadas, retención, pantalla de revisión | 1–2 semanas |
| **5. PWA** | Instalable, cámara, código de barras, offline por usuario + sync, push | 1 semana |
| **6. Privacidad y operación** | Exportar/borrar cuenta, panel admin, auditoría, rate limiting, backups cifrados, política de privacidad | 1 semana |
| **7. Progreso** | Dashboard, gráficos de peso y macros, rachas, agua | 1 semana |
| **8. Extras y producción** | Texto/voz, coach con LLM, servidor GPU, observabilidad | continuo |

**Versión lista para que otras personas la usen = fases 0–6** (~7–8 semanas para una persona). La seguridad no se deja para el final: la fase 2 va antes que cualquier funcionalidad.

---

## 8. Multiusuario, privacidad y seguridad

La app la usarán varias personas, así que guarda **datos de salud de terceros**: peso, hábitos y fotos. Cada decisión de abajo parte de eso. La ventaja de Ollama es que **ninguna foto sale de tu servidor**: no hay OpenAI ni Google de por medio.

### 8.1 Cuentas y acceso

- **Auth.js v5** en `web`, con dos formas de entrar:
  - **Magic link** por email (SMTP o Resend): sin contraseñas que filtrar.
  - **Passkeys** opcionales.
- **Registro solo por invitación**: un admin genera un código o link de un solo uso que caduca a los 7 días. Nadie desconocido puede crear cuenta.
- **Roles**: `user` y `admin`. El admin gestiona invitaciones, cuotas y bloqueo de cuentas. **No puede ver las comidas ni las fotos** de otros usuarios.
- **Sesiones** en base de datos (no JWT en el navegador):
  - Cookie `httpOnly`, `Secure`, `SameSite=Lax`.
  - Expira a los 30 días.
  - "Cerrar sesión en todos los dispositivos" disponible.

### 8.2 Identidad entre servicios (el punto más importante)

```
navegador ──cookie──▶ web (valida sesión)
                       │ firma JWT interno: { sub: userId, role, exp: 60s }
                       ▼
                 servicios ── verifican firma (clave pública) ── usan sub como userId
```

- Los servicios **nunca** aceptan un `userId` que venga en el body o en la URL. Lo sacan solo del token. Así un usuario no puede pedir los datos de otro cambiando un ID.
- Los servicios solo existen en la red interna de Docker. El único puerto expuesto es el de `web`, detrás de Caddy.
- El JWT interno se firma con ES256 y una clave que solo tiene `web`. Los servicios tienen solo la clave pública.

### 8.3 Aislamiento de datos

Hay dos capas, por si una falla:

1. **Código**: cada consulta pasa por un repositorio que exige `userId` (`mealsRepo.forUser(userId).list()`). No existe una función que liste comidas sin filtrar por usuario.
2. **Postgres Row Level Security**: en cada transacción se ejecuta `SET LOCAL app.user_id = '…'`, y una política `user_id = current_setting('app.user_id')::uuid` bloquea cualquier fila ajena aunque el código tenga un bug.

Además:
- Los IDs son UUIDv7: no son secuenciales ni se pueden adivinar.
- **Tests de aislamiento obligatorios en CI**: el usuario A intenta leer, editar y borrar recursos de B, y debe recibir siempre `404`.

### 8.4 Fotos

- Bucket S3 (SeaweedFS) **privado**, con claves `u/{userId}/{uuid}.webp`.
- Al subir una foto:
  - Se valida el tipo real del archivo (magic bytes) y un tamaño máximo de 10 MB.
  - Se **re-codifica con `sharp`**, lo que elimina el EXIF, incluida la **ubicación GPS**.
- Se accede solo con **URLs firmadas de 5 minutos**, generadas tras comprobar que la foto es del usuario.
- **Retención configurable por usuario**:
  - Borrar la foto al confirmar la comida.
  - Guardarla 30 días (por defecto).
  - Guardarla siempre.
  - Un job nocturno borra las vencidas.
- Ollama recibe la imagen en memoria y no guarda nada. El `vision-svc` no escribe imágenes ni prompts en los logs.

### 8.5 Derechos del usuario (base de LGPD/GDPR y leyes locales de datos)

- **Consentimiento explícito** en el onboarding para tratar datos de salud, con fecha y versión de la política guardadas.
- **Exportar mis datos**: un ZIP con JSON y CSV de perfil, pesos, comidas y fotos.
- **Borrar mi cuenta**:
  1. `web` publica el evento `user.deleted` en Redis Streams.
  2. Cada servicio borra lo suyo y confirma.
  3. S3 borra el prefijo `u/{userId}/`.
  4. El borrado es total en 24 h. Solo queda en backups cifrados, que rotan a 30 días.
- **Datos mínimos**: año de nacimiento en vez de fecha completa, sin nombre real obligatorio y sin teléfono.
- Una página de **política de privacidad** en lenguaje claro, que diga qué se guarda, dónde, cuánto tiempo y que la IA es local.

### 8.6 Seguridad de la infraestructura

- **HTTPS** automático con Caddy, con HSTS.
- Cabeceras: CSP estricta, `X-Frame-Options: DENY` y `Referrer-Policy`.
- **Secretos** en `.env` fuera del repo, o en Docker secrets. Las claves se rotan si se filtran.
- Postgres, Redis, S3 y Ollama **sin puertos públicos**.
- **Backups diarios cifrados** con `restic` en un destino externo, más una prueba de restauración al mes.
- **Rate limiting** con Redis:
  - Login: 5 intentos cada 15 minutos.
  - API: 120 peticiones por minuto por usuario.
  - **Cuota de escaneos por día** por usuario (p. ej. 30), para que nadie acapare la GPU.
- **Cola justa** en `vision-svc`: máximo 2 jobs simultáneos por usuario.
- **Logs sin datos personales**: solo `userId` pseudónimo, nunca emails, comidas ni pesos.
- **Auditoría**: se registran logins, exportaciones, borrados y acciones de admin.
- Validación con Zod en todos los bordes. Dependencias revisadas con `pnpm audit` y Renovate.

### 8.7 PWA en dispositivos compartidos

- El service worker **no cachea respuestas de la API autenticada**; solo cachea assets estáticos.
- IndexedDB (Dexie) usa una base por usuario (`kai-{userId}`) y **se borra al cerrar sesión**.
- Las suscripciones push se borran del servidor al cerrar sesión.

### 8.8 Lo propio de cada usuario

- **Zona horaria** por usuario: el "día" de comidas se calcula en su hora local, no en UTC.
- Idioma, unidades (kg/lb, g/oz), metas y preferencias, todo independiente.

### 8.9 Seguridad de salud

- Solo mayores de 18 años, declarado en el registro.
- Metas mínimas: no menos de 1200 kcal (mujeres) o 1500 kcal (hombres), y no más de 1 kg por semana de pérdida.
- Aviso de que **no es consejo médico** y enlace a ayuda si el usuario marca un objetivo extremo.

### 8.10 Cambios al modelo de datos

```
web/auth:  users(id uuid7, email, role, status[active|blocked], timezone, locale,
                 consent_version, consent_at, photo_retention[none|30d|forever], created_at)
           sessions, accounts, verification_tokens, authenticators (Auth.js)
           invites(code_hash, created_by, expires_at, used_by, used_at)
           audit_log(id, actor_id, action, target, at, ip_hash)
todas las tablas de servicios: user_id uuid NOT NULL + índice + política RLS
```

---

## 9. Riesgos

- **Precisión**: mitigarla con el pipeline identificar → BD → confirmación del usuario. No prometer exactitud.
- **Latencia en CPU**: un modelo de visión de 7B sin GPU puede tardar más de 20 s. Necesitarás GPU o Apple Silicon.
- **Complejidad de microservicios**: más contenedores implican más puntos de falla. Mantén los contratos en `packages/contracts`.
- **Salud / legal**: aviso de que no es consejo médico; cuidado con usuarios con TCA (no permitir metas por debajo de un mínimo seguro); privacidad de las fotos (política de retención).
- **Marca**: diseño y nombre propios; no copiar la marca, los assets ni la UI exacta de Cal AI.
