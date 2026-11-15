import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { ApiErrorResponse } from '@ai-assistant/shared';

export function errorHandler(err: Error, _req: Request, res: Response, _next: NextFunction): void {
  // Handle Zod Schema Validation Errors
  if (err instanceof ZodError) {
    const errorResponse: ApiErrorResponse = {
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request payload validation failed',
        details: err.errors.map((e) => ({
          field: e.path.join('.'),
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
