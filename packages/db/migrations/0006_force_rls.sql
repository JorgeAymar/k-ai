-- Defensa en profundidad (UT-048): Postgres no aplica RLS al DUEÑO de la tabla salvo con FORCE.
-- Hoy las tablas son de kai_admin (las migraciones corren como admin) y los roles svc_* no son dueños,
-- así que RLS ya les aplica; FORCE garantiza que siga siendo así aunque cambie el dueño de una tabla.
-- (Un superusuario o un rol con BYPASSRLS sigue sin verse afectado, como siempre.)
ALTER TABLE "meal_log"."meal_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "meal_log"."meals" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "meal_log"."water" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "profile"."profiles" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "profile"."targets" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "profile"."weights" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "vision"."jobs" FORCE ROW LEVEL SECURITY;
