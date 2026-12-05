CREATE SCHEMA IF NOT EXISTS "auth";
--> statement-breakpoint
CREATE SCHEMA IF NOT EXISTS "meal_log";
--> statement-breakpoint
CREATE SCHEMA IF NOT EXISTS "nutrition";
--> statement-breakpoint
CREATE SCHEMA IF NOT EXISTS "profile";
--> statement-breakpoint
CREATE SCHEMA IF NOT EXISTS "vision";
--> statement-breakpoint
CREATE TYPE "auth"."photo_retention" AS ENUM('none', '30d', 'forever');--> statement-breakpoint
CREATE TYPE "auth"."role" AS ENUM('user', 'admin');--> statement-breakpoint
CREATE TYPE "auth"."user_status" AS ENUM('active', 'blocked');--> statement-breakpoint
CREATE TYPE "meal_log"."meal_source" AS ENUM('photo', 'barcode', 'search', 'text', 'manual');--> statement-breakpoint
CREATE TYPE "meal_log"."meal_type" AS ENUM('breakfast', 'lunch', 'dinner', 'snack');--> statement-breakpoint
CREATE TYPE "nutrition"."food_source" AS ENUM('usda', 'off', 'custom');--> statement-breakpoint
CREATE TYPE "profile"."activity" AS ENUM('sedentary', 'light', 'moderate', 'active', 'very_active');--> statement-breakpoint
CREATE TYPE "profile"."goal" AS ENUM('lose', 'maintain', 'gain');--> statement-breakpoint
CREATE TYPE "profile"."sex" AS ENUM('female', 'male');--> statement-breakpoint
CREATE TYPE "vision"."job_status" AS ENUM('queued', 'running', 'done', 'failed');--> statement-breakpoint
CREATE TABLE "auth"."audit_log" (
	"id" uuid PRIMARY KEY NOT NULL,
	"actor_id" uuid,
	"action" text NOT NULL,
	"target" text,
	"ip_hash" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auth"."invites" (
	"id" uuid PRIMARY KEY NOT NULL,
	"code_hash" text NOT NULL,
	"created_by" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"used_by" uuid,
	"used_at" timestamp with time zone,
	CONSTRAINT "invites_code_hash_unique" UNIQUE("code_hash")
);
--> statement-breakpoint
CREATE TABLE "auth"."users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"name" text,
	"role" "auth"."role" DEFAULT 'user' NOT NULL,
	"status" "auth"."user_status" DEFAULT 'active' NOT NULL,
	"timezone" text DEFAULT 'America/Mexico_City' NOT NULL,
	"locale" text DEFAULT 'es' NOT NULL,
	"consent_version" text,
	"consent_at" timestamp with time zone,
	"photo_retention" "auth"."photo_retention" DEFAULT '30d' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "meal_log"."meal_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"meal_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"grams" real NOT NULL,
	"kcal" real NOT NULL,
	"protein_g" real NOT NULL,
	"carbs_g" real NOT NULL,
	"fat_g" real NOT NULL,
	"food_ref" text,
	"ai_confidence" real,
	"user_edited" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "meal_log"."meal_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "meal_log"."meals" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"eaten_at" timestamp with time zone NOT NULL,
	"local_date" date NOT NULL,
	"type" "meal_log"."meal_type" NOT NULL,
	"source" "meal_log"."meal_source" NOT NULL,
	"title" text NOT NULL,
	"photo_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "meal_log"."meals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "meal_log"."water" (
	"user_id" uuid NOT NULL,
	"local_date" date NOT NULL,
	"glasses" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "water_user_day" UNIQUE("user_id","local_date")
);
--> statement-breakpoint
ALTER TABLE "meal_log"."water" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "nutrition"."foods_cache" (
	"id" uuid PRIMARY KEY NOT NULL,
	"source" "nutrition"."food_source" NOT NULL,
	"external_id" text NOT NULL,
	"name" text NOT NULL,
	"per100g" jsonb NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "foods_source_ext" UNIQUE("source","external_id")
);
--> statement-breakpoint
CREATE TABLE "profile"."profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"sex" "profile"."sex" NOT NULL,
	"birth_year" smallint NOT NULL,
	"height_cm" real NOT NULL,
	"activity" "profile"."activity" NOT NULL,
	"goal" "profile"."goal" NOT NULL,
	"weekly_rate_kg" real DEFAULT 0.5 NOT NULL,
	"target_weight_kg" real,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "profile"."profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "profile"."targets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"kcal" smallint NOT NULL,
	"protein_g" smallint NOT NULL,
	"carbs_g" smallint NOT NULL,
	"fat_g" smallint NOT NULL,
	"water_glasses" smallint DEFAULT 8 NOT NULL,
	"from_date" date NOT NULL
);
--> statement-breakpoint
ALTER TABLE "profile"."targets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "profile"."weights" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"date" date NOT NULL,
	"kg" real NOT NULL,
	CONSTRAINT "weights_user_date" UNIQUE("user_id","date")
);
--> statement-breakpoint
ALTER TABLE "profile"."weights" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "vision"."jobs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"status" "vision"."job_status" DEFAULT 'queued' NOT NULL,
	"image_key" text NOT NULL,
	"result" jsonb,
	"model" text,
	"latency_ms" integer,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "vision"."jobs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "auth"."invites" ADD CONSTRAINT "invites_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth"."invites" ADD CONSTRAINT "invites_used_by_users_id_fk" FOREIGN KEY ("used_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_log"."meal_items" ADD CONSTRAINT "meal_items_meal_id_meals_id_fk" FOREIGN KEY ("meal_id") REFERENCES "meal_log"."meals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_actor_idx" ON "auth"."audit_log" USING btree ("actor_id","at");--> statement-breakpoint
CREATE INDEX "items_meal" ON "meal_log"."meal_items" USING btree ("meal_id");--> statement-breakpoint
CREATE INDEX "meals_user_day" ON "meal_log"."meals" USING btree ("user_id","local_date");--> statement-breakpoint
CREATE INDEX "targets_user_from" ON "profile"."targets" USING btree ("user_id","from_date");--> statement-breakpoint
CREATE INDEX "jobs_user_created" ON "vision"."jobs" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE POLICY "owner_only" ON "meal_log"."meal_items" AS PERMISSIVE FOR ALL TO public USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid) WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "owner_only" ON "meal_log"."meals" AS PERMISSIVE FOR ALL TO public USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid) WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "owner_only" ON "meal_log"."water" AS PERMISSIVE FOR ALL TO public USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid) WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "owner_only" ON "profile"."profiles" AS PERMISSIVE FOR ALL TO public USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid) WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "owner_only" ON "profile"."targets" AS PERMISSIVE FOR ALL TO public USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid) WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "owner_only" ON "profile"."weights" AS PERMISSIVE FOR ALL TO public USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid) WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "owner_only" ON "vision"."jobs" AS PERMISSIVE FOR ALL TO public USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid) WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')::uuid);