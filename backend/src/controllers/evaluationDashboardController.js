import mongoose from 'mongoose';
import Application from '../models/Application.js';
import Job from '../models/Job.js';
import Shortlist from '../models/Shortlist.js';
import { AppError } from '../middleware/errorHandler.js';
import { generateExcelReportInAiService } from '../services/aiServiceClient.js';
import {
  computeEvaluationSummaryCounts,
  computeShortlistProposal,
  rankJobApplications,
} from '../utils/ranking.js';

const findOwnedJobOrThrow = async (jobId, hrId) => {
  if (!mongoose.Types.ObjectId.isValid(jobId)) {
    throw new AppError('Invalid job ID format.', 400, 'INVALID_ID');
  }
  const job = await Job.findById(jobId);
  if (!job) {
    throw new AppError('Job not found.', 404, 'JOB_NOT_FOUND');
  }
  if (job.hrId.toString() !== hrId.toString()) {
    throw new AppError('You do not have permission to access this job.', 403, 'FORBIDDEN');
  }
  return job;
};

export const getHrEvaluationSummary = async (req, res, next) => {
  try {
    const applications = await Application.find({ hrId: req.user._id }).lean();
    const summary = computeEvaluationSummaryCounts(applications);

    res.status(200).json({
      success: true,
      data: { summary },
    });
  } catch (err) {
    next(err);
  }
};

export const getJobEvaluationsRanking = async (req, res, next) => {
  try {
    const job = await findOwnedJobOrThrow(req.params.id, req.user._id);
    const applications = await Application.find({ jobId: job._id }).lean();

    const summary = computeEvaluationSummaryCounts(applications);
    const { rankedList, unrankedList } = rankJobApplications(applications);
    const existingShortlist = await Shortlist.findOne({ jobId: job._id }).lean();

    res.status(200).json({
      success: true,
      data: {
        job: {
          id: job._id,
          title: job.title,
          slug: job.slug,
          status: job.status,
          skillWeights: job.skillWeights,
          requiredSkills: job.requiredSkills,
        },
        summary,
        rankedCandidates: rankedList,
        unrankedCandidates: unrankedList,
        shortlist: existingShortlist || null,
      },
    });
  } catch (err) {
    next(err);
  }
};

export const previewJobShortlist = async (req, res, next) => {
  try {
    const job = await findOwnedJobOrThrow(req.params.id, req.user._id);
    const shortlistCount = Number(req.body?.shortlistCount);

    if (!Number.isInteger(shortlistCount) || shortlistCount < 1) {
      throw new AppError(
        'shortlistCount must be a positive integer (>= 1).',
        400,
        'VALIDATION_ERROR'
      );
    }

    const applications = await Application.find({ jobId: job._id }).lean();
    const { rankedList, unrankedList } = rankJobApplications(applications);
    const proposal = computeShortlistProposal(rankedList, shortlistCount);

    res.status(200).json({
      success: true,
      data: {
        jobId: job._id,
        jobTitle: job.title,
        ...proposal,
        unrankedCount: unrankedList.length,
      },
    });
  } catch (err) {
    next(err);
  }
};

