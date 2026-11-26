import crypto from 'crypto';
import fs from 'fs/promises';
import { createReadStream } from 'fs';
import path from 'path';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { env } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';

let cachedS3Client = null;

const getS3Client = () => {
  if (cachedS3Client) return cachedS3Client;
  if (!env.s3.bucket || !env.s3.accessKeyId || !env.s3.secretAccessKey) {
    throw new AppError(
      'S3 storage provider is selected but S3 credentials/bucket are not configured.',
      500,
      'STORAGE_CONFIG_ERROR'
    );
  }
  cachedS3Client = new S3Client({
    region: env.s3.region,
    ...(env.s3.endpoint ? { endpoint: env.s3.endpoint, forcePathStyle: true } : {}),
    credentials: {
      accessKeyId: env.s3.accessKeyId,
      secretAccessKey: env.s3.secretAccessKey,
    },
  });
  return cachedS3Client;
};

const getLocalBaseDir = () => path.resolve(env.storageLocalDir);

const resolveSafeLocalPath = (storageKey) => {
  const baseDir = getLocalBaseDir();
  const resolved = path.resolve(baseDir, storageKey);
  if (!resolved.startsWith(baseDir + path.sep) && resolved !== baseDir) {
    throw new AppError('Invalid storage path detected.', 400, 'INVALID_STORAGE_KEY');
  }
  return resolved;
};

export const saveResumeFile = async ({ jobId, buffer, extension, mimeType }) => {
  const uniqueName = `${Date.now()}-${crypto.randomUUID()}${extension}`;
  const storageKey = `${jobId}/${uniqueName}`;

  if (env.storageProvider === 's3') {
    const client = getS3Client();
    await client.send(
      new PutObjectCommand({
        Bucket: env.s3.bucket,
        Key: `resumes/${storageKey}`,
        Body: buffer,
        ContentType: mimeType,
      })
    );
    return { provider: 's3', storageKey: `resumes/${storageKey}` };
  }

  const targetPath = resolveSafeLocalPath(storageKey);
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, buffer, { flag: 'wx' });

  return { provider: 'local', storageKey };
};

export const getResumeStream = async ({ provider, storageKey }) => {
  if (provider === 's3') {
    const client = getS3Client();
    const response = await client.send(
      new GetObjectCommand({
        Bucket: env.s3.bucket,
        Key: storageKey,
      })
    );
    return response.Body;
  }

  const targetPath = resolveSafeLocalPath(storageKey);
  await fs.access(targetPath);
  return createReadStream(targetPath);
};

export const deleteResumeFile = async ({ provider, storageKey }) => {
  if (!storageKey) return;
  try {
    if (provider === 's3') {
      const client = getS3Client();
      await client.send(
        new DeleteObjectCommand({
          Bucket: env.s3.bucket,
          Key: storageKey,
        })
      );
      return;
    }

    const targetPath = resolveSafeLocalPath(storageKey);
    await fs.unlink(targetPath);
  } catch {
    // Best-effort cleanup on rollback
  }
};
