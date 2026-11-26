import { Router } from 'express';
import { registerHr, loginHr, logoutHr, getCurrentHr } from '../controllers/authController.js';
import { requireAuth, authorizeRoles } from '../middleware/authMiddleware.js';

const router = Router();

router.post('/register', registerHr);
router.post('/login', loginHr);
router.post('/logout', requireAuth, logoutHr);
router.get('/me', requireAuth, authorizeRoles('hr', 'admin'), getCurrentHr);

export default router;
