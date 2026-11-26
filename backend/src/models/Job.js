import mongoose from 'mongoose';

const skillWeightSchema = new mongoose.Schema(
  {
    skill: {
      type: String,
      required: true,
      trim: true,
    },
    weight: {
      type: Number,
      required: true,
      min: [1, 'Skill weight must be at least 1'],
      max: [100, 'Skill weight cannot exceed 100'],
    },
  },
  { _id: false }
);

const experienceRequirementSchema = new mongoose.Schema(
  {
    minYears: {
      type: Number,
      required: [true, 'Minimum years of experience is required'],
      min: [0, 'Minimum years cannot be negative'],
      max: [60, 'Minimum years cannot exceed 60'],
    },
    maxYears: {
      type: Number,
      default: null,
      max: [60, 'Maximum years cannot exceed 60'],
    },
    level: {
      type: String,
      enum: ['entry', 'mid', 'senior', 'lead', 'executive'],
      default: 'mid',
    },
    summary: {
      type: String,
      trim: true,
      default: '',
      maxlength: 200,
    },
  },
  { _id: false }
);

const jobSchema = new mongoose.Schema(
  {
    hrId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'HR owner reference is required'],
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Job title is required'],
      trim: true,
      minlength: [3, 'Job title must be at least 3 characters'],
      maxlength: [150, 'Job title cannot exceed 150 characters'],
    },
    description: {
      type: String,
      required: [true, 'Job description is required'],
      trim: true,
      minlength: [20, 'Job description must be at least 20 characters'],
      maxlength: [10000, 'Job description cannot exceed 10,000 characters'],
    },
    experienceRequirement: {
      type: experienceRequirementSchema,
      required: [true, 'Experience requirement is required'],
    },
    requiredSkills: {
      type: [String],
      required: [true, 'At least one required skill is needed'],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'At least one required skill is needed',
      },
    },
    preferredSkills: {
      type: [String],
      default: [],
    },
    skillWeights: {
      type: [skillWeightSchema],
      required: [true, 'Skill weights are required'],
      validate: {
        validator: (arr) => {
          if (!Array.isArray(arr) || arr.length === 0) return false;
          const total = arr.reduce((sum, item) => sum + Number(item.weight || 0), 0);
          return Math.abs(total - 100) < 1e-6;
        },
        message: 'Total skill weights must equal 100',
      },
    },
    openingDate: {
      type: Date,
      required: [true, 'Opening date and time are required'],
    },
    closingDate: {
      type: Date,
      required: [true, 'Closing date and time are required'],
    },
    status: {
      type: String,
      enum: ['draft', 'published', 'closed'],
      default: 'draft',
      index: true,
    },
    slug: {
      type: String,
      required: [true, 'Unique application slug is required'],
      unique: true,
      lowercase: true,
      trim: true,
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

jobSchema.index({ hrId: 1, status: 1, createdAt: -1 });

const Job = mongoose.model('Job', jobSchema);
export default Job;
