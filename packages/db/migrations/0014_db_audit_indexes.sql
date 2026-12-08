-- Auditoria de BD 2026-12-08: unicidad de metas por dia e indices para las purgas del cron.
-- 1) Elimina duplicados previos de (user_id, from_date) conservando la fila mas reciente (uuidv7 ordena por tiempo).
DELETE FROM "profile"."targets" a USING "profile"."targets" b
  WHERE a.user_id = b.user_id AND a.from_date = b.from_date AND a.id < b.id;--> statement-breakpoint
-- 2) El indice no unico se reemplaza por uno unico con el mismo nombre (sirve igual para las lecturas).
DROP INDEX IF EXISTS "profile"."targets_user_from";--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "targets_user_from" ON "profile"."targets" USING btree ("user_id","from_date");--> statement-breakpoint
-- 3) Purgas del cron: DELETE ... WHERE expires_at < now() y created_at < now() - 2 days.
CREATE INDEX IF NOT EXISTS "sessions_expires_idx" ON "auth"."sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "login_tokens_created_idx" ON "auth"."login_tokens" USING btree ("created_at");
