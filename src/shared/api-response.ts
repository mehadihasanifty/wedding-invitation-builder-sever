
import type { Response } from "express";

/**
 * Standard API response structure.
 */
export interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data?: T;
  errors?: unknown;
  meta: {
    timestamp: string;
    [key: string]: unknown;
  };
}

/**
 * Send a successful API response.
 */
export function sendSuccess<T>(
  res: Response,
  message: string,
  data: T,
  statusCode = 200,
  metadata: Record<string, unknown> = {}
) {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
    meta: {
      ...metadata,
      timestamp: new Date().toISOString(),
    },
  } satisfies ApiEnvelope<T>);
}

/**
 * Send a failed API response.
 */
export function sendError(
  res: Response,
  message: string,
  statusCode = 500,
  errors?: unknown
) {
  return res.status(statusCode).json({
    success: false,
    message,
    ...(errors !== undefined ? { errors } : {}),
    meta: {
      timestamp: new Date().toISOString(),
    },
  } satisfies ApiEnvelope<never>);
}
