import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import cors from 'cors';
import { createServer as createViteServer } from 'vite';
import { loadConfig } from './server/config.ts';
import { errorMiddleware } from './server/shared/errors.ts';
import { logInfo } from './server/shared/logger.ts';
import { RiskDeskStore } from './server/modules/risk-desk/store.ts';
import { RiskDeskService } from './server/modules/risk-desk/service.ts';
import { createApiRouter } from './server/modules/risk-desk/routes.ts';

export function createApp(options?: { snapshotPath?: string | null; seedIfEmpty?: boolean }) {
  const config = loadConfig();
  const app = express();

  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: '1mb' }));

  const store = new RiskDeskStore(
    options?.snapshotPath !== undefined ? options.snapshotPath : config.snapshotPath,
  );
  const service = new RiskDeskService(store, undefined, options?.seedIfEmpty ?? true);

  app.use('/api/v1', createApiRouter(service));
  app.use('/api/v1', (_req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'API endpoint not found.',
        timestamp: new Date().toISOString(),
      },
    });
  });

  app.use(errorMiddleware);

  return { app, service, config };
}

async function startServer() {
  const { app, config } = createApp();
  const distDir = path.resolve(process.cwd(), 'dist');

  if (config.env === 'production' && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(config.port, config.host, () => {
    logInfo('Risk Desk server listening', {
      host: config.host,
      port: config.port,
      env: config.env,
    });
  });
}

// Only bind port when executed directly (never when imported by Vitest)
const isDirectExecution =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === path.resolve(process.cwd(), 'server.ts');

if (isDirectExecution) {
  startServer().catch((err) => {
    console.error('[RiskDesk] Fatal startup error:', err);
    process.exit(1);
  });
}
