import { S3Client, ListObjectsV2Command, DeleteObjectsCommand } from "@aws-sdk/client-s3";
import "./env";

/**
 * Local SeaweedFS S3 (same settings as apps/vision-svc/src/storage.ts), read from the root .env at runtime.
 * Every photo/avatar of a user lives under u/<userId>/.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const TEST_EMAIL = /^e2e-.*@example\.test$/;

let client: S3Client | undefined;
const bucket = () => process.env.S3_BUCKET ?? "kai-photos";
function s3() {
  if (client) return client;
  const { S3_ENDPOINT, S3_ACCESS_KEY, S3_SECRET_KEY } = process.env;
  if (!S3_ENDPOINT || !S3_ACCESS_KEY || !S3_SECRET_KEY) throw new Error("S3_ENDPOINT / S3_ACCESS_KEY / S3_SECRET_KEY missing (root .env or env vars)");
  // E2E_S3_ENDPOINT overrides it if .env ever points at a Docker-internal host name.
  const endpoint = process.env.E2E_S3_ENDPOINT ?? S3_ENDPOINT;
  return (client = new S3Client({
    endpoint, region: "us-east-1", forcePathStyle: true,
    credentials: { accessKeyId: S3_ACCESS_KEY, secretAccessKey: S3_SECRET_KEY },
  }));
}
export function closeS3() { client?.destroy(); client = undefined; }

/** Deletes every object under u/<userId>/. Refuses anything that is not a bare UUID (no prefix widening). */
export async function deleteUserObjects(userId: string): Promise<number> {
  if (!UUID.test(userId)) throw new Error(`refusing S3 delete for non-UUID id`);
  const Prefix = `u/${userId}/`;
  let token: string | undefined; let n = 0;
  do {
    const page = await s3().send(new ListObjectsV2Command({ Bucket: bucket(), Prefix, ContinuationToken: token }));
    const objs = (page.Contents ?? []).filter((o) => o.Key?.startsWith(Prefix)).map((o) => ({ Key: o.Key! }));
    if (objs.length) { await s3().send(new DeleteObjectsCommand({ Bucket: bucket(), Delete: { Objects: objs, Quiet: true } })); n += objs.length; }
    token = page.NextContinuationToken;
  } while (token);
  return n;
}

/** Lists the user ids that have a u/<id>/ prefix in the bucket. */
export async function listUserPrefixIds(): Promise<string[]> {
  const ids = new Set<string>();
  let token: string | undefined;
  do {
    const page = await s3().send(new ListObjectsV2Command({ Bucket: bucket(), Prefix: "u/", Delimiter: "/", ContinuationToken: token }));
    for (const p of page.CommonPrefixes ?? []) {
      const id = /^u\/([^/]+)\/$/.exec(p.Prefix ?? "")?.[1];
      if (id && UUID.test(id)) ids.add(id);
    }
    token = page.NextContinuationToken;
  } while (token);
  return [...ids];
}

export async function countUserObjects(userId: string): Promise<number> {
  const page = await s3().send(new ListObjectsV2Command({ Bucket: bucket(), Prefix: `u/${userId}/`, MaxKeys: 1000 }));
  return page.KeyCount ?? (page.Contents ?? []).length;
}
