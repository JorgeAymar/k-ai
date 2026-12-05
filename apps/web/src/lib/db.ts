import "server-only";
import { createDb } from "@kai/db";
import * as authSchema from "@kai/db/schema/auth";

// `web` solo accede al schema auth, con su propio rol (svc_auth).
const g = globalThis as unknown as { __kaiDb?: ReturnType<typeof createDb<typeof authSchema>> };
export const db = (g.__kaiDb ??= createDb(process.env.DATABASE_URL_AUTH!, authSchema));
export { authSchema };
