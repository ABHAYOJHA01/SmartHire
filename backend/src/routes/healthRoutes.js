import { Router } from 'express';
import { env } from '../config/env.js';
import { getDatabaseStatus } from '../config/db.js';
import { checkAiServiceHealth } from '../services/aiServiceClient.js';
import { AppError } from '../middleware/errorHandler.js';

const router = Router();

router.get('/', async (req, res, next) => {
  try {
    const database = getDatabaseStatus();
    const aiService = await checkAiServiceHealth();

    const overallStatus =
      database.status === 'connected' && aiService.status === 'ok' ? 'ok' : 'degraded';

    res.status(200).json({
      success: true,
      status: overallStatus,
      service: 'smarthire-backend',
      version: '1.0.0',
      environment: env.nodeEnv,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Number(process.uptime().toFixed(2)),
      database,
      aiService,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/ai', async (req, res, next) => {
  try {
    const aiService = await checkAiServiceHealth();
    if (!aiService.reachable || aiService.status !== 'ok') {
      throw new AppError(
        aiService.error || 'FastAPI AI service is unavailable',
        502,
        'AI_SERVICE_UNAVAILABLE',
        aiService
      );
    }

    res.status(200).json({
      success: true,
      message: 'FastAPI AI service communication verified',
      ...aiService,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
