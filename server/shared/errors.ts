import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export interface ErrorDetail {
  path: string;
  message: string;
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: ErrorDetail[];

  constructor(statusCode: number, code: string, message: string, details?: ErrorDetail[]) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: ErrorDetail[]) {
    super(400, 'VALIDATION_ERROR', message, details);
  }
}

export class SensitiveDataRejectedError extends AppError {
  constructor(message: string, details?: ErrorDetail[]) {
    super(422, 'SENSITIVE_DATA_REJECTED', message, details);
  }
}

export class NotFoundError extends AppError {
  constructor(message: string) {
    super(404, 'NOT_FOUND', message);
  }
}

export class IdempotencyConflictError extends AppError {
  constructor(message: string) {
    super(409, 'IDEMPOTENCY_CONFLICT', message);
  }
}

export function formatErrorBody(err: AppError, requestId: string) {
  return {
    error: {
      code: err.code,
      message: err.message,
      ...(err.details && err.details.length > 0 ? { details: err.details } : {}),
      request_id: requestId,
      timestamp: new Date().toISOString(),
    },
  };
}

export function errorMiddleware(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const requestId =
    (req.headers['x-request-id'] as string | undefined) || crypto.randomUUID();

  if (err instanceof AppError) {
    res.status(err.statusCode).json(formatErrorBody(err, requestId));
    return;
  }

  if (
    err instanceof SyntaxError &&
    'status' in err &&
    (err as { status?: number }).status === 400
  ) {
    res
      .status(400)
      .json(formatErrorBody(new ValidationError('Malformed JSON request body.'), requestId));
    return;
  }

  console.error('[RiskDesk] Unhandled error:', err);
  res
    .status(500)
    .json(
      formatErrorBody(
        new AppError(500, 'INTERNAL_ERROR', 'An unexpected internal error occurred.'),
        requestId,
      ),
    );
}
