import { defineConfig } from "drizzle-kit";

// Las migraciones las corre el usuario administrador; los servicios usan roles sin BYPASSRLS.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema/*.ts",
  out: "./migrations",
  schemaFilter: ["auth", "profile", "meal_log", "vision", "nutrition"],
  dbCredentials: { url: process.env.DATABASE_ADMIN_URL! },
  strict: true,
});
