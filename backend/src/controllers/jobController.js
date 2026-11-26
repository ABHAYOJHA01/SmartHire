import mongoose from 'mongoose';
import Job from '../models/Job.js';
import Application from '../models/Application.js';
import { AppError } from '../middleware/errorHandler.js';
import { computeApplicationWindow } from './applicationController.js';
import {
  generateJobSlug,
  normalizeAndValidateSkillWeights,
  normalizeSkillList,
  validateExperienceRequirement,
  validateJobDates,
} from '../utils/jobValidation.js';

const ALLOWED_CREATE_STATUSES = ['draft', 'published'];

const assertValidObjectId = (id) => {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid job ID format.', 400, 'INVALID_ID');
  }
};

const findOwnedJobOrThrow = async (jobId, hrId) => {
  assertValidObjectId(jobId);
  const job = await Job.findById(jobId);
  if (!job) {
    throw new AppError('Job not found.', 404, 'JOB_NOT_FOUND');
  }
  if (job.hrId.toString() !== hrId.toString()) {
    throw new AppError('You do not have permission to access or modify this job.', 403, 'FORBIDDEN');
  }
  return job;
};

export const createJob = async (req, res, next) => {
  try {
    const {
      title,
      description,
      experienceRequirement,
      requiredSkills,
      preferredSkills,
      skillWeights,
      openingDate,
      closingDate,
      status,
      slug,
    } = req.body || {};

    if (!title || typeof title !== 'string' || title.trim().length < 3) {
      throw new AppError('Job title must be at least 3 characters.', 400, 'VALIDATION_ERROR');
    }

    if (!description || typeof description !== 'string' || description.trim().length < 20) {
      throw new AppError('Job description must be at least 20 characters.', 400, 'VALIDATION_ERROR');
    }

    const validatedExp = validateExperienceRequirement(experienceRequirement);
    const { requiredSkills: cleanRequired, skillWeights: cleanWeights } =
      normalizeAndValidateSkillWeights(requiredSkills, skillWeights);
    const cleanPreferred = normalizeSkillList(preferredSkills);
    const { openingDate: cleanOpen, closingDate: cleanClose } = validateJobDates(
      openingDate,
      closingDate
    );

    const requestedStatus =
      typeof status === 'string' ? status.trim().toLowerCase() : 'draft';
    if (!ALLOWED_CREATE_STATUSES.includes(requestedStatus)) {
      throw new AppError(
        'Initial job status must be either "draft" or "published".',
        400,
        'VALIDATION_ERROR'
      );
    }

    const cleanSlug = generateJobSlug(title.trim(), slug);
    const existingSlug = await Job.findOne({ slug: cleanSlug });
    if (existingSlug) {
      throw new AppError(
        `Application slug "${cleanSlug}" is already in use. Please choose another.`,
        409,
        'SLUG_EXISTS'
      );
    }

    const job = await Job.create({
      hrId: req.user._id,
      title: title.trim(),
      description: description.trim(),
      experienceRequirement: validatedExp,
      requiredSkills: cleanRequired,
      preferredSkills: cleanPreferred,
      skillWeights: cleanWeights,
      openingDate: cleanOpen,
      closingDate: cleanClose,
      status: requestedStatus,
      slug: cleanSlug,
    });

    res.status(201).json({
      success: true,
      message: 'Job created successfully',
      data: { job },
    });
  } catch (err) {
    next(err);
  }
};

export const getHrJobs = async (req, res, next) => {
  try {
    const { status, search } = req.query;
    const filter = { hrId: req.user._id };

    if (typeof status === 'string' && ['draft', 'published', 'closed'].includes(status.toLowerCase())) {
      filter.status = status.toLowerCase();
    }

    if (typeof search === 'string' && search.trim()) {
      const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { title: { $regex: escaped, $options: 'i' } },
        { slug: { $regex: escaped, $options: 'i' } },
        { requiredSkills: { $regex: escaped, $options: 'i' } },
      ];
    }

    const jobs = await Job.find(filter).sort({ createdAt: -1 }).lean();

    const jobIds = jobs.map((j) => j._id);
    const counts = jobIds.length
      ? await Application.aggregate([
          { $match: { jobId: { $in: jobIds } } },
          { $group: { _id: '$jobId', count: { $sum: 1 } } },
        ])
      : [];
    const countMap = new Map(counts.map((c) => [c._id.toString(), c.count]));

    const enrichedJobs = jobs.map((job) => ({
      ...job,
      applicationCount: countMap.get(job._id.toString()) || 0,
    }));

    res.status(200).json({
      success: true,
      count: enrichedJobs.length,
      data: { jobs: enrichedJobs },
    });
  } catch (err) {
    next(err);
  }
};

export const getHrJobById = async (req, res, next) => {
  try {
    const job = await findOwnedJobOrThrow(req.params.id, req.user._id);
    const applicationCount = await Application.countDocuments({ jobId: job._id });

    res.status(200).json({
      success: true,
      data: {
        job: {
          ...job.toJSON(),
          applicationCount,
        },
      },
    });
  } catch (err) {
    next(err);
  }
};

