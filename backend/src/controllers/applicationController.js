import path from 'path';
import crypto from 'crypto';
import mongoose from 'mongoose';
import Application from '../models/Application.js';
import Candidate from '../models/Candidate.js';
import Job from '../models/Job.js';
import { env } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';
import { validateResumeBuffer } from '../middleware/uploadMiddleware.js';
import { deleteResumeFile, getResumeStream, saveResumeFile } from '../services/storageService.js';
import {
  batchEvaluateInAiService,
  processApplicationInAiService,
  queryCandidateEvidenceInAiService,
  signEvaluationCallbackToken,
  signResumeFetchToken,
  startEvaluationInAiService,
  verifyEvaluationCallbackToken,
  verifyResumeFetchToken,
} from '../services/aiServiceClient.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[+\d][\d\s().-]{6,25}$/;

export const computeApplicationWindow = (job, now = new Date()) => {
  if (!job || job.status === 'draft') {
    return {
      state: 'unavailable',
      canApply: false,
      message: 'This job posting is not currently available.',
    };
  }

  if (job.status === 'closed') {
    return {
      state: 'closed',
      canApply: false,
      message: 'Applications for this position have closed.',
    };
  }

  const opening = new Date(job.openingDate);
  const closing = new Date(job.closingDate);

  if (now < opening) {
    return {
      state: 'upcoming',
      canApply: false,
      message: `Applications will open on ${opening.toUTCString()}.`,
    };
  }

  if (now > closing) {
    return {
      state: 'closed',
      canApply: false,
      message: 'The application deadline for this position has passed.',
    };
  }

  return {
    state: 'open',
    canApply: true,
    message: 'Accepting applications.',
  };
};

export const submitApplication = async (req, res, next) => {
  let savedFileRef = null;

  try {
    const slug = (req.params.jobSlug || '').trim().toLowerCase();
    const job = await Job.findOne({ slug });

    if (!job || job.status === 'draft') {
      throw new AppError('Job posting not found or not published.', 404, 'JOB_NOT_FOUND');
    }

    const windowStatus = computeApplicationWindow(job);
    if (!windowStatus.canApply) {
      const code =
        windowStatus.state === 'upcoming'
          ? 'APPLICATION_WINDOW_NOT_OPEN'
          : 'APPLICATION_WINDOW_CLOSED';
      throw new AppError(windowStatus.message, 403, code, { window: windowStatus });
    }

    const { fullName, email, phone, consent } = req.body || {};

    if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
      throw new AppError('Full name must be at least 2 characters.', 400, 'VALIDATION_ERROR');
    }

    if (!email || typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
      throw new AppError('A valid email address is required.', 400, 'VALIDATION_ERROR');
    }

    if (!phone || typeof phone !== 'string' || !PHONE_REGEX.test(phone.trim())) {
      throw new AppError('A valid phone number is required.', 400, 'VALIDATION_ERROR');
    }

    const consentAccepted = consent === true || consent === 'true' || consent === 'on';
    if (!consentAccepted) {
      throw new AppError(
        'Consent is required to submit your application.',
        400,
        'CONSENT_REQUIRED'
      );
    }

    // Validate resume buffer & magic bytes before saving
    const extension = validateResumeBuffer(req.file);

    const normalizedEmail = email.trim().toLowerCase();
    const trimmedName = fullName.trim();
    const trimmedPhone = phone.trim();

    // Enforce duplicate application policy (one application per email per job)
    const existingApplication = await Application.findOne({
      jobId: job._id,
      'candidateDetails.email': normalizedEmail,
    });

    if (existingApplication) {
      throw new AppError(
        'You have already submitted an application for this position using this email address.',
        409,
        'DUPLICATE_APPLICATION'
      );
    }

    // Upsert candidate profile so a candidate keeps a single Candidate ID across different jobs
    let candidate = await Candidate.findOne({ email: normalizedEmail });
    if (!candidate) {
      candidate = await Candidate.create({
        fullName: trimmedName,
        email: normalizedEmail,
        phone: trimmedPhone,
      });
    } else {
      candidate.fullName = trimmedName;
      candidate.phone = trimmedPhone;
      await candidate.save();
    }

    // Save resume binary to persistent storage (never stored inside MongoDB)
    savedFileRef = await saveResumeFile({
      jobId: job._id.toString(),
      buffer: req.file.buffer,
      extension,
      mimeType: req.file.mimetype,
    });

    const application = await Application.create({
      jobId: job._id,
      hrId: job.hrId,
      candidateId: candidate._id,
      candidateDetails: {
        fullName: trimmedName,
        email: normalizedEmail,
        phone: trimmedPhone,
      },
      consentAccepted: true,
      consentTimestamp: new Date(),
      resume: {
        provider: savedFileRef.provider,
        storageKey: savedFileRef.storageKey,
        originalName: path.basename(req.file.originalname || `resume${extension}`),
        mimeType: req.file.mimetype,
        sizeBytes: req.file.size,
      },
      applicationStatus: 'submitted',
      evaluationStatus: 'pending',
      submittedAt: new Date(),
    });

    res.status(201).json({
      success: true,
      message: 'Application submitted successfully',
      data: {
        application: {
          id: application._id,
          jobId: application.jobId,
          candidateId: application.candidateId,
          candidateDetails: application.candidateDetails,
          applicationStatus: application.applicationStatus,
          evaluationStatus: application.evaluationStatus,
          submittedAt: application.submittedAt,
          resume: {
            originalName: application.resume.originalName,
            sizeBytes: application.resume.sizeBytes,
          },
        },
      },
    });

    // Non-blocking background evaluation trigger when enabled (never delays candidate response)
    if (env.autoTriggerEvaluation) {
      setImmediate(async () => {
        try {
          const payload = buildEvaluatePayload(application, job);
          await startEvaluationInAiService(payload);
          await Application.findByIdAndUpdate(application._id, { evaluationStatus: 'queued' });
        } catch (bgErr) {
          console.warn(
            `[eval] Non-blocking auto-trigger skipped for ${application._id}: ${bgErr.message}`
          );
        }
      });
    }
  } catch (err) {
    if (savedFileRef) {
      await deleteResumeFile(savedFileRef);
    }
    if (err.code === 11000) {
      return next(
        new AppError(
          'You have already submitted an application for this position.',
          409,
          'DUPLICATE_APPLICATION'
        )
      );
    }
    next(err);
  }
};

