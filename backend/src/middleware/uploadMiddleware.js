import path from 'path';
import multer from 'multer';
import { env } from '../config/env.js';
import { AppError } from './errorHandler.js';

const ALLOWED_TYPES = {
  '.pdf': {
    mimes: ['application/pdf'],
    label: 'PDF',
  },
  '.docx': {
    mimes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    label: 'DOCX',
  },
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.maxResumeSizeBytes,
    files: 1,
  },
  fileFilter(_req, file, cb) {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const spec = ALLOWED_TYPES[ext];

    if (!spec) {
      return cb(
        new AppError(
          'Unsupported file extension. Only PDF (.pdf) and Word (.docx) resumes are accepted.',
          400,
          'INVALID_FILE_TYPE'
        )
      );
    }

    if (!spec.mimes.includes(file.mimetype)) {
      return cb(
        new AppError(
          `Invalid MIME type "${file.mimetype}" for ${spec.label} file.`,
          400,
          'INVALID_FILE_TYPE'
        )
      );
    }

    cb(null, true);
  },
});

export const uploadResumeMiddleware = upload.single('resume');

export const validateResumeBuffer = (file) => {
  if (!file || !file.buffer || file.buffer.length === 0) {
    throw new AppError('A non-empty resume file (PDF or DOCX) is required.', 400, 'MISSING_RESUME');
  }

  const ext = path.extname(file.originalname || '').toLowerCase();

  if (ext === '.pdf') {
    const header = file.buffer.subarray(0, 5).toString('ascii');
    if (header !== '%PDF-') {
      throw new AppError(
        'Uploaded PDF file failed signature verification. Please upload a valid PDF.',
        400,
        'INVALID_FILE_SIGNATURE'
      );
    }
    return ext;
  }

  if (ext === '.docx') {
    // DOCX is a ZIP container starting with PK\x03\x04 and containing OOXML entries
    const isZip =
      file.buffer.length >= 4 &&
      file.buffer[0] === 0x50 &&
      file.buffer[1] === 0x4b &&
      file.buffer[2] === 0x03 &&
      file.buffer[3] === 0x04;

    if (!isZip) {
      throw new AppError(
        'Uploaded DOCX file failed signature verification. Please upload a valid DOCX.',
        400,
        'INVALID_FILE_SIGNATURE'
      );
    }
    return ext;
  }

  throw new AppError('Only PDF and DOCX files are supported.', 400, 'INVALID_FILE_TYPE');
};
