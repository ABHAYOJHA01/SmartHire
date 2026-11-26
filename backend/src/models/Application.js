import mongoose from 'mongoose';

const resumeStorageSchema = new mongoose.Schema(
  {
    provider: {
      type: String,
      enum: ['local', 's3'],
      required: true,
    },
    storageKey: {
      type: String,
      required: true,
      trim: true,
    },
    originalName: {
      type: String,
      required: true,
      trim: true,
    },
    mimeType: {
      type: String,
      required: true,
    },
    sizeBytes: {
      type: Number,
      required: true,
      min: 1,
    },
  },
  { _id: false }
);

const candidateDetailsSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, required: true, trim: true },
  },
  { _id: false }
);

/**
 * Duplicate Application Policy:
 * One application per normalized candidate email (and candidateId) per job posting.
 * Enforced via compound unique indexes below as well as application-level checks.
 */
const applicationSchema = new mongoose.Schema(
  {
    jobId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Job',
      required: true,
      index: true,
    },
    hrId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    candidateId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Candidate',
      required: true,
      index: true,
    },
    candidateDetails: {
      type: candidateDetailsSchema,
      required: true,
    },
    consentAccepted: {
      type: Boolean,
      required: true,
      validate: {
        validator: (val) => val === true,
        message: 'Candidate consent is required to submit an application.',
      },
    },
    consentTimestamp: {
      type: Date,
      required: true,
      default: Date.now,
    },
    resume: {
      type: resumeStorageSchema,
      required: true,
    },
    applicationStatus: {
      type: String,
      enum: ['submitted', 'under_review', 'shortlisted', 'rejected'],
      default: 'submitted',
      index: true,
    },
    hrDecision: {
      decision: {
        type: String,
        enum: ['shortlisted', 'none'],
        default: 'none',
      },
      decidedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null,
      },
      decidedAt: {
        type: Date,
        default: null,
      },
      notes: {
        type: String,
        default: '',
      },
    },
    evaluationStatus: {
      type: String,
      enum: ['pending', 'queued', 'in_progress', 'completed', 'manual_review', 'failed'],
      default: 'pending',
      index: true,
    },
    evaluationResult: {
      finalScore: { type: Number, default: null },
      manualReviewRequired: { type: Boolean, default: false },
      manualReviewReason: { type: String, default: null },
      skillEvaluation: { type: [mongoose.Schema.Types.Mixed], default: [] },
      rubricUsed: { type: mongoose.Schema.Types.Mixed, default: null },
      retryCount: { type: Number, default: 0 },
      validationErrors: { type: [String], default: [] },
      nodeTrace: { type: [String], default: [] },
      evaluatedAt: { type: Date, default: null },
      error: { type: String, default: null },
    },
    processingStatus: {
      type: String,
      enum: ['pending', 'processing', 'processed', 'ocr_required', 'failed'],
      default: 'pending',
      index: true,
    },
    processingError: {
      type: String,
      default: '',
    },
    extractedProfile: {
      skills: { type: [String], default: [] },
      projects: { type: [mongoose.Schema.Types.Mixed], default: [] },
      education: { type: [mongoose.Schema.Types.Mixed], default: [] },
      experience: { type: [mongoose.Schema.Types.Mixed], default: [] },
      certifications: { type: [String], default: [] },
    },
    ragMetadata: {
      chunkCount: { type: Number, default: 0 },
      pageCount: { type: Number, default: 0 },
      fileType: { type: String, default: '' },
      collectionName: { type: String, default: '' },
      extractionStatus: { type: String, default: '' },
      processedAt: { type: Date, default: null },
    },
    submittedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

applicationSchema.index({ jobId: 1, 'candidateDetails.email': 1 }, { unique: true });
applicationSchema.index({ jobId: 1, candidateId: 1 }, { unique: true });

const Application = mongoose.model('Application', applicationSchema);
export default Application;