export const getHrApplications = async (req, res, next) => {
  try {
    const { jobId, status, search } = req.query;
    const filter = { hrId: req.user._id };

    if (jobId) {
      if (!mongoose.Types.ObjectId.isValid(jobId)) {
        throw new AppError('Invalid jobId filter.', 400, 'INVALID_ID');
      }
      filter.jobId = jobId;
    }

    if (
      typeof status === 'string' &&
      ['submitted', 'under_review', 'shortlisted', 'rejected'].includes(status.toLowerCase())
    ) {
      filter.applicationStatus = status.toLowerCase();
    }

    if (typeof search === 'string' && search.trim()) {
      const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { 'candidateDetails.fullName': { $regex: escaped, $options: 'i' } },
        { 'candidateDetails.email': { $regex: escaped, $options: 'i' } },
      ];
    }

    const applications = await Application.find(filter)
      .populate('jobId', 'title slug status openingDate closingDate')
      .sort({ submittedAt: -1 });

    res.status(200).json({
      success: true,
      count: applications.length,
      data: { applications },
    });
  } catch (err) {
    next(err);
  }
};

export const getApplicationsByJob = async (req, res, next) => {
  try {
    const { jobId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(jobId)) {
      throw new AppError('Invalid job ID format.', 400, 'INVALID_ID');
    }

    const job = await Job.findById(jobId);
    if (!job) {
      throw new AppError('Job not found.', 404, 'JOB_NOT_FOUND');
    }
    if (job.hrId.toString() !== req.user._id.toString()) {
      throw new AppError('You do not have permission to view applications for this job.', 403, 'FORBIDDEN');
    }

    const applications = await Application.find({ jobId: job._id }).sort({ submittedAt: -1 });

    res.status(200).json({
      success: true,
      count: applications.length,
      data: {
        job: {
          id: job._id,
          title: job.title,
          slug: job.slug,
          status: job.status,
        },
        applications,
      },
    });
  } catch (err) {
    next(err);
  }
};

