/** Entorno de la instalación (APP_ENV en .env): dev = localhost, qa = servidor de pruebas, prod = producción. */
export type AppEnv = "dev" | "qa" | "prod";
const raw = process.env.APP_ENV;
export const APP_ENV: AppEnv = raw === "prod" || raw === "qa" ? raw : raw === "dev" ? "dev" : process.env.NODE_ENV === "production" ? "prod" : "dev";
export const IS_PROD = APP_ENV === "prod";
