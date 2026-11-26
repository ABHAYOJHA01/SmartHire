import { Router } from 'express';
import {
  downloadApplicationResume,
  getApplicationsByJob,
  getCandidateEvaluation,
  getHrApplications,
  processApplicationResume,
  queryApplicationEvidence,
  receiveEvaluationCallback,
  startCandidateEvaluation,
  streamInternalResume,
  submitApplication,
} from '../controllers/applicationController.js';
import { getHrEvaluationSummary } from '../controllers/evaluationDashboardController.js';
import { authorizeRoles, requireAuth } from '../middleware/authMiddleware.js';
import { uploadResumeMiddleware } from '../middleware/uploadMiddleware.js';

const router = Router();

// Public candidate submission route (no HR login required, non-blocking)
router.post('/apply/:jobSlug', uploadResumeMiddleware, submitApplication);

// Internal authorized service-to-service routes for FastAPI AI Service
router.get('/internal/:id/resume', streamInternalResume);
router.post('/internal/:id/evaluation-result', receiveEvaluationCallback);

// Protected HR application management, RAG & LangGraph evaluation routes
router.use(requireAuth, authorizeRoles('hr', 'admin'));

router.get('/', getHrApplications);
router.get('/summary', getHrEvaluationSummary);
router.get('/job/:jobId', getApplicationsByJob);
router.get('/:id/resume', downloadApplicationResume);
router.post('/:id/process', processApplicationResume);
router.post('/:id/evidence', queryApplicationEvidence);
router.post('/:id/evaluate', startCandidateEvaluation);
router.get('/:id/evaluation', getCandidateEvaluation);

export default router;