export const downloadApplicationResume = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid application ID format.', 400, 'INVALID_ID');
    }

    const application = await Application.findById(id);
    if (!application) {
      throw new AppError('Application not found.', 404, 'APPLICATION_NOT_FOUND');
    }

    if (application.hrId.toString() !== req.user._id.toString()) {
      throw new AppError('You do not have permission to access this resume.', 403, 'FORBIDDEN');
    }

    const stream = await getResumeStream(application.resume);
    const safeFilename = path.basename(application.resume.originalName).replace(/["\r\n]/g, '');

    res.setHeader('Content-Type', application.resume.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    stream.pipe(res);
  } catch (err) {
    if (err.code === 'ENOENT') {
      return next(new AppError('Resume file not found in storage.', 404, 'RESUME_NOT_FOUND'));
    }
    next(err);
  }
};

export const streamInternalResume = async (req, res, next) => {
  try {
    const providedKey = req.headers['x-ai-service-key'] || '';
    const expectedKey = env.aiServiceInternalKey || '';
    if (
      !expectedKey ||
      typeof providedKey !== 'string' ||
      providedKey.length !== expectedKey.length ||
      !crypto.timingSafeEqual(Buffer.from(providedKey), Buffer.from(expectedKey))
    ) {
      throw new AppError('Unauthorized internal service request.', 401, 'UNAUTHORIZED_SERVICE');
    }

    const resumeToken = req.headers['x-resume-token'] || req.query.token;
    if (!resumeToken || typeof resumeToken !== 'string') {
      throw new AppError('Missing authorized resume token.', 401, 'UNAUTHORIZED');
    }

    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid application ID format.', 400, 'INVALID_ID');
    }

    const decoded = verifyResumeFetchToken(resumeToken, id);
    const application = await Application.findById(id);
    if (!application) {
      throw new AppError('Application not found.', 404, 'APPLICATION_NOT_FOUND');
    }

    if (decoded.key !== application.resume.storageKey) {
      throw new AppError('Resume token does not match stored file.', 403, 'FORBIDDEN');
    }

    const stream = await getResumeStream(application.resume);
    res.setHeader('Content-Type', application.resume.mimeType);
    stream.pipe(res);
  } catch (err) {
    if (err.code === 'ENOENT') {
      return next(new AppError('Resume file not found in storage.', 404, 'RESUME_NOT_FOUND'));
    }
    next(err);
  }
};

export const processApplicationResume = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid application ID format.', 400, 'INVALID_ID');
    }

    const application = await Application.findById(id);
    if (!application) {
      throw new AppError('Application not found.', 404, 'APPLICATION_NOT_FOUND');
    }

    if (application.hrId.toString() !== req.user._id.toString()) {
      throw new AppError(
        'You do not have permission to process this application.',
        403,
        'FORBIDDEN'
      );
    }

    application.processingStatus = 'processing';
    application.processingError = '';
    await application.save();

    const authToken = signResumeFetchToken({
      applicationId: application._id,
      storageKey: application.resume.storageKey,
    });

    const downloadUrl = `${env.backendPublicUrl}/api/applications/internal/${application._id}/resume`;

    try {
      const aiResult = await processApplicationInAiService({
        applicationId: application._id,
        candidateId: application.candidateId,
        jobId: application.jobId,
        resumeReference: {
          downloadUrl,
          authToken,
          originalName: application.resume.originalName,
          mimeType: application.resume.mimeType,
        },
      });

      application.processingStatus = 'processed';
      application.processingError = '';
      application.extractedProfile = aiResult.extractedProfile || {};
      application.ragMetadata = {
        chunkCount: aiResult.chunkCount || 0,
        pageCount: aiResult.pageCount || 0,
        fileType: aiResult.fileType || '',
        collectionName: aiResult.collectionName || '',
        extractionStatus: aiResult.extractionStatus || '',
        processedAt: new Date(),
      };
      await application.save();

      res.status(200).json({
        success: true,
        message: 'Application resume parsed, chunked, and indexed for RAG.',
        data: {
          application,
          aiResult,
        },
      });
    } catch (aiErr) {
      const isOcr = aiErr.code === 'OCR_REQUIRED';
      application.processingStatus = isOcr ? 'ocr_required' : 'failed';
      application.processingError = aiErr.message || 'Resume processing failed.';
      await application.save();
      throw aiErr;
    }
  } catch (err) {
    next(err);
  }
};

export const queryApplicationEvidence = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { query, topK } = req.body || {};

    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid application ID format.', 400, 'INVALID_ID');
    }

    if (!query || typeof query !== 'string' || query.trim().length < 2) {
      throw new AppError('A search query of at least 2 characters is required.', 400, 'VALIDATION_ERROR');
    }

    const application = await Application.findById(id);
    if (!application) {
      throw new AppError('Application not found.', 404, 'APPLICATION_NOT_FOUND');
    }

    if (application.hrId.toString() !== req.user._id.toString()) {
      throw new AppError(
        'You do not have permission to retrieve evidence for this application.',
        403,
        'FORBIDDEN'
      );
    }

    const ragResult = await queryCandidateEvidenceInAiService({
      candidateId: application.candidateId,
      jobId: application.jobId,
      applicationId: application._id,
      query: query.trim(),
      topK: Number(topK) || 5,
    });

    res.status(200).json({
      success: true,
      data: ragResult,
    });
  } catch (err) {
    next(err);
  }
};

