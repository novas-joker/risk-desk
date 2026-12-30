export function logInfo(message: string, context?: Record<string, unknown>): void {
  if (process.env.APP_ENV === 'test' || process.env.NODE_ENV === 'test') {
    return;
  }
  const entry = {
    timestamp: new Date().toISOString(),
    level: 'INFO',
    message,
    ...(context ? { context } : {}),
  };
  console.log(JSON.stringify(entry));
}
