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

describe('Phase 5 — Non-Blocking LangGraph Evaluation Orchestration & Persistence', () => {
  before(async () => {
    originalStorageDir = env.storageLocalDir;
    originalAiUrl = env.aiServiceUrl;
    originalBackendPublicUrl = env.backendPublicUrl;

    tempStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'smarthire-p5-'));
    env.storageLocalDir = tempStorageDir;

    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    app = createApp();

    await new Promise((resolve) => {
      backendServer = app.listen(0, '127.0.0.1', () => {
        const addr = backendServer.address();
        env.backendPublicUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    mockAiServer = http.createServer(async (req, res) => {
      if (req.headers['x-ai-service-key'] !== env.aiServiceInternalKey) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ detail: { code: 'UNAUTHORIZED_SERVICE' } }));
        return;
      }

      let raw = '';
      for await (const chunk of req) raw += chunk;
      const body = JSON.parse(raw);

      if (req.url === '/api/v1/evaluations/start') {
        res.writeHead(202, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            success: true,
            evaluationRunId: 'run-async-001',
            applicationId: body.applicationId,
            status: 'queued',
            message: 'Queued',
          })
        );

        // Simulate async LangGraph callback after 202 response
        setTimeout(async () => {
          await fetch(body.callbackUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-AI-Service-Key': env.aiServiceInternalKey,
              'X-Evaluation-Token': body.callbackToken,
            },
            body: JSON.stringify({
              success: true,
              applicationId: body.applicationId,
              candidateId: body.candidateId,
              jobId: body.job.jobId,
              evaluationStatus: 'completed',
              finalScore: 70.0,
              manualReviewRequired: false,
              rubricUsed: { demonstrated: 100, mentioned_only: 40, not_found: 0, uncertain: null },
              skillEvaluation: [
                {
                  skill: 'React',
                  status: 'demonstrated',
                  evidence: 'Built React web dashboard',
                  reason: 'Practical React usage',
                  score: 100,
                  weightedContribution: 50,
                  source: { page: 1, section: 'projects' },
                },
                {
                  skill: 'Node.js',
                  status: 'mentioned_only',
                  evidence: 'Skills: Node.js',
                  reason: 'Listed without project proof',
                  score: 40,
                  weightedContribution: 20,
                  source: { page: 1, section: 'skills' },
                },
              ],
              extractedProfile: { skills: ['React', 'Node.js'], projects: [], education: [], experience: [], certifications: [] },
              retryCount: 0,
              validationErrors: [],
              nodeTrace: [
                'resume_processing',
                'resume_extraction',
                'candidate_evaluation',
                'output_validation',
                'scoring',
                'final_evaluation',
              ],
              evaluatedAt: new Date().toISOString(),
            }),
          });
        }, 40);
        return;
      }

      if (req.url === '/api/v1/evaluations/batch') {
        const results = body.candidates.map((c) => ({
          success: true,
          applicationId: c.applicationId,
          candidateId: c.candidateId,
          jobId: body.job.jobId,
          evaluationStatus: 'completed',
          finalScore: 85.0,
          manualReviewRequired: false,
          rubricUsed: { demonstrated: 100, mentioned_only: 40, not_found: 0, uncertain: null },
          skillEvaluation: [],
          extractedProfile: { skills: ['React'], projects: [], education: [], experience: [], certifications: [] },
          retryCount: 0,
          validationErrors: [],
          nodeTrace: ['resume_processing', 'resume_extraction', 'candidate_evaluation', 'output_validation', 'scoring', 'final_evaluation'],
          evaluatedAt: new Date().toISOString(),
        }));

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            success: true,
            jobId: body.job.jobId,
            totalCandidates: results.length,
            completedCount: results.length,
            manualReviewCount: 0,
            failedCount: 0,
            results,
          })
        );
        return;
      }

      res.writeHead(404);
      res.end();
    });

    await new Promise((resolve) => {
      mockAiServer.listen(0, '127.0.0.1', () => {
        env.aiServiceUrl = `http://127.0.0.1:${mockAiServer.address().port}`;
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

  it('triggers non-blocking evaluation, persists callback results, and runs batch job evaluation', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'HR Phase5',
      email: 'hr5@smarthire.ai',
      password: 'Password123!',
    });
    const token = reg.body.data.token;

    const jobRes = await request(app)
      .post('/api/jobs')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Full-Stack React/Node Engineer',
        description: 'Build SmartHire AI React and Node.js applications.',
        experienceRequirement: { minYears: 2, level: 'mid' },
        requiredSkills: ['React', 'Node.js'],
        skillWeights: { React: 50, 'Node.js': 50 },
        openingDate: new Date(Date.now() - 60000).toISOString(),
        closingDate: new Date(Date.now() + 86400000).toISOString(),
        status: 'published',
        slug: 'fullstack-p5-role',
      });
    const jobId = jobRes.body.data.job._id;

    // Candidate submission stays non-blocking (returns 201 with evaluationStatus: pending)
    const applyRes = await request(app)
      .post('/api/applications/apply/fullstack-p5-role')
      .field('fullName', 'Kavya Nair')
      .field('email', 'kavya@example.com')
      .field('phone', '+91 99887 76655')
      .field('consent', 'true')
      .attach('resume', VALID_PDF_BUFFER, {
        filename: 'kavya_cv.pdf',
        contentType: 'application/pdf',
      });
    assert.equal(applyRes.status, 201);
    assert.equal(applyRes.body.data.application.evaluationStatus, 'pending');
    const appId = applyRes.body.data.application.id;

    // Start non-blocking async evaluation -> 202 Accepted immediately
    const startRes = await request(app)
      .post(`/api/applications/${appId}/evaluate`)
      .set('Authorization', `Bearer ${token}`);
    assert.equal(startRes.status, 202);
    assert.equal(startRes.body.data.evaluationStatus, 'queued');

    // Wait briefly for callback delivery & verify persisted result
    let evalRes = null;
    for (let i = 0; i < 20; i += 1) {
      await new Promise((r) => setTimeout(r, 40));
      evalRes = await request(app)
        .get(`/api/applications/${appId}/evaluation`)
        .set('Authorization', `Bearer ${token}`);
      if (evalRes.body.data.evaluationStatus === 'completed') break;
    }

    assert.equal(evalRes.status, 200);
    assert.equal(evalRes.body.data.evaluationStatus, 'completed');
    assert.equal(evalRes.body.data.evaluationResult.finalScore, 70.0);
    assert.equal(evalRes.body.data.evaluationResult.skillEvaluation.length, 2);
    assert.equal(evalRes.body.data.evaluationResult.nodeTrace.length, 6);

    // Batch evaluate all job applications
    const batchRes = await request(app)
      .post(`/api/jobs/${jobId}/evaluate-all`)
      .set('Authorization', `Bearer ${token}`)
      .send({ maxConcurrency: 2 });

    assert.equal(batchRes.status, 200);
    assert.equal(batchRes.body.data.totalCandidates, 1);
    assert.equal(batchRes.body.data.completedCount, 1);

    const afterBatch = await request(app)
      .get(`/api/applications/${appId}/evaluation`)
      .set('Authorization', `Bearer ${token}`);
    assert.equal(afterBatch.body.data.evaluationResult.finalScore, 85.0);
  });
});
