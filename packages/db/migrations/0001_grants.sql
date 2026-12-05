-- Permisos mínimos: cada rol de servicio solo opera en SU schema.
-- Los roles no son dueños de las tablas, así que RLS siempre les aplica.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA auth TO svc_auth;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA profile TO svc_profile;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA meal_log TO svc_meal_log;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA vision TO svc_vision;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA nutrition TO svc_nutrition;--> statement-breakpoint
GRANT USAGE ON ALL SEQUENCES IN SCHEMA auth, profile, meal_log, vision, nutrition TO svc_auth, svc_profile, svc_meal_log, svc_vision, svc_nutrition;--> statement-breakpoint
REVOKE CREATE ON SCHEMA auth, profile, meal_log, vision, nutrition FROM svc_auth, svc_profile, svc_meal_log, svc_vision, svc_nutrition;
