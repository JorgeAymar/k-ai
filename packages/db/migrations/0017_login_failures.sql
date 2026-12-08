-- Bloqueo por (correo, IP): un fallo por fila. El bloqueo de cuenta global sigue en users.locked_until.
CREATE TABLE IF NOT EXISTS "auth"."login_failures" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"ip_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "login_failures_email_ip_created_idx" ON "auth"."login_failures" USING btree ("email","ip_hash","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "login_failures_created_idx" ON "auth"."login_failures" USING btree ("created_at");--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "auth"."login_failures" TO svc_auth;
