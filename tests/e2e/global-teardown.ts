import { cleanupTestUsers, closeDb, db } from "./support/db";
import { loadRun } from "./support/run";

export default async function globalTeardown() {
  if (process.env.E2E_KEEP_DATA === "1") { console.log("[e2e] E2E_KEEP_DATA=1: test data kept"); return; }
  let prefixes: string[] = [];
  try {
    const run = loadRun();
    prefixes = [...Object.values(run.users).map((u) => u.id), ...run.extraIds].map((id) => id.slice(0, 8));
  } catch { /* no run state */ }
  const r = await cleanupTestUsers();
  // Anonymous audit rows written when a test account deleted itself or was deleted by the test admin.
  if (prefixes.length) await db().query(`delete from auth.audit_log where action in ('delete_account','user_delete') and target = any($1::text[])`, [prefixes]);
  console.log(`[e2e] teardown: removed ${r.users} test users and ${r.invites} invites (S3 photos/avatars of test users are left in the bucket)`);
  await closeDb();
}
