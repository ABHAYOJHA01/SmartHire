import createApp from './app.js';
import { env } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';

const startServer = async () => {
  if (env.nodeEnv === 'production' && !env.jwtSecret) {
    console.error('[server] FATAL: JWT_SECRET must be set in production.');
    process.exit(1);
  }

  await connectDB();

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(
      `[server] SmartHire AI Backend running in ${env.nodeEnv} mode on http://localhost:${env.port}`
    );
    console.log(`[server] AI service target: ${env.aiServiceUrl}`);
    console.log(`[server] Allowed CORS origins: ${env.corsOrigins.join(', ')}`);
  });

  const shutdown = async (signal) => {
    console.log(`\n[server] Received ${signal}. Shutting down gracefully...`);
    server.close(async () => {
      await disconnectDB();
      console.log('[server] Shutdown complete.');
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
};

startServer();
