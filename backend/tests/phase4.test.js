import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs/promises';
import http from 'http';
import os from 'os';
import path from 'path';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import createApp from '../src/app.js';
import { env } from '../src/config/env.js';

let mongod;
let app;
let backendServer;
let mockAiServer;
let tempStorageDir;
let originalStorageDir;
let originalAiUrl;
let originalBackendPublicUrl;

const VALID_PDF_BUFFER = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n%%EOF\n');

describe('Phase 4 — Node.js <-> FastAPI Authorized Resume Processing Integration', () => {
  let receivedAiPayload = null;
  let fetchedBytesByAi = null;

  before(async () => {
    originalStorageDir = env.storageLocalDir;
    originalAiUrl = env.aiServiceUrl;
    originalBackendPublicUrl = env.backendPublicUrl;

    tempStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'smarthire-p4-'));
    env.storageLocalDir = tempStorageDir;

    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    app = createApp();

    // Start real Express HTTP server so mock FastAPI can fetch the authorized resume URL
    await new Promise((resolve) => {
      backendServer = app.listen(0, '127.0.0.1', () => {
        const addr = backendServer.address();
        env.backendPublicUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    // Start mock FastAPI server verifying X-AI-Service-Key + authorized resume fetch
    mockAiServer = http.createServer(async (req, res) => {
      const apiKey = req.headers['x-ai-service-key'];
      if (apiKey !== env.aiServiceInternalKey) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ detail: { code: 'UNAUTHORIZED_SERVICE', message: 'Bad key' } }));
        return;
      }

      let raw = '';
      for await (const chunk of req) raw += chunk;
      const body = JSON.parse(raw);

      if (req.url === '/api/v1/applications/process') {
        receivedAiPayload = body;
        // Fetch resume bytes from Node's authorized internal URL
        const fetchRes = await fetch(body.resumeReference.downloadUrl, {
          headers: {
            'X-AI-Service-Key': env.aiServiceInternalKey,
            'X-Resume-Token': body.resumeReference.authToken,
          },
        });
        assert.equal(fetchRes.status, 200);
        fetchedBytesByAi = Buffer.from(await fetchRes.arrayBuffer());

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            success: true,
            status: 'processed',
            applicationId: body.applicationId,
            candidateId: body.candidateId,
            jobId: body.jobId,
            fileType: 'pdf',
            pageCount: 1,
            chunkCount: 3,
            collectionName: 'resume_evidence',
            extractionStatus: 'completed',
            extractedProfile: {
              skills: ['Node.js', 'MongoDB', 'FastAPI'],
              projects: [],
              education: [],
              experience: [],
              certifications: [],
            },
            chunksPreview: [],
          })
        );
        return;
      }

      if (req.url === '/api/v1/rag/query') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            success: true,
            candidateId: body.candidateId,
            jobId: body.jobId,
            applicationId: body.applicationId,
            query: body.query,
            count: 1,
            results: [
              {
                id: `${body.applicationId}_chunk_0`,
                text: 'Experience with Node.js and FastAPI',
                distance: 0.12,
                metadata: {
                  application_id: body.applicationId,
                  candidate_id: body.candidateId,
                  job_id: body.jobId,
                  page_number: 1,
                  section: 'experience',
                  chunk_index: 0,
                },
              },
            ],
          })
        );
        return;
      }

      res.writeHead(404);
      res.end();
    });

    await new Promise((resolve) => {
      mockAiServer.listen(0, '127.0.0.1', () => {
        const addr = mockAiServer.address();
        env.aiServiceUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
    if (backendServer) await new Promise((r) => backendServer.close(r));
    if (mockAiServer) await new Promise((r) => mockAiServer.close(r));
    env.storageLocalDir = originalStorageDir;
    env.aiServiceUrl = originalAiUrl;
    env.backendPublicUrl = originalBackendPublicUrl;
    if (tempStorageDir) await fs.rm(tempStorageDir, { recursive: true, force: true });
  });

  it('sends applicationId and authorized resume reference (never OS path) to FastAPI and stores RAG results', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'HR Phase4',
      email: 'hr4@smarthire.ai',
      password: 'Password123!',
    });
    assert.equal(reg.status, 201);
    const hrToken = reg.body.data.token;

    const jobRes = await request(app)
      .post('/api/jobs')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({
        title: 'AI Backend Engineer',
        description: 'Build FastAPI, LangChain, and Node.js RAG pipelines for recruitment.',
        experienceRequirement: { minYears: 2, level: 'mid' },
        requiredSkills: ['Node.js', 'FastAPI'],
        skillWeights: { 'Node.js': 50, FastAPI: 50 },
        openingDate: new Date(Date.now() - 60000).toISOString(),
        closingDate: new Date(Date.now() + 86400000).toISOString(),
        status: 'published',
        slug: 'ai-backend-engineer-p4',
      });
    assert.equal(jobRes.status, 201);

    const applyRes = await request(app)
      .post('/api/applications/apply/ai-backend-engineer-p4')
      .field('fullName', 'Neha Patel')
      .field('email', 'neha@example.com')
      .field('phone', '+91 98111 22334')
      .field('consent', 'true')
      .attach('resume', VALID_PDF_BUFFER, {
        filename: 'neha_cv.pdf',
        contentType: 'application/pdf',
      });
    assert.equal(applyRes.status, 201);
    const appId = applyRes.body.data.application.id;

    // Internal endpoint must reject public requests without X-AI-Service-Key + token
    const unauthInternal = await request(app).get(`/api/applications/internal/${appId}/resume`);
    assert.equal(unauthInternal.status, 401);

    // Trigger authorized processing from HR endpoint
    const procRes = await request(app)
      .post(`/api/applications/${appId}/process`)
      .set('Authorization', `Bearer ${hrToken}`);

    assert.equal(procRes.status, 200);
    assert.equal(procRes.body.data.application.processingStatus, 'processed');
    assert.equal(procRes.body.data.application.ragMetadata.chunkCount, 3);
    assert.deepEqual(procRes.body.data.application.extractedProfile.skills, [
      'Node.js',
      'MongoDB',
      'FastAPI',
    ]);
    assert.ok(receivedAiPayload.resumeReference.downloadUrl.includes(`/api/applications/internal/${appId}/resume`));
    assert.equal(receivedAiPayload.resumeReference.filePath, undefined);
    assert.deepEqual(fetchedBytesByAi, VALID_PDF_BUFFER);

    // Query candidate-specific RAG evidence through protected HR endpoint
    const evRes = await request(app)
      .post(`/api/applications/${appId}/evidence`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ query: 'FastAPI experience', topK: 3 });

    assert.equal(evRes.status, 200);
    assert.equal(evRes.body.data.count, 1);
    assert.equal(evRes.body.data.results[0].metadata.application_id, appId);
  });
});
