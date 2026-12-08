-- Vaciado de datos de contraseña heredados (el login por contraseña ya no existe). Aditivo e idempotente: no elimina columnas (se quitan en una versión posterior).
-- El código anterior nunca exige password_hash no nulo. Revertir los datos solo es posible con el respaldo previo al despliegue.
UPDATE "auth"."users" SET "password_hash" = NULL, "password_updated_at" = NULL, "failed_logins" = 0, "must_change_password" = false
WHERE "password_hash" IS NOT NULL OR "password_updated_at" IS NOT NULL OR "must_change_password" = true;
