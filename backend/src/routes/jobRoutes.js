import { Router } from 'express';
import {
  closeJob,
  createJob,
  getHrJobById,
  getHrJobs,
  getPublicJobBySlug,
  publishJob,
  updateJob,
} from '../controllers/jobController.js';
import { authorizeRoles, requireAuth } from '../middleware/authMiddleware.js';
import { evaluateAllJobApplications } from '../controllers/applicationController.js';
import {
  confirmJobShortlist,
  exportJobExcelReport,
  getJobEvaluationsRanking,
  previewJobShortlist,
} from '../controllers/evaluationDashboardController.js';

const router = Router();

// Public published-job lookup by unique application slug (read-only)
router.get('/public/:slug', getPublicJobBySlug);

// All HR job management routes require authenticated HR/Admin user
router.use(requireAuth, authorizeRoles('hr', 'admin'));

router.route('/').get(getHrJobs).post(createJob);
router.route('/:id').get(getHrJobById).put(updateJob).patch(updateJob);
router.patch('/:id/publish', publishJob);
router.patch('/:id/close', closeJob);
router.post('/:id/evaluate-all', evaluateAllJobApplications);
router.get('/:id/evaluations', getJobEvaluationsRanking);
router.get('/:id/export/excel', exportJobExcelReport);
router.post('/:id/shortlist/preview', previewJobShortlist);
router.post('/:id/shortlist/confirm', confirmJobShortlist);

export default router;
