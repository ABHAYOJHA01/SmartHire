import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import createApp from '../src/app.js';
import { env } from '../src/config/env.js';
import Application from '../src/models/Application.js';

let mongod;
let app;
let tempStorageDir;
let originalStorageDir;

const VALID_PDF_BUFFER = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n%%EOF\n');
const VALID_DOCX_BUFFER = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);
const SPOOFED_PDF_BUFFER = Buffer.from('not a real pdf binary payload');

const createJobPayload = (overrides = {}) => ({
  title: 'Backend Platform Engineer',
  description:
    'Build distributed Node.js APIs, MongoDB schemas, and Python AI integrations for SmartHire.',
  experienceRequirement: {
    minYears: 2,
    maxYears: 5,
    level: 'mid',
  },
  requiredSkills: ['Node.js', 'MongoDB', 'REST APIs'],
  preferredSkills: ['Docker'],
  skillWeights: {
    'Node.js': 40,
    MongoDB: 35,
    'REST APIs': 25,
  },
  openingDate: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
  closingDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  status: 'published',
  ...overrides,
});

describe('Phase 3 — Candidate Application Portal & Resume Storage', () => {
  before(async () => {
    originalStorageDir = env.storageLocalDir;
    tempStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'smarthire-resumes-'));
    env.storageLocalDir = tempStorageDir;

    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    app = createApp();
  });

  after(async () => {
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
    env.storageLocalDir = originalStorageDir;
    if (tempStorageDir) {
      await fs.rm(tempStorageDir, { recursive: true, force: true });
    }
  });

  let hrAToken = '';
  let hrBToken = '';
  let openJob = null;
  let secondJob = null;
  let upcomingJob = null;
  let expiredJob = null;
  let draftJob = null;
  let firstAppId = '';
  let firstCandidateId = '';

  it('sets up HR users and jobs across draft, upcoming, open, and expired windows', async () => {
    const regA = await request(app).post('/api/auth/register').send({
      name: 'HR Alpha',
      email: 'alpha@smarthire.ai',
      password: 'Password123!',
    });
    assert.equal(regA.status, 201);
    hrAToken = regA.body.data.token;

    const regB = await request(app).post('/api/auth/register').send({
      name: 'HR Beta',
      email: 'beta@smarthire.ai',
      password: 'Password123!',
    });
    assert.equal(regB.status, 201);
    hrBToken = regB.body.data.token;

    const resOpen = await request(app)
      .post('/api/jobs')
      .set('Authorization', `Bearer ${hrAToken}`)
      .send(createJobPayload({ title: 'Open Backend Role', slug: 'open-backend-role' }));
    assert.equal(resOpen.status, 201);
    openJob = resOpen.body.data.job;

    const resSecond = await request(app)
      .post('/api/jobs')
      .set('Authorization', `Bearer ${hrAToken}`)
      .send(createJobPayload({ title: 'Second Backend Role', slug: 'second-backend-role' }));
    assert.equal(resSecond.status, 201);
    secondJob = resSecond.body.data.job;

    const resUpcoming = await request(app)
      .post('/api/jobs')
      .set('Authorization', `Bearer ${hrAToken}`)
      .send(
        createJobPayload({
          title: 'Upcoming Role',
          slug: 'upcoming-role',
          openingDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
          closingDate: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString(),
        })
      );
    assert.equal(resUpcoming.status, 201);
    upcomingJob = resUpcoming.body.data.job;

    const resExpired = await request(app)
      .post('/api/jobs')
      .set('Authorization', `Bearer ${hrAToken}`)
      .send(
        createJobPayload({
          title: 'Expired Role',
          slug: 'expired-role',
          openingDate: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(),
          closingDate: new Date(Date.now() - 60 * 1000).toISOString(),
        })
      );
    assert.equal(resExpired.status, 201);
    expiredJob = resExpired.body.data.job;

    const resDraft = await request(app)
      .post('/api/jobs')
      .set('Authorization', `Bearer ${hrAToken}`)
      .send(createJobPayload({ title: 'Draft Role', slug: 'draft-role', status: 'draft' }));
    assert.equal(resDraft.status, 201);
    draftJob = resDraft.body.data.job;
  });

  it('enforces public job visibility and recruitment window states (upcoming, open, closed)', async () => {
    const draftRes = await request(app).get(`/api/jobs/public/${draftJob.slug}`);
    assert.equal(draftRes.status, 404);

    const upRes = await request(app).get(`/api/jobs/public/${upcomingJob.slug}`);
    assert.equal(upRes.status, 200);
    assert.equal(upRes.body.data.applicationWindow.state, 'upcoming');
    assert.equal(upRes.body.data.applicationWindow.canApply, false);

    const openRes = await request(app).get(`/api/jobs/public/${openJob.slug}`);
    assert.equal(openRes.status, 200);
    assert.equal(openRes.body.data.applicationWindow.state, 'open');
    assert.equal(openRes.body.data.applicationWindow.canApply, true);

    const expRes = await request(app).get(`/api/jobs/public/${expiredJob.slug}`);
    assert.equal(expRes.status, 200);
    assert.equal(expRes.body.data.applicationWindow.state, 'closed');
    assert.equal(expRes.body.data.applicationWindow.canApply, false);
  });

  it('rejects applications outside the recruitment window (upcoming & expired)', async () => {
    const upApply = await request(app)
      .post(`/api/applications/apply/${upcomingJob.slug}`)
      .field('fullName', 'Jane Candidate')
      .field('email', 'jane@example.com')
      .field('phone', '+1 555 010 2030')
      .field('consent', 'true')
      .attach('resume', VALID_PDF_BUFFER, {
        filename: 'jane_cv.pdf',
        contentType: 'application/pdf',
      });
    assert.equal(upApply.status, 403);
    assert.equal(upApply.body.error.code, 'APPLICATION_WINDOW_NOT_OPEN');

    const expApply = await request(app)
      .post(`/api/applications/apply/${expiredJob.slug}`)
      .field('fullName', 'Jane Candidate')
      .field('email', 'jane@example.com')
      .field('phone', '+1 555 010 2030')
      .field('consent', 'true')
      .attach('resume', VALID_PDF_BUFFER, {
        filename: 'jane_cv.pdf',
        contentType: 'application/pdf',
      });
    assert.equal(expApply.status, 403);
    assert.equal(expApply.body.error.code, 'APPLICATION_WINDOW_CLOSED');
  });

  it('rejects invalid file types, spoofed PDF magic bytes, oversized files, and missing consent', async () => {
    const badExt = await request(app)
      .post(`/api/applications/apply/${openJob.slug}`)
      .field('fullName', 'Bad File')
      .field('email', 'badfile@example.com')
      .field('phone', '+1 555 010 1111')
      .field('consent', 'true')
      .attach('resume', Buffer.from('plain text'), {
        filename: 'resume.txt',
        contentType: 'text/plain',
      });
    assert.equal(badExt.status, 400);
    assert.equal(badExt.body.error.code, 'INVALID_FILE_TYPE');

    const spoofed = await request(app)
      .post(`/api/applications/apply/${openJob.slug}`)
      .field('fullName', 'Spoofed File')
      .field('email', 'spoof@example.com')
      .field('phone', '+1 555 010 2222')
      .field('consent', 'true')
      .attach('resume', SPOOFED_PDF_BUFFER, {
        filename: 'fake.pdf',
        contentType: 'application/pdf',
      });
    assert.equal(spoofed.status, 400);
    assert.equal(spoofed.body.error.code, 'INVALID_FILE_SIGNATURE');

    const tooBig = await request(app)
      .post(`/api/applications/apply/${openJob.slug}`)
      .field('fullName', 'Big File')
      .field('email', 'big@example.com')
      .field('phone', '+1 555 010 3333')
      .field('consent', 'true')
      .attach('resume', Buffer.alloc(env.maxResumeSizeBytes + 1024, 0x41), {
        filename: 'huge.pdf',
        contentType: 'application/pdf',
      });
    assert.equal(tooBig.status, 400);
    assert.equal(tooBig.body.error.code, 'FILE_TOO_LARGE');

    const noConsent = await request(app)
      .post(`/api/applications/apply/${openJob.slug}`)
      .field('fullName', 'No Consent')
      .field('email', 'noconsent@example.com')
      .field('phone', '+1 555 010 4444')
      .field('consent', 'false')
      .attach('resume', VALID_PDF_BUFFER, {
        filename: 'cv.pdf',
        contentType: 'application/pdf',
      });
    assert.equal(noConsent.status, 400);
    assert.equal(noConsent.body.error.code, 'CONSENT_REQUIRED');
  });

  it('submits valid PDF and DOCX applications, stores files outside MongoDB, and blocks duplicates', async () => {
    const pdfRes = await request(app)
      .post(`/api/applications/apply/${openJob.slug}`)
      .field('fullName', 'Rohan Verma')
      .field('email', 'Rohan.Verma@Example.com')
      .field('phone', '+91 98765 43210')
      .field('consent', 'true')
      .attach('resume', VALID_PDF_BUFFER, {
        filename: '../evil_path/rohan_resume.pdf',
        contentType: 'application/pdf',
      });

    assert.equal(pdfRes.status, 201);
    assert.equal(pdfRes.body.success, true);
    assert.equal(pdfRes.body.data.application.candidateDetails.email, 'rohan.verma@example.com');
    assert.equal(pdfRes.body.data.application.applicationStatus, 'submitted');
    assert.equal(pdfRes.body.data.application.evaluationStatus, 'pending');
    firstAppId = pdfRes.body.data.application.id;
    firstCandidateId = pdfRes.body.data.application.candidateId;

    // Verify stored in filesystem & only storage reference is in MongoDB
    const savedDoc = await Application.findById(firstAppId).lean();
    assert.equal(savedDoc.resume.provider, 'local');
    assert.equal(savedDoc.resume.originalName, 'rohan_resume.pdf');
    assert.equal(savedDoc.resume.buffer, undefined);
    const storedFilePath = path.join(tempStorageDir, savedDoc.resume.storageKey);
    const storedBytes = await fs.readFile(storedFilePath);
    assert.deepEqual(storedBytes, VALID_PDF_BUFFER);

    // Duplicate email to same job must be rejected (409)
    const dupRes = await request(app)
      .post(`/api/applications/apply/${openJob.slug}`)
      .field('fullName', 'Rohan Duplicate')
      .field('email', 'rohan.verma@example.com')
      .field('phone', '+91 98765 43210')
      .field('consent', 'true')
      .attach('resume', VALID_PDF_BUFFER, {
        filename: 'rohan_v2.pdf',
        contentType: 'application/pdf',
      });
    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.body.error.code, 'DUPLICATE_APPLICATION');

    // Same candidate applying to a SECOND job with DOCX succeeds and reuses candidateId
    const docxRes = await request(app)
      .post(`/api/applications/apply/${secondJob.slug}`)
      .field('fullName', 'Rohan Verma')
      .field('email', 'rohan.verma@example.com')
      .field('phone', '+91 98765 43210')
      .field('consent', 'true')
      .attach('resume', VALID_DOCX_BUFFER, {
        filename: 'rohan_cv.docx',
        contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
    assert.equal(docxRes.status, 201);
    assert.equal(docxRes.body.data.application.candidateId, firstCandidateId);
  });

  it('keeps existing applications available after job closes and enforces HR ownership', async () => {
    const closeRes = await request(app)
      .patch(`/api/jobs/${openJob._id}/close`)
      .set('Authorization', `Bearer ${hrAToken}`);
    assert.equal(closeRes.status, 200);
    assert.equal(closeRes.body.data.job.status, 'closed');

    // New applications to closed job must be rejected
    const afterCloseApply = await request(app)
      .post(`/api/applications/apply/${openJob.slug}`)
      .field('fullName', 'Late Applicant')
      .field('email', 'late@example.com')
      .field('phone', '+1 555 999 0000')
      .field('consent', 'true')
      .attach('resume', VALID_PDF_BUFFER, {
        filename: 'late.pdf',
        contentType: 'application/pdf',
      });
    assert.equal(afterCloseApply.status, 403);
    assert.equal(afterCloseApply.body.error.code, 'APPLICATION_WINDOW_CLOSED');

    // Existing applications & job applicationCount remain available to Owner HR
    const jobsList = await request(app)
      .get('/api/jobs')
      .set('Authorization', `Bearer ${hrAToken}`);
    assert.equal(jobsList.status, 200);
    const closedJobInList = jobsList.body.data.jobs.find((j) => j._id === openJob._id);
    assert.equal(closedJobInList.applicationCount, 1);

    const jobApps = await request(app)
      .get(`/api/applications/job/${openJob._id}`)
      .set('Authorization', `Bearer ${hrAToken}`);
    assert.equal(jobApps.status, 200);
    assert.equal(jobApps.body.count, 1);
    assert.equal(jobApps.body.data.applications[0].evaluationStatus, 'pending');

    const resumeDownload = await request(app)
      .get(`/api/applications/${firstAppId}/resume`)
      .set('Authorization', `Bearer ${hrAToken}`);
    assert.equal(resumeDownload.status, 200);
    assert.deepEqual(resumeDownload.body, VALID_PDF_BUFFER);

    // Other HR cannot list or download HR A's applications
    const otherJobApps = await request(app)
      .get(`/api/applications/job/${openJob._id}`)
      .set('Authorization', `Bearer ${hrBToken}`);
    assert.equal(otherJobApps.status, 403);

    const otherResume = await request(app)
      .get(`/api/applications/${firstAppId}/resume`)
      .set('Authorization', `Bearer ${hrBToken}`);
    assert.equal(otherResume.status, 403);
  });
});
