import mongoose from 'mongoose';

const shortlistSchema = new mongoose.Schema(
  {
    jobId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Job',
      required: true,
      unique: true,
      index: true,
    },
    hrId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    requestedCount: {
      type: Number,
      required: true,
      min: 1,
    },
    cutoffScore: {
      type: Number,
      default: null,
    },
    hadTieAtCutoff: {
      type: Boolean,
      default: false,
    },
    selectedApplicationIds: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: 'Application',
      required: true,
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'At least one candidate must be selected to confirm a shortlist.',
      },
    },
    tiedApplicationIds: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: 'Application',
      default: [],
    },
    notes: {
      type: String,
      trim: true,
      default: '',
      maxlength: 2000,
    },
    confirmedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    confirmedAt: {
      type: Date,
      required: true,
      default: Date.now,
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

const Shortlist = mongoose.model('Shortlist', shortlistSchema);
export default Shortlist;
