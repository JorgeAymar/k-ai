/** Catálogo de eventos auditados y sus grupos (lo usan el registro, la vista de admin y los diccionarios). */
export const AUDIT_GROUPS = {
  access: ["login_password", "login_code", "login", "login_failed", "login_code_requested", "login_code_sent",
    "login_locked", "login_code_locked", "rate_limited", "session_create", "account_create", "logout", "logout_all",
    "logout_others", "password_set"],
  account: ["consent", "onboarding_complete", "profile_update", "name_update", "avatar_update", "avatar_remove",
    "photo_retention_change", "language_change", "timezone_sync", "daily_email_on", "daily_email_off", "push_on", "push_off", "push_reassigned", "unsubscribe",
    "export", "delete_account"],
  meals: ["meal_analyze", "photo_limit_reached", "meal_describe", "meal_autosave", "meal_create", "meal_update", "meal_delete", "meal_discard",
    "water_set", "weight_add", "chat_message", "chat_web_search", "chat_tool", "chat_conversation_delete", "chat_history_clear"],
  email: ["email_login_code", "email_lock_notice", "invite_email", "access_email", "welcome_email", "email_daily", "email_evening", "push_morning", "push_evening", "push_expired"],
  admin: ["invite_create", "invite_resend", "invite_revoke", "user_authorize", "backup_code_issue", "user_block", "user_unblock", "user_unlock", "user_delete", "admin_denied",
    "activity_export", "admin_seed"],
  system: ["cron_digest", "cron_push", "cron_retention", "cron_denied", "service_error", "server_error"],
} as const;

export type AuditGroup = keyof typeof AUDIT_GROUPS;
export type AuditAction = (typeof AUDIT_GROUPS)[AuditGroup][number];
export const OUTCOMES = ["ok", "error", "denied"] as const;
export type Outcome = (typeof OUTCOMES)[number];
