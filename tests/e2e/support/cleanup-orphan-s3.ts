/**
 * One-off: deletes S3 prefixes u/<id>/ whose <id> no longer exists in auth.users (left by earlier e2e runs,
 * before teardown removed photos). Prints counts only. Dry run unless --apply.
 *   ../../node_modules/.pnpm/node_modules/.bin/tsx support/cleanup-orphan-s3.ts [--apply]
 */
import { closeDb, db } from "./db";
import { closeS3, countUserObjects, deleteUserObjects, listUserPrefixIds } from "./s3";

async function main() {
  const apply = process.argv.includes("--apply");
  const ids = await listUserPrefixIds();
  const { rows } = await db().query(`select id::text from auth.users where id = any($1::uuid[])`, [ids]);
  const existing = new Set(rows.map((r) => r.id as string));
  const orphans = ids.filter((id) => !existing.has(id));
  // SeaweedFS keeps empty directories as prefixes, so report object counts too.
  let objects = 0;
  for (const id of orphans) objects += apply ? await deleteUserObjects(id) : await countUserObjects(id);
  console.log(`prefixes: ${ids.length}, with existing user: ${existing.size}, orphan: ${orphans.length}, ` +
    (apply ? `objects deleted: ${objects}` : `orphan objects: ${objects} (dry run, pass --apply to delete)`));
}

main().catch((e) => { console.error((e as Error).message); process.exitCode = 1; }).finally(async () => { closeS3(); await closeDb(); });
