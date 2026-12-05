-- Un schema y un rol por servicio: cada servicio solo ve sus tablas.
-- Las contraseñas reales se cambian con ALTER ROLE en producción (ver README).
CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS profile;
CREATE SCHEMA IF NOT EXISTS meal_log;
CREATE SCHEMA IF NOT EXISTS nutrition;
CREATE SCHEMA IF NOT EXISTS vision;

DO $$
DECLARE s text;
BEGIN
  FOREACH s IN ARRAY ARRAY['auth','profile','meal_log','nutrition','vision'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'svc_' || s) THEN
      -- NOBYPASSRLS: las políticas de Row Level Security siempre aplican.
      EXECUTE format('CREATE ROLE %I LOGIN PASSWORD %L NOBYPASSRLS', 'svc_' || s, 'dev_' || s);
    END IF;
    EXECUTE format('GRANT USAGE, CREATE ON SCHEMA %I TO %I', s, 'svc_' || s);
    EXECUTE format('ALTER ROLE %I SET search_path = %I', 'svc_' || s, s);
  END LOOP;
END $$;

REVOKE ALL ON SCHEMA public FROM PUBLIC;