export const confirmJobShortlist = async (req, res, next) => {
  try {
    const job = await findOwnedJobOrThrow(req.params.id, req.user._id);
    const { shortlistCount, selectedApplicationIds, confirm, notes } = req.body || {};

    if (confirm !== true) {
      throw new AppError(
        'Explicit HR confirmation (confirm: true) is required to finalize the shortlist.',
        400,
        'CONFIRMATION_REQUIRED'
      );
    }

    const countNum = Number(shortlistCount);
    if (!Number.isInteger(countNum) || countNum < 1) {
      throw new AppError(
        'shortlistCount must be a positive integer (>= 1).',
        400,
        'VALIDATION_ERROR'
      );
    }

    if (!Array.isArray(selectedApplicationIds) || selectedApplicationIds.length === 0) {
      throw new AppError(
        'At least one application ID must be selected.',
        400,
        'VALIDATION_ERROR'
      );
    }

    const uniqueSelectedIds = [...new Set(selectedApplicationIds.map(String))];
    for (const appId of uniqueSelectedIds) {
      if (!mongoose.Types.ObjectId.isValid(appId)) {
        throw new AppError(`Invalid application ID: ${appId}`, 400, 'INVALID_ID');
      }
    }

    if (uniqueSelectedIds.length > countNum) {
      throw new AppError(
        `Selected candidates (${uniqueSelectedIds.length}) cannot exceed shortlistCount (${countNum}).`,
        400,
        'SHORTLIST_COUNT_EXCEEDED'
      );
    }

    const applications = await Application.find({ jobId: job._id });
    const appMap = new Map(applications.map((a) => [a._id.toString(), a]));

    for (const appId of uniqueSelectedIds) {
      const target = appMap.get(appId);
      if (!target) {
        throw new AppError(
          `Application ${appId} does not belong to this job posting.`,
          400,
          'VALIDATION_ERROR'
        );
      }
    }

    const { rankedList } = rankJobApplications(applications.map((a) => a.toObject()));
    const proposal = computeShortlistProposal(rankedList, countNum);

    // If there is a tie at cutoff, enforce that all definite candidates above the tie are included
    // and that remaining slots are filled exclusively from the tied candidates (no arbitrary override).
    if (proposal.hasTieAtCutoff) {
      const definiteIds = new Set(proposal.definiteSelected.map((c) => c.applicationId));
      const tiedIds = new Set(proposal.tiedCandidates.map((c) => c.applicationId));
      const selectedSet = new Set(uniqueSelectedIds);

      for (const defId of definiteIds) {
        if (!selectedSet.has(defId)) {
          throw new AppError(
            'All candidates ranked strictly above the tie cutoff must be included in the shortlist.',
            400,
            'MISSING_DEFINITE_CANDIDATES'
          );
        }
      }

      const chosenFromTied = uniqueSelectedIds.filter((id) => tiedIds.has(id));
      if (chosenFromTied.length > proposal.remainingSlotsForTie) {
        throw new AppError(
          `You may select at most ${proposal.remainingSlotsForTie} candidate(s) from the tied group.`,
          400,
          'TOO_MANY_TIED_SELECTED'
        );
      }
    }

    const decidedAt = new Date();
    const shortlist = await Shortlist.findOneAndUpdate(
      { jobId: job._id },
      {
        jobId: job._id,
        hrId: req.user._id,
        requestedCount: countNum,
        cutoffScore: proposal.cutoffScore,
        hadTieAtCutoff: proposal.hasTieAtCutoff,
        selectedApplicationIds: uniqueSelectedIds,
        tiedApplicationIds: proposal.tiedCandidates.map((c) => c.applicationId),
        notes: typeof notes === 'string' ? notes.trim().slice(0, 2000) : '',
        confirmedBy: req.user._id,
        confirmedAt: decidedAt,
      },
      { upsert: true, new: true, runValidators: true }
    );

    const selectedSet = new Set(uniqueSelectedIds);

    // Mark selected candidates as 'shortlisted'.
    // IMPORTANT: Never automatically reject other candidates!
    for (const app of applications) {
      if (selectedSet.has(app._id.toString())) {
        app.applicationStatus = 'shortlisted';
        app.hrDecision = {
          decision: 'shortlisted',
          decidedBy: req.user._id,
          decidedAt,
          notes: shortlist.notes,
        };
        await app.save();
      } else if (app.applicationStatus === 'shortlisted') {
        // If HR revised a previous shortlist, revert removed entry to under_review (never rejected)
        app.applicationStatus = 'under_review';
        app.hrDecision = {
          decision: 'none',
          decidedBy: req.user._id,
          decidedAt,
          notes: '',
        };
        await app.save();
      }
    }

    res.status(200).json({
      success: true,
      message: 'Shortlist confirmed and saved without rejecting other candidates.',
      data: {
        shortlist,
        shortlistedCount: uniqueSelectedIds.length,
      },
    });
  } catch (err) {
    next(err);
  }
};

