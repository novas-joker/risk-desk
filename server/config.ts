import path from 'node:path';

export interface AppConfig {
  env: string;
  port: number;
  host: string;
  corsOrigin: string;
  snapshotPath: string | null;
}

export function loadConfig(): AppConfig {
  const env = process.env.APP_ENV || process.env.NODE_ENV || 'development';
  const port = Number(process.env.PORT || '3000');
  const host = process.env.HOST || '0.0.0.0';
  const corsOrigin = process.env.CORS_ORIGIN || '*';
  const snapshotPath =
    env === 'test'
      ? null
      : process.env.RISK_DESK_SNAPSHOT_PATH || path.resolve(process.cwd(), 'data', 'risk_desk_dev.json');

  return {
    env,
    port: Number.isFinite(port) && port > 0 ? port : 3000,
    host,
    corsOrigin,
    snapshotPath,
  };
}
