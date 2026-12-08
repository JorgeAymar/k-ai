ALTER TABLE "auth"."audit_log" ADD COLUMN "request_id" text;--> statement-breakpoint
ALTER TABLE "auth"."audit_log" ADD COLUMN "outcome" text DEFAULT 'ok' NOT NULL;--> statement-breakpoint
ALTER TABLE "auth"."audit_log" ADD COLUMN "source" text DEFAULT 'web' NOT NULL;--> statement-breakpoint
ALTER TABLE "auth"."audit_log" ADD COLUMN "meta" jsonb;--> statement-breakpoint
CREATE INDEX "audit_at_idx" ON "auth"."audit_log" USING btree ("at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_action_idx" ON "auth"."audit_log" USING btree ("action","at");--> statement-breakpoint
CREATE INDEX "audit_request_idx" ON "auth"."audit_log" USING btree ("request_id");--> statement-breakpoint
ALTER TABLE "auth"."audit_log" ADD CONSTRAINT "audit_outcome_chk" CHECK ("auth"."audit_log"."outcome" in ('ok', 'error', 'denied'));--> statement-breakpoint
ALTER TABLE "auth"."audit_log" ADD CONSTRAINT "audit_source_chk" CHECK ("auth"."audit_log"."source" in ('web', 'cron', 'system'));--> statement-breakpoint
-- Registro de actividad de solo añadir: el rol de web (svc_auth) puede leer e insertar, nada más.
REVOKE UPDATE, DELETE, TRUNCATE ON "auth"."audit_log" FROM svc_auth;--> statement-breakpoint
-- Defensa en profundidad: aunque una migración futura vuelva a conceder permisos en bloque (como 0001/0003),
-- solo el dueño de la tabla (o sus funciones SECURITY DEFINER) puede modificar o borrar filas.
CREATE FUNCTION "auth".audit_log_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NOT pg_has_role(current_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER') THEN
    RAISE EXCEPTION 'auth.audit_log is append-only' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER audit_log_append_only BEFORE UPDATE OR DELETE ON "auth"."audit_log"
  FOR EACH ROW EXECUTE FUNCTION "auth".audit_log_guard();--> statement-breakpoint
-- Única vía de borrado: la purga por antigüedad (mínimo 30 días).
CREATE FUNCTION "auth".audit_purge(days integer) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE n integer;
BEGIN
  DELETE FROM auth.audit_log WHERE at < now() - make_interval(days => greatest(days, 30));
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;--> statement-breakpoint
-- Única vía de modificación: anonimizar la traza de una cuenta que YA se borró.
-- actor_id no es FK: las filas sobreviven al borrado y pasan a un id aleatorio, sin IP ni referencia al correo.
CREATE FUNCTION "auth".audit_anonymize(user_id uuid, email_ref text, pseudonym uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE n integer;
BEGIN
  IF EXISTS (SELECT 1 FROM auth.users u WHERE u.id = user_id) THEN
    RAISE EXCEPTION 'the account still exists';
  END IF;
  UPDATE auth.audit_log a SET
    actor_id = CASE WHEN a.actor_id = user_id THEN pseudonym ELSE a.actor_id END,
    ip_hash = CASE WHEN a.actor_id = user_id OR a.target = email_ref THEN NULL ELSE a.ip_hash END,
    target = CASE WHEN a.target = user_id::text THEN pseudonym::text WHEN a.target = email_ref THEN NULL ELSE a.target END
  WHERE a.actor_id = user_id OR a.target = user_id::text OR a.target = email_ref;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION "auth".audit_purge(integer), "auth".audit_anonymize(uuid, text, uuid), "auth".audit_log_guard() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "auth".audit_purge(integer), "auth".audit_anonymize(uuid, text, uuid) TO svc_auth;
