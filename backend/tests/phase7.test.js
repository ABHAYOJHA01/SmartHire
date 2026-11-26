import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import createApp from '../src/app.js';
import { env } from '../src/config/env.js';
import Application from '../src/models/Application.js';
import Candidate from '../src/models/Candidate.js';
import Job from '../src/models/Job.js';
import User from '../src/models/User.js';

let mongod;
let app;
let mockAiServer;
let originalAiUrl;

describe('Phase 7 — Authorized Excel Report Download Endpoint', () => {
  let receivedPayload = null;

  before(async () => {
    originalAiUrl = env.aiServiceUrl;
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    app = createApp();

    mockAiServer = http.createServer(async (req, res) => {
      if (req.headers['x-ai-service-key'] !== env.aiServiceInternalKey) {
        res.writeHead(401);
        res.end();
        return;
      }

      let raw = '';
      for await (const chunk of req) raw += chunk;
      receivedPayload = JSON.parse(raw);

      if (req.url === '/api/v1/reports/excel') {
        const fakeXlsx = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);
        res.writeHead(200, {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });
        res.end(fakeXlsx);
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
    if (mockAiServer) await new Promise((r) => mockAiServer.close(r));
    env.aiServiceUrl = originalAiUrl;
  });

  it('enforces HR auth & ownership and streams XLSX report from FastAPI', async () => {
    const regA = await request(app).post('/api/auth/register').send({
      name: 'HR Owner',
      email: 'owner7@smarthire.ai',
      password: 'Password123!',
    });
    const tokenA = regA.body.data.token;
    const hrA = await User.findOne({ email: 'owner7@smarthire.ai' });

    const regB = await request(app).post('/api/auth/register').send({
      name: 'HR Other',
      email: 'other7@smarthire.ai',
      password: 'Password123!',
    });
    const tokenB = regB.body.data.token;

    const job = await Job.create({
      hrId: hrA._id,
      title: 'Platform Engineer',
      description: 'Build cloud-native APIs and React dashboards.',
      experienceRequirement: { minYears: 2, level: 'mid' },
      requiredSkills: ['React', 'Node.js'],
      skillWeights: [
        { skill: 'React', weight: 50 },
        { skill: 'Node.js', weight: 50 },
      ],
      openingDate: new Date(Date.now() - 60000),
      closingDate: new Date(Date.now() + 86400000),
      status: 'published',
      slug: 'platform-engineer-p7',
    });

    const cand = await Candidate.create({
      fullName: 'Riya Gupta',
      email: 'riya@example.com',
      phone: '+91 90000 00000',
    });

    await Application.create({
      jobId: job._id,
      hrId: hrA._id,
      candidateId: cand._id,
      candidateDetails: {
        fullName: 'Riya Gupta',
        email: 'riya@example.com',
        phone: '+91 90000 00000',
      },
      consentAccepted: true,
      consentTimestamp: new Date(),
      resume: {
        provider: 'local',
        storageKey: `${job._id}/riya.pdf`,
        originalName: 'riya.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 1024,
      },
      applicationStatus: 'shortlisted',
      evaluationStatus: 'completed',
      evaluationResult: {
        finalScore: 100,
        skillEvaluation: [
          {
            skill: 'React',
            status: 'demonstrated',
            evidence: 'Built React portal',
            reason: 'Proven',
            score: 100,
            weightedContribution: 50,
            source: { page: 1, section: 'projects' },
          },
          {
            skill: 'Node.js',
            status: 'demonstrated',
            evidence: 'Built Node API',
            reason: 'Proven',
            score: 100,
            weightedContribution: 50,
            source: { page: 1, section: 'experience' },
          },
        ],
      },
      hrDecision: { decision: 'shortlisted', decidedBy: hrA._id, decidedAt: new Date() },
      submittedAt: new Date(),
    });

    // Unauthenticated -> 401
    const unauth = await request(app).get(`/api/jobs/${job._id}/export/excel`);
    assert.equal(unauth.status, 401);

    // Non-owner HR -> 403
    const forbidden = await request(app)
      .get(`/api/jobs/${job._id}/export/excel`)
      .set('Authorization', `Bearer ${tokenB}`);
    assert.equal(forbidden.status, 403);

    // Owner HR -> 200 XLSX stream
    const ok = await request(app)
      .get(`/api/jobs/${job._id}/export/excel`)
      .set('Authorization', `Bearer ${tokenA}`)
      .buffer(true);

    assert.equal(ok.status, 200);
    assert.equal(
      ok.headers['content-type'],
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    assert.ok(ok.headers['content-disposition'].includes('platform-engineer-p7-evaluations-report.xlsx'));
    assert.equal(receivedPayload.job.title, 'Platform Engineer');
    assert.equal(receivedPayload.summary.shortlistedCount, 1);
    assert.equal(receivedPayload.candidates[0].hrDecision, 'Shortlisted');
  });
});