const assertValidInternalServiceKey = (req) => {
  const providedKey = req.headers['x-ai-service-key'] || '';
  const expectedKey = env.aiServiceInternalKey || '';
  if (
    !expectedKey ||
    typeof providedKey !== 'string' ||
    providedKey.length !== expectedKey.length ||
    !crypto.timingSafeEqual(Buffer.from(providedKey), Buffer.from(expectedKey))
  ) {
    throw new AppError('Unauthorized internal service request.', 401, 'UNAUTHORIZED_SERVICE');
  }
};

const buildEvaluatePayload = (application, job, { includeCallback = true } = {}) => {
  const resumeToken = signResumeFetchToken({
    applicationId: application._id,
    storageKey: application.resume.storageKey,
  });

  const payload = {
    applicationId: application._id.toString(),
    candidateId: application.candidateId.toString(),
    job: {
      jobId: job._id.toString(),
      title: job.title,
      description: job.description,
      minYearsExperience: job.experienceRequirement?.minYears ?? null,
      experienceLevel: job.experienceRequirement?.level ?? null,
      skillWeights: (job.skillWeights || []).map((sw) => ({
        skill: sw.skill,
        weight: sw.weight,
      })),
    },
    resumeReference: {
      downloadUrl: `${env.backendPublicUrl}/api/applications/internal/${application._id}/resume`,
      authToken: resumeToken,
      originalName: application.resume.originalName,
      mimeType: application.resume.mimeType,
    },
  };

  if (includeCallback) {
    payload.callbackUrl = `${env.backendPublicUrl}/api/applications/internal/${application._id}/evaluation-result`;
    payload.callbackToken = signEvaluationCallbackToken({ applicationId: application._id });
  }

  return payload;
};

const applyEvaluationResultToDocument = (application, result) => {
  const allowedStatuses = ['completed', 'manual_review', 'failed'];
  const nextStatus = allowedStatuses.includes(result.evaluationStatus)
    ? result.evaluationStatus
    : 'failed';

  application.evaluationStatus = nextStatus;
  application.processingStatus =
    nextStatus === 'completed' || nextStatus === 'manual_review'
      ? result.error?.includes('OCR')
        ? 'ocr_required'
        : 'processed'
      : 'failed';

  if (result.extractedProfile) {
    application.extractedProfile = result.extractedProfile;
  }

  application.evaluationResult = {
    finalScore: result.finalScore ?? null,
    manualReviewRequired: Boolean(result.manualReviewRequired),
    manualReviewReason: result.manualReviewReason || null,
    skillEvaluation: result.skillEvaluation || [],
    rubricUsed: result.rubricUsed || null,
    retryCount: Number(result.retryCount || 0),
    validationErrors: result.validationErrors || [],
    nodeTrace: result.nodeTrace || [],
    evaluatedAt: result.evaluatedAt ? new Date(result.evaluatedAt) : new Date(),
    error: result.error || null,
  };
};

export const startCandidateEvaluation = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid application ID format.', 400, 'INVALID_ID');
    }

    const application = await Application.findById(id);
    if (!application) {
      throw new AppError('Application not found.', 404, 'APPLICATION_NOT_FOUND');
    }

    if (application.hrId.toString() !== req.user._id.toString()) {
      throw new AppError(
        'You do not have permission to evaluate this application.',
        403,
        'FORBIDDEN'
      );
    }

    const job = await Job.findById(application.jobId);
    if (!job) {
      throw new AppError('Associated job posting not found.', 404, 'JOB_NOT_FOUND');
    }

    const payload = buildEvaluatePayload(application, job, { includeCallback: true });
    if (req.body?.rubric) payload.rubric = req.body.rubric;
    if (req.body?.maxRetries !== undefined) payload.maxRetries = req.body.maxRetries;

    const queuedResponse = await startEvaluationInAiService(payload);

    application.evaluationStatus = 'queued';
    await application.save();

    res.status(202).json({
      success: true,
      message: 'LangGraph evaluation queued.',
      data: {
        applicationId: application._id,
        evaluationStatus: application.evaluationStatus,
        evaluationRunId: queuedResponse.evaluationRunId,
      },
    });
  } catch (err) {
    next(err);
  }
};

