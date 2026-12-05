ALTER TABLE "auth"."invites" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "auth"."invites" ADD COLUMN "note" text;--> statement-breakpoint
ALTER TABLE "auth"."invites" ADD COLUMN "revoked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "auth"."invites" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "auth"."users" ADD COLUMN "last_login_at" timestamp with time zone;