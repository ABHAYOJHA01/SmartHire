import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import createApp from '../src/app.js';
import Application from '../src/models/Application.js';
import Candidate from '../src/models/Candidate.js';
import Job from '../src/models/Job.js';
import Shortlist from '../src/models/Shortlist.js';
import User from '../src/models/User.js';
import { computeShortlistProposal, rankJobApplications } from '../src/utils/ranking.js';

let mongod;
let app;

describe('Phase 6 — HR Evaluation Dashboard, Ranking, Cutoff Ties & Shortlisting', () => {
  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    app = createApp();
  });

  after(async () => {
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  const seedApplication = async ({ job, hrId, name, email, evaluationStatus, finalScore, skillEvaluation = [] }) => {
    const candidate = await Candidate.create({
      fullName: name,
      email,
      phone: '+1 555 010 0000',
    });

    return Application.create({
      jobId: job._id,
      hrId,
      candidateId: candidate._id,
      candidateDetails: { fullName: name, email, phone: '+1 555 010 0000' },
      consentAccepted: true,
      consentTimestamp: new Date(),
      resume: {
        provider: 'local',
        storageKey: `${job._id}/${email}.pdf`,
        originalName: `${name.replace(/\s+/g, '_')}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: 1024,
      },
      applicationStatus: 'submitted',
      evaluationStatus,
      evaluationResult: {
        finalScore,
        manualReviewRequired: evaluationStatus === 'manual_review',
        manualReviewReason:
          evaluationStatus === 'manual_review' ? 'Ambiguous evidence for Docker' : null,
        skillEvaluation,
        error: evaluationStatus === 'failed' ? 'Corrupt PDF stream' : null,
      },
      submittedAt: new Date(),
    });
  };

  it('computes rankings, excludes failed/pending/manual_review from numeric scores, and detects cutoff ties', () => {
    const mockApps = [
      { _id: 'a1', candidateId: 'c1', candidateDetails: { fullName: 'Top Candidate' }, evaluationStatus: 'completed', evaluationResult: { finalScore: 95 } },
      { _id: 'a2', candidateId: 'c2', candidateDetails: { fullName: 'Tied One' }, evaluationStatus: 'completed', evaluationResult: { finalScore: 80 } },
      { _id: 'a3', candidateId: 'c3', candidateDetails: { fullName: 'Tied Two' }, evaluationStatus: 'completed', evaluationResult: { finalScore: 80 } },
      { _id: 'a4', candidateId: 'c4', candidateDetails: { fullName: 'Lower Candidate' }, evaluationStatus: 'completed', evaluationResult: { finalScore: 60 } },
      { _id: 'a5', candidateId: 'c5', candidateDetails: { fullName: 'Failed Eval' }, evaluationStatus: 'failed', evaluationResult: { finalScore: null, error: 'Parse error' } },
      { _id: 'a6', candidateId: 'c6', candidateDetails: { fullName: 'Pending Eval' }, evaluationStatus: 'pending', evaluationResult: { finalScore: null } },
      { _id: 'a7', candidateId: 'c7', candidateDetails: { fullName: 'Manual Review' }, evaluationStatus: 'manual_review', evaluationResult: { finalScore: null } },
    ];

    const { rankedList, unrankedList } = rankJobApplications(mockApps);
    assert.equal(rankedList.length, 4);
    assert.equal(unrankedList.length, 3);

    // Competition ranking: 1, 2, 2, 4
    assert.deepEqual(
      rankedList.map((r) => [r.candidateName, r.overallScore, r.rank]),
      [
        ['Top Candidate', 95, 1],
        ['Tied One', 80, 2],
        ['Tied Two', 80, 2],
        ['Lower Candidate', 60, 4],
      ]
    );

    // Failed/pending/manual_review MUST NEVER be assigned a score of 0
    assert.ok(unrankedList.every((u) => u.overallScore === null && u.rank === null));

    // Shortlist count = 1 -> no tie
    const noTie = computeShortlistProposal(rankedList, 1);
    assert.equal(noTie.hasTieAtCutoff, false);
    assert.deepEqual(noTie.proposedSelected.map((c) => c.applicationId), ['a1']);

    // Shortlist count = 2 -> tie at score 80 between a2 and a3 (1 remaining slot)
    const tieAt2 = computeShortlistProposal(rankedList, 2);
    assert.equal(tieAt2.hasTieAtCutoff, true);
    assert.equal(tieAt2.cutoffScore, 80);
    assert.equal(tieAt2.remainingSlotsForTie, 1);
    assert.deepEqual(tieAt2.definiteSelected.map((c) => c.applicationId), ['a1']);
    assert.deepEqual(tieAt2.tiedCandidates.map((c) => c.applicationId), ['a2', 'a3']);
  });

  it('serves dashboard metrics, ranking, tie-resolution preview, and persists confirmed shortlist without rejecting others', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'HR Phase6',
      email: 'hr6@smarthire.ai',
      password: 'Password123!',
    });
    const token = reg.body.data.token;
    const hrUser = await User.findOne({ email: 'hr6@smarthire.ai' });

    const job = await Job.create({
      hrId: hrUser._id,
      title: 'Senior Backend Engineer',
      description: 'Build reliable APIs with Node.js, MongoDB, and Docker.',
      experienceRequirement: { minYears: 3, level: 'senior' },
      requiredSkills: ['Node.js', 'MongoDB', 'Docker'],
      skillWeights: [
        { skill: 'Node.js', weight: 50 },
        { skill: 'MongoDB', weight: 30 },
        { skill: 'Docker', weight: 20 },
      ],
      openingDate: new Date(Date.now() - 60000),
      closingDate: new Date(Date.now() + 86400000),
      status: 'published',
      slug: 'senior-backend-p6',
    });

    const appTop = await seedApplication({
      job,
      hrId: hrUser._id,
      name: 'Ananya Top',
      email: 'ananya@example.com',
      evaluationStatus: 'completed',
      finalScore: 100,
    });
    const appTieA = await seedApplication({
      job,
      hrId: hrUser._id,
      name: 'Vikram TieA',
      email: 'vikram@example.com',
      evaluationStatus: 'completed',
      finalScore: 70,
      skillEvaluation: [
        { skill: 'Node.js', status: 'demonstrated', evidence: 'Built Express microservices', reason: 'Strong', score: 100, source: { page: 1, section: 'experience' } },
      ],
    });
    const appTieB = await seedApplication({
      job,
      hrId: hrUser._id,
      name: 'Meera TieB',
      email: 'meera@example.com',
      evaluationStatus: 'completed',
      finalScore: 70,
      skillEvaluation: [
        { skill: 'MongoDB', status: 'demonstrated', evidence: 'Designed MongoDB sharding', reason: 'Strong', score: 100, source: { page: 1, section: 'projects' } },
      ],
    });
    const appFailed = await seedApplication({
      job,
      hrId: hrUser._id,
      name: 'Failed App',
      email: 'failed@example.com',
      evaluationStatus: 'failed',
      finalScore: null,
    });
    const appPending = await seedApplication({
      job,
      hrId: hrUser._id,
      name: 'Pending App',
      email: 'pending@example.com',
      evaluationStatus: 'pending',
      finalScore: null,
    });
    const appManual = await seedApplication({
      job,
      hrId: hrUser._id,
      name: 'Manual App',
      email: 'manual@example.com',
      evaluationStatus: 'manual_review',
      finalScore: null,
    });

    // 1. Summary counts
    const summaryRes = await request(app)
      .get('/api/applications/summary')
      .set('Authorization', `Bearer ${token}`);
    assert.equal(summaryRes.status, 200);
    assert.deepEqual(summaryRes.body.data.summary, {
      totalApplications: 6,
      evaluatedCount: 3,
      pendingCount: 1,
      failedCount: 1,
      manualReviewCount: 1,
    });

    // 2. Job rankings endpoint
    const rankRes = await request(app)
      .get(`/api/jobs/${job._id}/evaluations`)
      .set('Authorization', `Bearer ${token}`);
    assert.equal(rankRes.status, 200);
    assert.equal(rankRes.body.data.rankedCandidates.length, 3);
    assert.equal(rankRes.body.data.unrankedCandidates.length, 3);
    assert.equal(rankRes.body.data.rankedCandidates[1].rank, 2);
    assert.equal(rankRes.body.data.rankedCandidates[2].rank, 2);
    assert.ok(rankRes.body.data.unrankedCandidates.every((u) => u.overallScore === null));

    // 3. Candidate details endpoint
    const detailRes = await request(app)
      .get(`/api/applications/${appTieA._id}/evaluation`)
      .set('Authorization', `Bearer ${token}`);
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.body.data.candidateDetails.fullName, 'Vikram TieA');
    assert.equal(detailRes.body.data.job.title, 'Senior Backend Engineer');
    assert.equal(detailRes.body.data.evaluationResult.skillEvaluation[0].evidence, 'Built Express microservices');

    // 4. Shortlist preview with cutoff tie (count = 2 -> 100 definite, two 70s tied for 1 slot)
    const previewRes = await request(app)
      .post(`/api/jobs/${job._id}/shortlist/preview`)
      .set('Authorization', `Bearer ${token}`)
      .send({ shortlistCount: 2 });
    assert.equal(previewRes.status, 200);
    assert.equal(previewRes.body.data.hasTieAtCutoff, true);
    assert.equal(previewRes.body.data.cutoffScore, 70);
    assert.equal(previewRes.body.data.remainingSlotsForTie, 1);
    assert.equal(previewRes.body.data.definiteSelected.length, 1);
    assert.equal(previewRes.body.data.tiedCandidates.length, 2);

    // 5. Reject unconfirmed shortlist or selecting too many tied candidates
    const unconfirmed = await request(app)
      .post(`/api/jobs/${job._id}/shortlist/confirm`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        shortlistCount: 2,
        selectedApplicationIds: [appTop._id.toString(), appTieA._id.toString()],
        confirm: false,
      });
    assert.equal(unconfirmed.status, 400);
    assert.equal(unconfirmed.body.error.code, 'CONFIRMATION_REQUIRED');

    const tooManyTied = await request(app)
      .post(`/api/jobs/${job._id}/shortlist/confirm`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        shortlistCount: 2,
        selectedApplicationIds: [appTop._id.toString(), appTieA._id.toString(), appTieB._id.toString()],
        confirm: true,
      });
    assert.equal(tooManyTied.status, 400);

    // 6. Confirm HR human decision (selects Ananya Top + Meera TieB)
    const confirmRes = await request(app)
      .post(`/api/jobs/${job._id}/shortlist/confirm`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        shortlistCount: 2,
        selectedApplicationIds: [appTop._id.toString(), appTieB._id.toString()],
        confirm: true,
        notes: 'Selected Meera due to MongoDB sharding project evidence.',
      });
    assert.equal(confirmRes.status, 200);
    assert.equal(confirmRes.body.data.shortlistedCount, 2);

    const savedShortlist = await Shortlist.findOne({ jobId: job._id });
    assert.ok(savedShortlist);
    assert.equal(savedShortlist.hadTieAtCutoff, true);
    assert.equal(savedShortlist.selectedApplicationIds.length, 2);

    // Verify selected are 'shortlisted' and others are NOT auto-rejected!
    const refreshedTop = await Application.findById(appTop._id);
    const refreshedTieB = await Application.findById(appTieB._id);
    const refreshedTieA = await Application.findById(appTieA._id);
    const refreshedFailed = await Application.findById(appFailed._id);
    assert.equal(refreshedTop.applicationStatus, 'shortlisted');
    assert.equal(refreshedTieB.applicationStatus, 'shortlisted');
    assert.equal(refreshedTieA.applicationStatus, 'submitted');
    assert.equal(refreshedFailed.applicationStatus, 'submitted');
    assert.notEqual(refreshedTieA.applicationStatus, 'rejected');
    const pendingStatus = await refreshedPendingOrNull(appPending._id);
    assert.notEqual(pendingStatus, 'rejected');

    async function refreshedPendingOrNull(id) {
      const doc = await Application.findById(id);
      return doc?.applicationStatus;
    }
  });
});
