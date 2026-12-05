ALTER TABLE "auth"."login_tokens" ADD COLUMN "code_hash" text;--> statement-breakpoint
ALTER TABLE "auth"."login_tokens" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "auth"."users" ADD COLUMN "daily_email" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "auth"."users" ADD COLUMN "last_digest_on" date;