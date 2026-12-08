import { cleanupTestUsers, closeDb, db } from "./support/db";
import { loadRun } from "./support/run";
import { closeS3, deleteUserObjects } from "./support/s3";

export default async function globalTeardown() {
  if (process.env.E2E_KEEP_DATA === "1") { console.log("[e2e] E2E_KEEP_DATA=1: test data kept"); return; }
  let prefixes: string[] = [];
  try {
    const run = loadRun();
    prefixes = [...Object.values(run.users).map((u) => u.id), ...run.extraIds].map((id) => id.slice(0, 8));
  } catch { /* no run state */ }
  // cleanupTestUsers collects the ids of e2e-*@example.test users before deleting their rows.
  const r = await cleanupTestUsers();
  // Anonymous audit rows written when a test account deleted itself or was deleted by the test admin.
  // Deleted accounts keep an anonymised trail under a random id: remove that too.
  if (prefixes.length) {
    await db().query(`delete from auth.audit_log where actor_id in (
      select case when action = 'user_delete' then (meta->>'id')::uuid else actor_id end from auth.audit_log
      where action in ('delete_account','user_delete') and target = any($1::text[]))`, [prefixes]);
    await db().query(`delete from auth.audit_log where action in ('delete_account','user_delete') and target = any($1::text[])`, [prefixes]);
  }
  // Photos/avatars of those test users (u/<id>/ only).
  let objects = 0;
  try {
    for (const id of r.ids) objects += await deleteUserObjects(id);
  } catch (e) {
    console.warn(`[e2e] teardown: S3 cleanup failed: ${(e as Error).message}`);
  } finally { closeS3(); }
  console.log(`[e2e] teardown: removed ${r.users} test users, ${r.invites} invites and ${objects} S3 objects`);
  await closeDb();
}
