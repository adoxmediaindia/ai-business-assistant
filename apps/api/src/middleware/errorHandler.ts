import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { ApiErrorResponse } from '@ai-assistant/shared';

export function errorHandler(err: Error, _req: Request, res: Response, _next: NextFunction): void {
  // Handle Zod Schema Validation Errors (supporting cross-package monorepo instances)
  if (err instanceof ZodError || err.name === 'ZodError' || Array.isArray((err as any).issues)) {
    const issues = (err as any).issues || (err as any).errors || [];
    const errorResponse: ApiErrorResponse = {
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request payload validation failed',
        details: issues.map((e: any) => ({
          field: Array.isArray(e.path) ? e.path.join('.') : String(e.path),
          message: e.message,
          code: e.code,
        })),
      },
      meta: {
        timestamp: new Date().toISOString(),
      },
    };
    res.status(400).json(errorResponse);
    return;
  }

  // Handle errors with explicit HTTP status codes
  const statusCode = (err as any).statusCode || 500;
  const errorCode = (err as any).code || 'INTERNAL_SERVER_ERROR';

  if (statusCode >= 500) {
    console.error('Unhandled server error:', err);
  }

  const errorResponse: ApiErrorResponse = {
    success: false,
    error: {
      code: errorCode,
      message:
        statusCode >= 500 && process.env.NODE_ENV === 'production'
          ? 'An internal server error occurred'
          : err.message || 'An unexpected error occurred',
    },
    meta: {
      timestamp: new Date().toISOString(),
    },
  };

  res.status(statusCode).json(errorResponse);
}
