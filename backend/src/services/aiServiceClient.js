import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';

export const checkAiServiceHealth = async () => {
  const targetUrl = `${env.aiServiceUrl}/health`;
  const startedAt = Date.now();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), env.aiServiceTimeoutMs);

  try {
    const response = await fetch(targetUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    const latencyMs = Date.now() - startedAt;
    const rawBody = await response.text();
    let parsedBody = null;
    try {
      parsedBody = rawBody ? JSON.parse(rawBody) : null;
    } catch {
      parsedBody = { raw: rawBody };
    }

    if (!response.ok) {
      return {
        status: 'degraded',
        reachable: true,
        httpStatus: response.status,
        url: targetUrl,
        latencyMs,
        data: parsedBody,
        error: `AI service responded with HTTP ${response.status}`,
      };
    }

    return {
      status: 'ok',
      reachable: true,
      httpStatus: response.status,
      url: targetUrl,
      latencyMs,
      data: parsedBody,
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const isTimeout = err.name === 'AbortError';
    return {
      status: 'unreachable',
      reachable: false,
      httpStatus: null,
      url: targetUrl,
      latencyMs,
      data: null,
      error: isTimeout
        ? `AI service request timed out after ${env.aiServiceTimeoutMs}ms`
        : err.message,
    };
  } finally {
    clearTimeout(timeoutId);
  }
};

export const signResumeFetchToken = ({ applicationId, storageKey }) => {
  if (!env.aiServiceInternalKey) {
    throw new AppError(
      'AI_SERVICE_INTERNAL_KEY is not configured on backend.',
      500,
      'AI_CONFIG_ERROR'
    );
  }
  return jwt.sign(
    {
      purpose: 'resume_fetch',
      appId: String(applicationId),
      key: storageKey,
    },
    env.aiServiceInternalKey,
    { expiresIn: '15m' }
  );
};

export const signEvaluationCallbackToken = ({ applicationId }) => {
  if (!env.aiServiceInternalKey) {
    throw new AppError(
      'AI_SERVICE_INTERNAL_KEY is not configured on backend.',
      500,
      'AI_CONFIG_ERROR'
    );
  }
  return jwt.sign(
    {
      purpose: 'evaluation_callback',
      appId: String(applicationId),
    },
    env.aiServiceInternalKey,
    { expiresIn: '15m' }
  );
};

export const verifyEvaluationCallbackToken = (token, expectedAppId) => {
  if (!env.aiServiceInternalKey) {
    throw new AppError('AI internal auth is not configured.', 500, 'AI_CONFIG_ERROR');
  }
  try {
    const decoded = jwt.verify(token, env.aiServiceInternalKey);
    if (decoded.purpose !== 'evaluation_callback' || decoded.appId !== String(expectedAppId)) {
      throw new AppError('Invalid evaluation callback token scope.', 403, 'FORBIDDEN');
    }
    return decoded;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError('Invalid or expired evaluation callback token.', 401, 'UNAUTHORIZED');
  }
};

export const verifyResumeFetchToken = (token, expectedAppId) => {
  if (!env.aiServiceInternalKey) {
    throw new AppError('AI internal auth is not configured.', 500, 'AI_CONFIG_ERROR');
  }
  try {
    const decoded = jwt.verify(token, env.aiServiceInternalKey);
    if (decoded.purpose !== 'resume_fetch' || decoded.appId !== String(expectedAppId)) {
      throw new AppError('Invalid resume fetch token scope.', 403, 'FORBIDDEN');
    }
    return decoded;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError('Invalid or expired resume fetch token.', 401, 'UNAUTHORIZED');
  }
};

const postJsonToAiService = async (path, body) => {
  if (!env.aiServiceInternalKey) {
    throw new AppError(
      'AI_SERVICE_INTERNAL_KEY is not configured on backend.',
      500,
      'AI_CONFIG_ERROR'
    );
  }

  const targetUrl = `${env.aiServiceUrl}${path}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), env.aiProcessTimeoutMs);

  try {
    const response = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-AI-Service-Key': env.aiServiceInternalKey,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const detail = data?.detail || {};
      const message =
        detail.message || data?.message || `AI service returned HTTP ${response.status}`;
      const code = detail.code || 'AI_PROCESSING_ERROR';
      throw new AppError(message, response.status, code, detail);
    }

    return data;
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err.name === 'AbortError') {
      throw new AppError(
        `AI processing timed out after ${env.aiProcessTimeoutMs}ms`,
        504,
        'AI_TIMEOUT'
      );
    }
    throw new AppError(`AI service communication error: ${err.message}`, 502, 'AI_UNREACHABLE');
  } finally {
    clearTimeout(timeoutId);
  }
};

export const processApplicationInAiService = async ({
  applicationId,
  candidateId,
  jobId,
  resumeReference,
}) => {
  return postJsonToAiService('/api/v1/applications/process', {
    applicationId: String(applicationId),
    candidateId: String(candidateId),
    jobId: String(jobId),
    resumeReference,
  });
};

export const queryCandidateEvidenceInAiService = async ({
  candidateId,
  jobId,
  applicationId,
  query,
  topK = 5,
}) => {
  return postJsonToAiService('/api/v1/rag/query', {
    candidateId: String(candidateId),
    jobId: String(jobId),
    applicationId: applicationId ? String(applicationId) : undefined,
    query,
    topK,
  });
};

export const startEvaluationInAiService = async (payload) => {
  return postJsonToAiService('/api/v1/evaluations/start', payload);
};

export const runEvaluationInAiService = async (payload) => {
  return postJsonToAiService('/api/v1/evaluations/run', payload);
};

export const batchEvaluateInAiService = async (payload) => {
  return postJsonToAiService('/api/v1/evaluations/batch', payload);
};

export const generateExcelReportInAiService = async (payload) => {
  if (!env.aiServiceInternalKey) {
    throw new AppError(
      'AI_SERVICE_INTERNAL_KEY is not configured on backend.',
      500,
      'AI_CONFIG_ERROR'
    );
  }

  const targetUrl = `${env.aiServiceUrl}/api/v1/reports/excel`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), env.aiProcessTimeoutMs);

  try {
    const response = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'X-AI-Service-Key': env.aiServiceInternalKey,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errJson = await response.json().catch(() => null);
      const message =
        errJson?.detail?.message ||
        errJson?.message ||
        `Excel report generation failed with HTTP ${response.status}`;
      throw new AppError(message, response.status, 'EXCEL_REPORT_ERROR');
    }

    const arrayBuffer = await response.arrayBuffer();
    return Buffer.from(arrayBuffer);
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(`AI service Excel error: ${err.message}`, 502, 'AI_UNREACHABLE');
  } finally {
    clearTimeout(timeoutId);
  }
};
