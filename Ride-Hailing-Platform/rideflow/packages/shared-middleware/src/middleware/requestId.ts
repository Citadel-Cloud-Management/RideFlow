import type { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';

export const REQUEST_ID_HEADER = 'X-Request-ID';

/**
 * Request ID middleware
 * Assigns a unique ID to each request for tracing
 */
export function requestId(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  // Use existing request ID from header or generate new one
  const id = req.get(REQUEST_ID_HEADER) || uuidv4();

  // Attach to request object
  req.requestId = id;

  // Set response header
  res.setHeader(REQUEST_ID_HEADER, id);

  next();
}
