import 'server-only';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

/**
 * S3-compatible object storage (Railway Bucket). Files are private; they are only ever served
 * through short-lived signed URLs issued after a permission check by the caller (brief §13.1).
 */

let client: S3Client | null = null;

function s3(): S3Client {
  client ??= new S3Client({
    region: process.env.BUCKET_REGION ?? 'auto',
    endpoint: process.env.BUCKET_ENDPOINT,
    forcePathStyle: process.env.BUCKET_FORCE_PATH_STYLE === 'true',
    credentials: { accessKeyId: process.env.BUCKET_ACCESS_KEY_ID ?? '', secretAccessKey: process.env.BUCKET_SECRET_ACCESS_KEY ?? '' },
  });
  return client;
}

const bucket = () => {
  const b = process.env.BUCKET_NAME;
  if (!b) throw new Error('BUCKET_NAME is not set');
  return b;
};

export async function putObject(key: string, body: Buffer | Uint8Array, contentType: string) {
  await s3().send(new PutObjectCommand({ Bucket: bucket(), Key: key, Body: body, ContentType: contentType, ServerSideEncryption: process.env.BUCKET_SSE === 'false' ? undefined : 'AES256' }));
  return key;
}

/** Signed download URL. Call only after checking the user may see the record the file belongs to. */
export async function signedDownloadUrl(key: string, fileName: string, expiresInSeconds = 300) {
  return getSignedUrl(s3(), new GetObjectCommand({ Bucket: bucket(), Key: key, ResponseContentDisposition: `attachment; filename="${fileName.replace(/"/g, '')}"` }), { expiresIn: expiresInSeconds });
}

export async function deleteObject(key: string) {
  await s3().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }));
}