export const exportJobExcelReport = async (req, res, next) => {
  try {
    const job = await findOwnedJobOrThrow(req.params.id, req.user._id);
    const applications = await Application.find({ jobId: job._id }).lean();
    const shortlist = await Shortlist.findOne({ jobId: job._id }).lean();

    const summary = computeEvaluationSummaryCounts(applications);
    const { rankedList, unrankedList } = rankJobApplications(applications);
    const appById = new Map(applications.map((a) => [a._id.toString(), a]));
    const weightMap = new Map(
      (job.skillWeights || []).map((sw) => [sw.skill.toLowerCase(), sw.weight])
    );

    const buildCandidateRow = (entry) => {
      const fullDoc = appById.get(entry.applicationId);
      const skillEval = fullDoc?.evaluationResult?.skillEvaluation || [];
      const isShortlisted =
        entry.applicationStatus === 'shortlisted' ||
        fullDoc?.hrDecision?.decision === 'shortlisted';

      return {
        applicationId: entry.applicationId,
        candidateId: entry.candidateId,
        candidateName: entry.candidateName,
        candidateEmail: entry.candidateEmail,
        overallScore: entry.overallScore,
        rank: entry.rank,
        evaluationStatus: entry.evaluationStatus,
        applicationStatus: entry.applicationStatus,
        hrDecision: isShortlisted ? 'Shortlisted' : 'Not Shortlisted',
        submittedAt: entry.submittedAt ? new Date(entry.submittedAt).toISOString() : '',
        skillEvaluation: skillEval.map((se) => ({
          skill: se.skill,
          weight: weightMap.get((se.skill || '').toLowerCase()) ?? null,
          status: se.status || '',
          score: se.score ?? null,
          weightedContribution: se.weightedContribution ?? null,
          evidence: se.evidence || '',
          reason: se.reason || '',
          sourcePage: se.source?.page ?? null,
          sourceSection: se.source?.section ?? null,
        })),
      };
    };

    const allCandidates = [...rankedList, ...unrankedList].map(buildCandidateRow);
    const shortlistedCount = allCandidates.filter((c) => c.hrDecision === 'Shortlisted').length;

    const expSummary = job.experienceRequirement
      ? `${job.experienceRequirement.minYears}${
          job.experienceRequirement.maxYears ? `-${job.experienceRequirement.maxYears}` : '+'
        } yrs (${job.experienceRequirement.level})`
      : '';

    const reportPayload = {
      job: {
        jobId: job._id.toString(),
        title: job.title,
        slug: job.slug,
        status: job.status,
        openingDate: job.openingDate ? new Date(job.openingDate).toISOString() : null,
        closingDate: job.closingDate ? new Date(job.closingDate).toISOString() : null,
        experienceSummary: expSummary,
        requiredSkills: job.requiredSkills || [],
        skillWeights: (job.skillWeights || []).map((sw) => ({
          skill: sw.skill,
          weight: sw.weight,
        })),
      },
      summary: {
        ...summary,
        shortlistedCount,
        cutoffScore: shortlist?.cutoffScore ?? null,
        hadTieAtCutoff: Boolean(shortlist?.hadTieAtCutoff),
        hrNotes: shortlist?.notes || '',
      },
      candidates: allCandidates,
    };

    const xlsxBuffer = await generateExcelReportInAiService(reportPayload);
    const safeSlug = (job.slug || job._id.toString()).replace(/[^a-zA-Z0-9_-]/g, '-');

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${safeSlug}-evaluations-report.xlsx"`
    );
    res.status(200).send(xlsxBuffer);
  } catch (err) {
    next(err);
  }
};
