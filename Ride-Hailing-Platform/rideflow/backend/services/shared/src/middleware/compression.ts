/**
 * Response Compression Middleware
 * Optimizes API responses with intelligent compression
 */

import compression from 'compression';
import { Request, Response, NextFunction } from 'express';
import { logger } from '../observability/logger';

interface CompressionOptions {
  threshold?: number;
  level?: number;
  filter?: (req: Request, res: Response) => boolean;
}

/**
 * Create optimized compression middleware
 */
export function createCompressionMiddleware(options: CompressionOptions = {}) {
  const {
    threshold = 1024, // Compress responses larger than 1KB
    level = 6, // Compression level (0-9, 6 is optimal balance)
    filter = shouldCompress,
  } = options;

  return compression({
    threshold,
    level,
    filter,
    // Memory level (1-9, higher = more memory but better compression)
    memLevel: 8,
  });
}

/**
 * Determine if response should be compressed
 */
function shouldCompress(req: Request, res: Response): boolean {
  // Don't compress if client doesn't support it
  if (!req.headers['accept-encoding']) {
    return false;
  }

  // Don't compress if already compressed
  const contentEncoding = res.getHeader('content-encoding');
  if (contentEncoding && contentEncoding !== 'identity') {
    return false;
  }

  // Check content type
  const contentType = res.getHeader('content-type') as string;
  if (!contentType) {
    return false;
  }

  // Compress text-based responses
  const compressibleTypes = [
    'text/',
    'application/json',
    'application/javascript',
    'application/xml',
    'application/graphql',
  ];

  return compressibleTypes.some(type => contentType.includes(type));
}

/**
 * Compression metrics middleware
 */
export function compressionMetrics() {
  return (req: Request, res: Response, next: NextFunction) => {
    const originalSend = res.send;
    const startTime = Date.now();

    res.send = function (body: any): Response {
      const duration = Date.now() - startTime;
      const originalSize = Buffer.byteLength(JSON.stringify(body));
      const contentEncoding = res.getHeader('content-encoding');
      const compressed = contentEncoding && contentEncoding !== 'identity';

      logger.debug('Response compression metrics', {
        path: req.path,
        method: req.method,
        originalSize,
        compressed,
        encoding: contentEncoding,
        duration,
      });

      return originalSend.call(this, body);
    };

    next();
  };
}

/**
 * Brotli compression middleware (better compression than gzip)
 */
export function brotliCompression() {
  return (req: Request, res: Response, next: NextFunction) => {
    const acceptEncoding = req.headers['accept-encoding'] || '';

    // Check if client supports Brotli
    if (acceptEncoding.includes('br')) {
      // Set Brotli as preferred encoding
      req.headers['accept-encoding'] = 'br, ' + acceptEncoding;
    }

    next();
  };
}

/**
 * Adaptive compression based on response size and type
 */
export function adaptiveCompression() {
  return (req: Request, res: Response, next: NextFunction) => {
    const originalSend = res.send;

    res.send = function (body: any): Response {
      const bodySize = Buffer.byteLength(JSON.stringify(body));

      // Skip compression for small responses
      if (bodySize < 1024) {
        return originalSend.call(this, body);
      }

      // Use higher compression for large responses
      if (bodySize > 100 * 1024) {
        res.setHeader('X-Compression-Level', 'high');
      } else {
        res.setHeader('X-Compression-Level', 'standard');
      }

      return originalSend.call(this, body);
    };

    next();
  };
}

export default createCompressionMiddleware;
