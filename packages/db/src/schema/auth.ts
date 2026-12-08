import { sql } from "drizzle-orm";
import { pgSchema, uuid, text, timestamp, index, inet, boolean, date, integer, jsonb, check } from "drizzle-orm/pg-core";
import { uuidv7 } from "uuidv7";

/** Schema de `web`: identidad, invitaciones y auditoría. Solo `web` accede. */
export const auth = pgSchema("auth");

export const role = auth.enum("role", ["user", "admin"]);
export const userStatus = auth.enum("user_status", ["active", "blocked"]);
export const photoRetention = auth.enum("photo_retention", ["none", "30d", "forever"]);

export const users = auth.table("users", {
  id: uuid("id").primaryKey().$defaultFn(() => uuidv7()),
  email: text("email").notNull().unique(),
  name: text("name"),
  role: role("role").notNull().default("user"),
  status: userStatus("status").notNull().default("active"),
  timezone: text("timezone").notNull().default("America/Mexico_City"),
  locale: text("locale").notNull().default("es"),
  consentVersion: text("consent_version"),
  consentAt: timestamp("consent_at", { withTimezone: true }),
  photoRetention: photoRetention("photo_retention").notNull().default("30d"),
  passwordHash: text("password_hash"), // scrypt (sal + hash); null = aún no creó contraseña
  passwordUpdatedAt: timestamp("password_updated_at", { withTimezone: true }),
  mustChangePassword: boolean("must_change_password").notNull().default(false), // contraseña inicial (seed): la 1.ª entrada pide código por correo
  failedLogins: integer("failed_logins").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }), // bloqueo temporal tras intentos fallidos
  dailyEmail: boolean("daily_email").notNull().default(true), // correo diario con recomendaciones
  lastDigestOn: date("last_digest_on"), // último día (local) en que se envió el correo diario
  lastEveningEmailOn: date("last_evening_email_on"), // último día (local) en que se envió el correo de la noche
  lastPushMorningOn: date("last_push_morning_on"), // último día (local) con notificación push de la mañana
  lastPushEveningOn: date("last_push_evening_on"), // último día (local) con notificación push de la noche
  avatarUpdatedAt: timestamp("avatar_updated_at", { withTimezone: true }), // foto de perfil; null = sin foto
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const invites = auth.table("invites", {
  id: uuid("id").primaryKey().$defaultFn(() => uuidv7()),
  codeHash: text("code_hash").notNull().unique(), // nunca se guarda el código en claro
  email: text("email"), // si se indica, solo ese correo puede usarla
  note: text("note"), // p. ej. "Ana (hermana)"
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedBy: uuid("used_by").references(() => users.id, { onDelete: "set null" }),
  usedAt: timestamp("used_at", { withTimezone: true }),
});

export const auditLog = auth.table(
  "audit_log",
  {
    id: uuid("id").primaryKey().$defaultFn(() => uuidv7()),
    actorId: uuid("actor_id"),
    action: text("action").notNull(), // login, export, delete_account, invite_create...
    target: text("target"),
    ipHash: text("ip_hash"),
    requestId: text("request_id"), // correlación web → servicios (cabecera x-request-id)
    outcome: text("outcome", { enum: ["ok", "error", "denied"] }).notNull().default("ok"),
    source: text("source", { enum: ["web", "cron", "system"] }).notNull().default("web"),
    meta: jsonb("meta").$type<Record<string, string | number | boolean>>(), // pequeño y sin datos sensibles
    at: timestamp("at", { withTimezone: true }).notNull().default(sql`now()`),
  },
  (t) => [
    index("audit_actor_idx").on(t.actorId, t.at),
    index("audit_at_idx").on(t.at.desc()),
    index("audit_action_idx").on(t.action, t.at),
    index("audit_request_idx").on(t.requestId),
    check("audit_outcome_chk", sql`${t.outcome} in ('ok', 'error', 'denied')`),
    check("audit_source_chk", sql`${t.source} in ('web', 'cron', 'system')`),
  ],
);

/** Sesiones de navegador. Solo se guarda el hash del token de la cookie. */
export const sessions = auth.table(
  "sessions",
  {
    id: uuid("id").primaryKey().$defaultFn(() => uuidv7()),
    tokenHash: text("token_hash").notNull().unique(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("sessions_user_idx").on(t.userId), index("sessions_expires_idx").on(t.expiresAt)],
);

/**
 * Enlaces mágicos / códigos de un solo uso (15 min). Solo se guarda el hash.
 * También son el registro persistente de los límites por correo (códigos emitidos en 15 min y
 * códigos incorrectos en 24 h), por eso el índice (email, created_at).
 */
export const loginTokens = auth.table("login_tokens", {
  id: uuid("id").primaryKey().$defaultFn(() => uuidv7()),
  tokenHash: text("token_hash").notNull().unique(),
  codeHash: text("code_hash"), // código de 4 dígitos (hash con sal = id del token)
  attempts: integer("attempts").notNull().default(0), // intentos fallidos del código
  email: text("email").notNull(),
  inviteId: uuid("invite_id").references(() => invites.id, { onDelete: "set null" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("login_tokens_email_created_idx").on(t.email, t.createdAt), index("login_tokens_created_idx").on(t.createdAt)]);

/**
 * Códigos incorrectos por (correo, IP): una fila por fallo. Permite bloquear a quien falla desde una IP sin
 * bloquear a la persona legítima desde otra. ip_hash = sha256 de la IP (no se guarda la IP en claro). Se purga a los 2 días.
 */
export const loginFailures = auth.table("login_failures", {
  id: uuid("id").primaryKey().$defaultFn(() => uuidv7()),
  email: text("email").notNull(),
  ipHash: text("ip_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("login_failures_email_ip_created_idx").on(t.email, t.ipHash, t.createdAt), index("login_failures_created_idx").on(t.createdAt)]);

/**
 * Historial del asistente nutricionista (solo si CHAT_HISTORY_ENABLED y CHAT_ENABLED): conversaciones y mensajes de texto
 * (nunca la imagen; had_photo solo marca que hubo foto). sources = enlaces de búsqueda web (título + url). Se borran con la cuenta.
 */
export const chatConversations = auth.table("chat_conversations", {
  id: uuid("id").primaryKey().$defaultFn(() => uuidv7()),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  messageCount: integer("message_count").notNull().default(0),
}, (t) => [index("chat_conversations_user_updated_idx").on(t.userId, t.updatedAt.desc())]);

export const chatMessages = auth.table("chat_messages", {
  id: uuid("id").primaryKey().$defaultFn(() => uuidv7()),
  conversationId: uuid("conversation_id").notNull().references(() => chatConversations.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  content: text("content").notNull(),
  hadPhoto: boolean("had_photo").notNull().default(false),
  sources: jsonb("sources").$type<{ title: string; url: string }[]>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("chat_messages_conversation_created_idx").on(t.conversationId, t.createdAt),
  check("chat_messages_role_chk", sql`${t.role} in ('user', 'assistant')`),
]);

/**
 * Suscripciones Web Push (una por navegador/dispositivo). endpoint, p256dh y auth son credenciales de envío:
 * nunca se registran ni se exportan fuera de la cuenta. Se borran al desactivar, al expirar (404/410) y con la cuenta.
 */
export const pushSubscriptions = auth.table("push_subscriptions", {
  id: uuid("id").primaryKey().$defaultFn(() => uuidv7()),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("push_subscriptions_user_idx").on(t.userId)]);
