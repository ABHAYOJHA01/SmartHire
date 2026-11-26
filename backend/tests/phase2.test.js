import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import createApp from '../src/app.js';
import User from '../src/models/User.js';

let mongod;
let app;

const buildValidJobPayload = (overrides = {}) => ({
  title: 'Senior Full-Stack Engineer',
  description:
    'Design and build scalable React, Node.js, and MongoDB services for SmartHire AI candidate intelligence.',
  experienceRequirement: {
    minYears: 3,
    maxYears: 6,
    level: 'senior',
    summary: '3-6 years building MERN and Python microservices',
  },
  requiredSkills: ['React', 'Node.js', 'MongoDB', 'REST APIs', 'Docker'],
  preferredSkills: ['TypeScript', 'LangGraph'],
  skillWeights: {
    React: 25,
    'Node.js': 25,
    MongoDB: 20,
    'REST APIs': 20,
    Docker: 10,
  },
  openingDate: '2026-12-01T09:00:00.000Z',
  closingDate: '2026-12-31T23:59:59.000Z',
  ...overrides,
});

describe('Phase 2 — HR Auth & Job Management API', () => {
  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    app = createApp();
  });

  after(async () => {
    await mongoose.disconnect();
    if (mongod) {
      await mongod.stop();
    }
  });

  let hrAToken = '';
  let hrBToken = '';
  let createdJobId = '';
  let createdJobSlug = '';

  it('registers HR A, hashes password, and never exposes password', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Alice Recruiter',
      email: 'alice@smarthire.ai',
      password: 'StrongPassword123!',
      company: 'SmartHire Labs',
    });

    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    assert.ok(res.body.data.token);
    assert.equal(res.body.data.user.email, 'alice@smarthire.ai');
    assert.equal(res.body.data.user.role, 'hr');
    assert.equal(res.body.data.user.password, undefined);

    const dbUser = await User.findOne({ email: 'alice@smarthire.ai' }).select('+password');
    assert.ok(dbUser);
    assert.notEqual(dbUser.password, 'StrongPassword123!');
    assert.ok(dbUser.password.startsWith('$2'));

    hrAToken = res.body.data.token;
  });

  it('rejects duplicate HR email registration with 409', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Alice Clone',
      email: 'alice@smarthire.ai',
      password: 'StrongPassword123!',
    });

    assert.equal(res.status, 409);
    assert.equal(res.body.success, false);
  });

  it('rejects invalid login credentials and logs in valid HR', async () => {
    const badRes = await request(app).post('/api/auth/login').send({
      email: 'alice@smarthire.ai',
      password: 'WrongPassword!',
    });
    assert.equal(badRes.status, 401);

    const goodRes = await request(app).post('/api/auth/login').send({
      email: 'alice@smarthire.ai',
      password: 'StrongPassword123!',
    });
    assert.equal(goodRes.status, 200);
    assert.ok(goodRes.body.data.token);
    assert.equal(goodRes.body.data.user.password, undefined);
    hrAToken = goodRes.body.data.token;
  });

  it('protects /api/auth/me and /api/jobs from unauthenticated requests', async () => {
    const meRes = await request(app).get('/api/auth/me');
    assert.equal(meRes.status, 401);

    const jobsRes = await request(app).get('/api/jobs');
    assert.equal(jobsRes.status, 401);
  });

  it('rejects job creation when skill weights do not total 100', async () => {
    const res = await request(app)
      .post('/api/jobs')
      .set('Authorization', `Bearer ${hrAToken}`)
      .send(
        buildValidJobPayload({
          skillWeights: {
            React: 30,
            'Node.js': 25,
            MongoDB: 20,
            'REST APIs': 20,
            Docker: 10,
          },
        })
      );

    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'INVALID_SKILL_WEIGHTS');
  });

  it('rejects job creation when closingDate is before openingDate', async () => {
    const res = await request(app)
      .post('/api/jobs')
      .set('Authorization', `Bearer ${hrAToken}`)
      .send(
        buildValidJobPayload({
          openingDate: '2026-12-31T09:00:00.000Z',
          closingDate: '2026-12-01T09:00:00.000Z',
        })
      );

    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  });

  it('creates a job with valid skill weights totaling 100', async () => {
    const res = await request(app)
      .post('/api/jobs')
      .set('Authorization', `Bearer ${hrAToken}`)
      .send(buildValidJobPayload());

    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    const job = res.body.data.job;
    assert.equal(job.title, 'Senior Full-Stack Engineer');
    assert.equal(job.status, 'draft');
    assert.ok(job.slug.startsWith('senior-full-stack-engineer-'));
    assert.equal(job.skillWeights.length, 5);
    const total = job.skillWeights.reduce((acc, w) => acc + w.weight, 0);
    assert.equal(total, 100);

    createdJobId = job._id;
    createdJobSlug = job.slug;
  });

  it('lists HR jobs, views single job, updates, publishes, and closes job', async () => {
    const listRes = await request(app)
      .get('/api/jobs')
      .set('Authorization', `Bearer ${hrAToken}`);
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.count, 1);

    const getRes = await request(app)
      .get(`/api/jobs/${createdJobId}`)
      .set('Authorization', `Bearer ${hrAToken}`);
    assert.equal(getRes.status, 200);
    assert.equal(getRes.body.data.job._id, createdJobId);

    const updateRes = await request(app)
      .put(`/api/jobs/${createdJobId}`)
      .set('Authorization', `Bearer ${hrAToken}`)
      .send({
        title: 'Staff Full-Stack Engineer',
        requiredSkills: ['React', 'Node.js', 'MongoDB'],
        skillWeights: [
          { skill: 'React', weight: 40 },
          { skill: 'Node.js', weight: 40 },
          { skill: 'MongoDB', weight: 20 },
        ],
      });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.body.data.job.title, 'Staff Full-Stack Engineer');

    const pubRes = await request(app)
      .patch(`/api/jobs/${createdJobId}/publish`)
      .set('Authorization', `Bearer ${hrAToken}`);
    assert.equal(pubRes.status, 200);
    assert.equal(pubRes.body.data.job.status, 'published');

    const publicRes = await request(app).get(`/api/jobs/public/${createdJobSlug}`);
    assert.equal(publicRes.status, 200);
    assert.equal(publicRes.body.data.job.slug, createdJobSlug);

    const closeRes = await request(app)
      .patch(`/api/jobs/${createdJobId}/close`)
      .set('Authorization', `Bearer ${hrAToken}`);
    assert.equal(closeRes.status, 200);
    assert.equal(closeRes.body.data.job.status, 'closed');
  });

  it('prevents another HR from accessing or modifying HR A jobs', async () => {
    const regB = await request(app).post('/api/auth/register').send({
      name: 'Bob Recruiter',
      email: 'bob@othercompany.com',
      password: 'BobPassword123!',
      company: 'Other Corp',
    });
    assert.equal(regB.status, 201);
    hrBToken = regB.body.data.token;

    const listB = await request(app)
      .get('/api/jobs')
      .set('Authorization', `Bearer ${hrBToken}`);
    assert.equal(listB.status, 200);
    assert.equal(listB.body.count, 0);

    const getOther = await request(app)
      .get(`/api/jobs/${createdJobId}`)
      .set('Authorization', `Bearer ${hrBToken}`);
    assert.equal(getOther.status, 403);

    const updateOther = await request(app)
      .put(`/api/jobs/${createdJobId}`)
      .set('Authorization', `Bearer ${hrBToken}`)
      .send({ title: 'Hijacked Job' });
    assert.equal(updateOther.status, 403);

    const pubOther = await request(app)
      .patch(`/api/jobs/${createdJobId}/publish`)
      .set('Authorization', `Bearer ${hrBToken}`);
    assert.equal(pubOther.status, 403);
  });

  it('revokes JWT on logout so replayed tokens are rejected', async () => {
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${hrAToken}`);
    assert.equal(logoutRes.status, 200);

    const replayRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${hrAToken}`);
    assert.equal(replayRes.status, 401);
    assert.equal(replayRes.body.error.code, 'TOKEN_REVOKED');
  });
});