export const updateJob = async (req, res, next) => {
  try {
    const job = await findOwnedJobOrThrow(req.params.id, req.user._id);
    const body = req.body || {};

    if (body.title !== undefined) {
      if (typeof body.title !== 'string' || body.title.trim().length < 3) {
        throw new AppError('Job title must be at least 3 characters.', 400, 'VALIDATION_ERROR');
      }
      job.title = body.title.trim();
    }

    if (body.description !== undefined) {
      if (typeof body.description !== 'string' || body.description.trim().length < 20) {
        throw new AppError('Job description must be at least 20 characters.', 400, 'VALIDATION_ERROR');
      }
      job.description = body.description.trim();
    }

    if (body.experienceRequirement !== undefined) {
      job.experienceRequirement = validateExperienceRequirement(body.experienceRequirement);
    }

    if (body.requiredSkills !== undefined || body.skillWeights !== undefined) {
      const nextRequired =
        body.requiredSkills !== undefined ? body.requiredSkills : job.requiredSkills;
      const nextWeights =
        body.skillWeights !== undefined ? body.skillWeights : job.skillWeights;

      const { requiredSkills: cleanRequired, skillWeights: cleanWeights } =
        normalizeAndValidateSkillWeights(nextRequired, nextWeights);
      job.requiredSkills = cleanRequired;
      job.skillWeights = cleanWeights;
    }

    if (body.preferredSkills !== undefined) {
      job.preferredSkills = normalizeSkillList(body.preferredSkills);
    }

    if (body.openingDate !== undefined || body.closingDate !== undefined) {
      const nextOpen = body.openingDate !== undefined ? body.openingDate : job.openingDate;
      const nextClose = body.closingDate !== undefined ? body.closingDate : job.closingDate;
      const { openingDate: cleanOpen, closingDate: cleanClose } = validateJobDates(
        nextOpen,
        nextClose
      );
      job.openingDate = cleanOpen;
      job.closingDate = cleanClose;
    }

    if (body.slug !== undefined && body.slug.trim().toLowerCase() !== job.slug) {
      const cleanSlug = generateJobSlug(job.title, body.slug);
      const conflict = await Job.findOne({ slug: cleanSlug, _id: { $ne: job._id } });
      if (conflict) {
        throw new AppError(`Application slug "${cleanSlug}" is already in use.`, 409, 'SLUG_EXISTS');
      }
      job.slug = cleanSlug;
    }

    if (body.status !== undefined) {
      const nextStatus = typeof body.status === 'string' ? body.status.trim().toLowerCase() : '';
      if (!['draft', 'published', 'closed'].includes(nextStatus)) {
        throw new AppError('Job status must be draft, published, or closed.', 400, 'VALIDATION_ERROR');
      }
      job.status = nextStatus;
    }

    await job.save();

    res.status(200).json({
      success: true,
      message: 'Job updated successfully',
      data: { job },
    });
  } catch (err) {
    next(err);
  }
};

export const publishJob = async (req, res, next) => {
  try {
    const job = await findOwnedJobOrThrow(req.params.id, req.user._id);

    if (job.status === 'published') {
      return res.status(200).json({
        success: true,
        message: 'Job is already published',
        data: { job },
      });
    }

    validateJobDates(job.openingDate, job.closingDate);
    normalizeAndValidateSkillWeights(job.requiredSkills, job.skillWeights);

    job.status = 'published';
    await job.save();

    res.status(200).json({
      success: true,
      message: 'Job published successfully',
      data: { job },
    });
  } catch (err) {
    next(err);
  }
};

export const closeJob = async (req, res, next) => {
  try {
    const job = await findOwnedJobOrThrow(req.params.id, req.user._id);

    if (job.status === 'closed') {
      return res.status(200).json({
        success: true,
        message: 'Job is already closed',
        data: { job },
      });
    }

    job.status = 'closed';
    await job.save();

    res.status(200).json({
      success: true,
      message: 'Job closed successfully',
      data: { job },
    });
  } catch (err) {
    next(err);
  }
};

export const getPublicJobBySlug = async (req, res, next) => {
  try {
    const slug = (req.params.slug || '').trim().toLowerCase();
    const job = await Job.findOne({
      slug,
      status: { $in: ['published', 'closed'] },
    }).select(
      'title description experienceRequirement requiredSkills preferredSkills skillWeights openingDate closingDate status slug createdAt'
    );

    if (!job) {
      throw new AppError('Job posting not found or not published.', 404, 'JOB_NOT_FOUND');
    }

    const applicationWindow = computeApplicationWindow(job);

    res.status(200).json({
      success: true,
      data: {
        job,
        applicationWindow,
      },
    });
  } catch (err) {
    next(err);
  }
};
