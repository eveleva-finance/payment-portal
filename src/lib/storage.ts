// Object storage adapter.
//
// In the design doc, invoice files live in S3/GCS as the system of record.
// For this demo, Supabase Storage is used purely as an S3-compatible bucket
// (its own SDK / RLS / signed-URL features are not touched) via the plain
// @aws-sdk/client-s3 client. When no S3_* env vars are set (e.g. running
// locally without a Supabase project yet) files fall back to local disk so
// the app still works out of the box.

import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { promises as fs } from 'fs';
import path from 'path';

const bucket = process.env.S3_BUCKET;
const endpoint = process.env.S3_ENDPOINT;
const region = process.env.S3_REGION || 'us-east-1';
const accessKeyId = process.env.S3_ACCESS_KEY_ID;
const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;

const useS3 = Boolean(bucket && endpoint && accessKeyId && secretAccessKey);

const localRoot = path.join(process.cwd(), '.data', 'uploads');

const s3 = useS3
  ? new S3Client({
      region,
      endpoint,
      forcePathStyle: true, // required by Supabase Storage's S3-compatible endpoint
      credentials: { accessKeyId: accessKeyId!, secretAccessKey: secretAccessKey! },
    })
  : null;

export async function putObject(key: string, body: Buffer, contentType: string): Promise<void> {
  if (s3) {
    await s3.send(
      new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType })
    );
    return;
  }
  const filePath = path.join(localRoot, key);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, body);
}

export async function getObject(key: string): Promise<Buffer> {
  if (s3) {
    const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    const chunks: Buffer[] = [];
    const stream = res.Body as NodeJS.ReadableStream;
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  }
  const filePath = path.join(localRoot, key);
  return fs.readFile(filePath);
}

export function storageBackend(): 'supabase-s3' | 'local-disk' {
  return useS3 ? 'supabase-s3' : 'local-disk';
}
