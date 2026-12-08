import {
  S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, CreateBucketCommand,
  ListObjectsV2Command, DeleteObjectsCommand,
} from "@aws-sdk/client-s3";
import { S3_REGION } from "./config";

const Bucket = process.env.S3_BUCKET ?? "kai-photos";
const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT, region: S3_REGION, forcePathStyle: true,
  credentials: { accessKeyId: process.env.S3_ACCESS_KEY!, secretAccessKey: process.env.S3_SECRET_KEY! },
});

export async function ensureBucket() {
  try { await s3.send(new CreateBucketCommand({ Bucket })); } catch { /* ya existe */ }
}

/** Toda foto vive bajo u/{userId}/: así se valida la propiedad y se borra todo de un usuario. */
export const userPrefix = (userId: string) => `u/${userId}/`;
export const ownsKey = (userId: string, key: string) => key.startsWith(userPrefix(userId)) && !key.includes("..");

export const putPhoto = (Key: string, Body: Buffer) =>
  s3.send(new PutObjectCommand({ Bucket, Key, Body, ContentType: "image/webp" }));

export async function getPhoto(Key: string) {
  const r = await s3.send(new GetObjectCommand({ Bucket, Key }));
  return Buffer.from(await r.Body!.transformToByteArray());
}

export const deletePhoto = (Key: string) => s3.send(new DeleteObjectCommand({ Bucket, Key }));

export async function deleteUserPhotos(userId: string) {
  let token: string | undefined; let n = 0;
  do {
    const page = await s3.send(new ListObjectsV2Command({ Bucket, Prefix: userPrefix(userId), ContinuationToken: token }));
    const objs = (page.Contents ?? []).map((o) => ({ Key: o.Key! }));
    if (objs.length) { await s3.send(new DeleteObjectsCommand({ Bucket, Delete: { Objects: objs } })); n += objs.length; }
    token = page.NextContinuationToken;
  } while (token);
  return n;
}

/**
 * Retención: borra las fotos del usuario subidas antes de `before` (la foto de perfil nunca).
 * También limpia fotos huérfanas (análisis que no llegaron a guardarse).
 */
export async function deleteUserPhotosBefore(userId: string, before: Date, keep: (key: string) => boolean = () => false) {
  let token: string | undefined; let n = 0;
  do {
    const page = await s3.send(new ListObjectsV2Command({ Bucket, Prefix: userPrefix(userId), ContinuationToken: token }));
    const objs = (page.Contents ?? [])
      .filter((o) => o.Key && o.LastModified && o.LastModified < before && !keep(o.Key))
      .map((o) => ({ Key: o.Key! }));
    if (objs.length) { await s3.send(new DeleteObjectsCommand({ Bucket, Delete: { Objects: objs } })); n += objs.length; }
    token = page.NextContinuationToken;
  } while (token);
  return n;
}
