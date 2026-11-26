import dotenv from 'dotenv';

dotenv.config();

const normalizeServiceUrl = (rawUrl) => {
  const trimmed = (rawUrl || 'http://127.0.0.1:8000').trim().replace(/\/+$/, '');
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  return `http://${trimmed}`;
};

const parseCorsOrigins = (rawOrigins) => {
  if (!rawOrigins) {
    return ['http://localhost:5173'];
  }
  return rawOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
};

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,
  mongodbUri: process.env.MONGODB_URI || '',
  jwtSecret:
    process.env.JWT_SECRET ||
    (process.env.NODE_ENV === 'production' ? '' : 'smarthire-dev-secret-change-in-production'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  corsOrigins: parseCorsOrigins(process.env.CORS_ORIGIN),
  aiServiceUrl: normalizeServiceUrl(process.env.AI_SERVICE_URL),
  aiServiceTimeoutMs: Number(process.env.AI_SERVICE_TIMEOUT_MS) || 5000,
  aiProcessTimeoutMs: Number(process.env.AI_PROCESS_TIMEOUT_MS) || 60000,
  aiServiceInternalKey:
    process.env.AI_SERVICE_INTERNAL_KEY ||
    (process.env.NODE_ENV === 'production' ? '' : 'smarthire-local-internal-ai-key'),
  backendPublicUrl: (
    process.env.BACKEND_PUBLIC_URL ||
    process.env.RENDER_EXTERNAL_URL ||
    'http://127.0.0.1:5000'
  )
    .trim()
    .replace(/\/+$/, ''),
  autoTriggerEvaluation: process.env.AUTO_TRIGGER_EVALUATION === 'true',
  storageProvider: (process.env.STORAGE_PROVIDER || 'local').trim().toLowerCase(),
  storageLocalDir: process.env.STORAGE_LOCAL_DIR || './storage/resumes',
  maxResumeSizeBytes: (Number(process.env.MAX_RESUME_SIZE_MB) || 5) * 1024 * 1024,
  s3: {
    bucket: process.env.S3_BUCKET || '',
    region: process.env.S3_REGION || 'us-east-1',
    endpoint: process.env.S3_ENDPOINT || '',
    accessKeyId: process.env.S3_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '',
  },
};