export const receiveEvaluationCallback = async (req, res, next) => {
  try {
    assertValidInternalServiceKey(req);

    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid application ID format.', 400, 'INVALID_ID');
    }

    const evalToken = req.headers['x-evaluation-token'];
    if (!evalToken || typeof evalToken !== 'string') {
      throw new AppError('Missing evaluation callback token.', 401, 'UNAUTHORIZED');
    }

    verifyEvaluationCallbackToken(evalToken, id);

    const application = await Application.findById(id);
    if (!application) {
      throw new AppError('Application not found.', 404, 'APPLICATION_NOT_FOUND');
    }

    applyEvaluationResultToDocument(application, req.body || {});
    await application.save();

    res.status(200).json({
      success: true,
      message: 'Evaluation result persisted.',
      data: {
        applicationId: application._id,
        evaluationStatus: application.evaluationStatus,
      },
    });
  } catch (err) {
    next(err);
  }
};

export const getCandidateEvaluation = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid application ID format.', 400, 'INVALID_ID');
    }

    const application = await Application.findById(id).populate(
      'jobId',
      'title slug status skillWeights requiredSkills preferredSkills experienceRequirement'
    );
    if (!application) {
      throw new AppError('Application not found.', 404, 'APPLICATION_NOT_FOUND');
    }

    if (application.hrId.toString() !== req.user._id.toString()) {
      throw new AppError(
        'You do not have permission to view this evaluation.',
        403,
        'FORBIDDEN'
      );
    }

    res.status(200).json({
      success: true,
      data: {
        applicationId: application._id,
        candidateId: application.candidateId,
        candidateDetails: application.candidateDetails,
        jobId: application.jobId?._id || application.jobId,
        job: application.jobId || null,
        resume: {
          originalName: application.resume?.originalName,
          mimeType: application.resume?.mimeType,
          sizeBytes: application.resume?.sizeBytes,
        },
        applicationStatus: application.applicationStatus,
        hrDecision: application.hrDecision || null,
        submittedAt: application.submittedAt,
        processingStatus: application.processingStatus,
        processingError: application.processingError,
        evaluationStatus: application.evaluationStatus,
        evaluationResult: application.evaluationResult,
        extractedProfile: application.extractedProfile,
      },
    });
  } catch (err) {
    next(err);
  }
};

export const evaluateAllJobApplications = async (req, res, next) => {
  try {
    const { id: jobId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(jobId)) {
      throw new AppError('Invalid job ID format.', 400, 'INVALID_ID');
    }

    const job = await Job.findById(jobId);
    if (!job) {
      throw new AppError('Job not found.', 404, 'JOB_NOT_FOUND');
    }
    if (job.hrId.toString() !== req.user._id.toString()) {
      throw new AppError(
        'You do not have permission to evaluate applications for this job.',
        403,
        'FORBIDDEN'
      );
    }

    const applications = await Application.find({ jobId: job._id });
    if (applications.length === 0) {
      return res.status(200).json({
        success: true,
        message: 'No applications to evaluate for this job.',
        data: { jobId: job._id, totalCandidates: 0, results: [] },
      });
    }

    const candidatesPayload = applications.map((app) =>
      buildEvaluatePayload(app, job, { includeCallback: false })
    );

    const batchResponse = await batchEvaluateInAiService({
      job: {
        jobId: job._id.toString(),
        title: job.title,
        description: job.description,
        minYearsExperience: job.experienceRequirement?.minYears ?? null,
        experienceLevel: job.experienceRequirement?.level ?? null,
        skillWeights: (job.skillWeights || []).map((sw) => ({
          skill: sw.skill,
          weight: sw.weight,
        })),
      },
      candidates: candidatesPayload,
      ...(req.body?.maxConcurrency ? { maxConcurrency: Number(req.body.maxConcurrency) } : {}),
      ...(req.body?.rubric ? { rubric: req.body.rubric } : {}),
    });

    const appMap = new Map(applications.map((a) => [a._id.toString(), a]));
    for (const result of batchResponse.results || []) {
      const targetApp = appMap.get(result.applicationId);
      if (targetApp) {
        applyEvaluationResultToDocument(targetApp, result);
        await targetApp.save();
      }
    }

    res.status(200).json({
      success: true,
      message: 'Batch LangGraph evaluation completed.',
      data: batchResponse,
    });
  } catch (err) {
    next(err);
  }
};
