import { Request, Response, NextFunction } from 'express';
import { z, ZodSchema, ZodError } from 'zod';
import { logger } from '../utils/logger';

// ===========================================
// XSS SANITIZATION UTILITIES
// ===========================================

/**
 * HTML entities map for XSS prevention
 */
const HTML_ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#x27;',
  '/': '&#x2F;',
  '`': '&#x60;',
  '=': '&#x3D;',
};

/**
 * Dangerous patterns that indicate potential XSS attacks
 */
const XSS_PATTERNS = [
  /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
  /javascript:/gi,
  /on\w+\s*=/gi,
  /vbscript:/gi,
  /expression\s*\(/gi,
];

/**
 * Escapes HTML entities to prevent XSS attacks
 */
function escapeHtml(str: string): string {
  return str.replace(/[&<>"'`=/]/g, (char) => HTML_ENTITIES[char] || char);
}

/**
 * Removes dangerous patterns from string
 */
function removeDangerousPatterns(str: string): string {
  let sanitized = str;
  for (const pattern of XSS_PATTERNS) {
    sanitized = sanitized.replace(pattern, '');
  }
  return sanitized;
}

/**
 * Deep sanitizes an object, escaping HTML entities in all string values
 */
function sanitizeValue(value: unknown, visited = new WeakSet()): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'string') {
    // First remove dangerous patterns, then escape remaining HTML
    return escapeHtml(removeDangerousPatterns(value));
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, visited));
  }

  if (typeof value === 'object') {
    if (visited.has(value as object)) {
      return value; // Prevent circular reference issues
    }
    visited.add(value as object);

    const sanitized: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value)) {
      // Sanitize key names as well
      const sanitizedKey = escapeHtml(key);
      sanitized[sanitizedKey] = sanitizeValue(val, visited);
    }
    return sanitized;
  }

  return value;
}

/**
 * Sanitizes request data (body, query, params)
 */
export function sanitize<T>(data: T): T {
  return sanitizeValue(data) as T;
}

// ===========================================
// VALIDATION ERROR FORMATTING
// ===========================================

export interface ValidationError {
  field: string;
  message: string;
  code?: string;
}

/**
 * Formats Zod errors into a standardized, user-friendly structure
 */
function formatZodErrors(error: ZodError): ValidationError[] {
  return error.errors.map((err) => ({
    field: err.path.join('.') || 'body',
    message: err.message,
    code: err.code,
  }));
}

// ===========================================
// REQUEST VALIDATION MIDDLEWARE FACTORY
// ===========================================

export interface ValidateRequestOptions {
  /** Sanitize string inputs for XSS prevention (default: true) */
  sanitizeStrings?: boolean;
  /** Strip unknown fields from validated data (default: false) */
  stripUnknown?: boolean;
  /** Location to validate: body, query, params (default: body) */
  location?: 'body' | 'query' | 'params';
  /** Custom error message prefix */
  errorPrefix?: string;
}

/**
 * Main validation middleware factory
 * Creates a middleware that validates requests against a Zod schema
 * and sanitizes string inputs to prevent XSS attacks
 */
export const validateRequest = <T extends ZodSchema>(
  schema: T,
  options: ValidateRequestOptions = {}
) => {
  const {
    sanitizeStrings = true,
    stripUnknown = false,
    location = 'body',
    errorPrefix = 'Validation failed',
  } = options;

  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      // Get the data to validate based on location
      let data: unknown;
      switch (location) {
        case 'query':
          data = req.query;
          break;
        case 'params':
          data = req.params;
          break;
        case 'body':
        default:
          data = req.body;
          break;
      }

      // Skip validation for empty body on body location (for GET requests etc.)
      if (location === 'body' && (!data || Object.keys(data as object).length === 0)) {
        return next();
      }

      // Parse and validate with Zod
      const result = schema.safeParse(data);

      if (!result.success) {
        const errors = formatZodErrors(result.error);

        logger.warn('Request validation failed', {
          path: req.path,
          method: req.method,
          location,
          errors,
          ip: req.ip,
          userAgent: req.headers['user-agent'],
        });

        res.status(400).json({
          success: false,
          error: errorPrefix,
          message: 'Request data failed validation',
          details: errors,
        });
        return;
      }

      // Sanitize the validated data if enabled
      let validatedData = result.data;
      if (sanitizeStrings) {
        validatedData = sanitize(validatedData);
      }

      // Replace the request data with validated and sanitized data
      switch (location) {
        case 'query':
          req.query = validatedData as typeof req.query;
          break;
        case 'params':
          req.params = validatedData as typeof req.params;
          break;
        case 'body':
        default:
          req.body = validatedData;
          break;
      }

      next();
    } catch (error) {
      logger.error('Validation middleware error', {
        path: req.path,
        method: req.method,
        error: error instanceof Error ? error.message : 'Unknown error',
      });

      res.status(500).json({
        success: false,
        error: 'Internal validation error',
        message: 'An unexpected error occurred during validation',
      });
    }
  };
};

/**
 * Convenience alias for body validation
 */
export const validateBody = <T extends ZodSchema>(
  schema: T,
  options: Omit<ValidateRequestOptions, 'location'> = {}
) => validateRequest(schema, { ...options, location: 'body' });

/**
 * Convenience alias for query validation
 */
export const validateQuery = <T extends ZodSchema>(
  schema: T,
  options: Omit<ValidateRequestOptions, 'location'> = {}
) => validateRequest(schema, { ...options, location: 'query' });

/**
 * Convenience alias for params validation
 */
export const validateParams = <T extends ZodSchema>(
  schema: T,
  options: Omit<ValidateRequestOptions, 'location'> = {}
) => validateRequest(schema, { ...options, location: 'params' });

// ===========================================
// COMBINED VALIDATION MIDDLEWARE
// ===========================================

export interface CombinedValidationSchemas {
  body?: ZodSchema;
  query?: ZodSchema;
  params?: ZodSchema;
}

/**
 * Creates a middleware that validates body, query, and params in one go
 */
export const validateAll = (
  schemas: CombinedValidationSchemas,
  options: Omit<ValidateRequestOptions, 'location'> = {}
) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    const errors: ValidationError[] = [];

    // Validate params
    if (schemas.params) {
      const result = schemas.params.safeParse(req.params);
      if (!result.success) {
        errors.push(...formatZodErrors(result.error).map(e => ({
          ...e,
          field: 'params.' + e.field,
        })));
      } else {
        req.params = options.sanitizeStrings !== false ? sanitize(result.data) : result.data;
      }
    }

    // Validate query
    if (schemas.query) {
      const result = schemas.query.safeParse(req.query);
      if (!result.success) {
        errors.push(...formatZodErrors(result.error).map(e => ({
          ...e,
          field: 'query.' + e.field,
        })));
      } else {
        req.query = options.sanitizeStrings !== false ? sanitize(result.data) : result.data;
      }
    }

    // Validate body
    if (schemas.body) {
      const result = schemas.body.safeParse(req.body);
      if (!result.success) {
        errors.push(...formatZodErrors(result.error).map(e => ({
          ...e,
          field: 'body.' + e.field,
        })));
      } else {
        req.body = options.sanitizeStrings !== false ? sanitize(result.data) : result.data;
      }
    }

    if (errors.length > 0) {
      logger.warn('Combined request validation failed', {
        path: req.path,
        method: req.method,
        errors,
        ip: req.ip,
      });

      res.status(400).json({
        success: false,
        error: 'Validation failed',
        message: 'Request data failed validation',
        details: errors,
      });
      return;
    }

    next();
  };
};

// ===========================================
// PAYLOAD SECURITY MIDDLEWARE
// ===========================================

/**
 * Checks for prototype pollution attempts
 */
function hasPrototypePollution(obj: unknown, visited = new WeakSet()): boolean {
  if (obj === null || typeof obj !== 'object') {
    return false;
  }

  if (visited.has(obj as object)) {
    return false;
  }
  visited.add(obj as object);

  if (Array.isArray(obj)) {
    return obj.some((item) => hasPrototypePollution(item, visited));
  }

  const forbiddenKeys = ['__proto__', 'constructor', 'prototype'];
  for (const key of Object.keys(obj)) {
    if (forbiddenKeys.includes(key)) {
      return true;
    }
    if (hasPrototypePollution((obj as Record<string, unknown>)[key], visited)) {
      return true;
    }
  }

  return false;
}

/**
 * Gets the maximum depth of an object
 */
function getObjectDepth(obj: unknown, currentDepth = 0): number {
  if (obj === null || typeof obj !== 'object') {
    return currentDepth;
  }

  if (Array.isArray(obj)) {
    if (obj.length === 0) return currentDepth + 1;
    return Math.max(...obj.map((item) => getObjectDepth(item, currentDepth + 1)));
  }

  const values = Object.values(obj);
  if (values.length === 0) return currentDepth + 1;
  return Math.max(...values.map((value) => getObjectDepth(value, currentDepth + 1)));
}

/**
 * Checks if an object contains arrays larger than the specified limit
 */
function hasLargeArrays(obj: unknown, maxSize: number, visited = new WeakSet()): boolean {
  if (obj === null || typeof obj !== 'object') {
    return false;
  }

  if (visited.has(obj as object)) {
    return false;
  }
  visited.add(obj as object);

  if (Array.isArray(obj)) {
    if (obj.length > maxSize) {
      return true;
    }
    return obj.some((item) => hasLargeArrays(item, maxSize, visited));
  }

  return Object.values(obj).some((value) => hasLargeArrays(value, maxSize, visited));
}

export interface PayloadSecurityOptions {
  /** Maximum nesting depth for objects (default: 10) */
  maxDepth?: number;
  /** Maximum array size (default: 1000) */
  maxArraySize?: number;
  /** Check for prototype pollution (default: true) */
  checkPrototypePollution?: boolean;
}

/**
 * Middleware to detect and block malicious payloads
 * - Prevents prototype pollution attacks
 * - Limits object nesting depth (DoS prevention)
 * - Limits array sizes (DoS prevention)
 */
export const payloadSecurity = (options: PayloadSecurityOptions = {}) => {
  const {
    maxDepth = 10,
    maxArraySize = 1000,
    checkPrototypePollution = true,
  } = options;

  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.body || typeof req.body !== 'object') {
      return next();
    }

    try {
      // Check for prototype pollution
      if (checkPrototypePollution && hasPrototypePollution(req.body)) {
        logger.warn('Prototype pollution attempt detected', {
          path: req.path,
          method: req.method,
          ip: req.ip,
          userAgent: req.headers['user-agent'],
        });

        res.status(400).json({
          success: false,
          error: 'Invalid request payload',
          message: 'Request contains forbidden properties',
        });
        return;
      }

      // Check for deeply nested objects
      if (getObjectDepth(req.body) > maxDepth) {
        logger.warn('Deeply nested payload detected', {
          path: req.path,
          method: req.method,
          ip: req.ip,
        });

        res.status(400).json({
          success: false,
          error: 'Invalid request payload',
          message: 'Request payload is too deeply nested',
        });
        return;
      }

      // Check for large arrays
      if (hasLargeArrays(req.body, maxArraySize)) {
        logger.warn('Large array detected in payload', {
          path: req.path,
          method: req.method,
          ip: req.ip,
        });

        res.status(400).json({
          success: false,
          error: 'Invalid request payload',
          message: 'Request contains arrays that are too large',
        });
        return;
      }

      next();
    } catch (error) {
      logger.error('Payload security check error', {
        path: req.path,
        method: req.method,
        error: error instanceof Error ? error.message : 'Unknown error',
      });

      res.status(500).json({
        success: false,
        error: 'Internal validation error',
        message: 'An unexpected error occurred during security validation',
      });
    }
  };
};

// ===========================================
// CONTENT TYPE VALIDATION
// ===========================================

/**
 * Validates that the request has an acceptable content type
 */
export const validateContentType = (allowedTypes: string[] = ['application/json']) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    // Skip for methods that typically don't have a body
    if (['GET', 'HEAD', 'DELETE', 'OPTIONS'].includes(req.method)) {
      return next();
    }

    const contentLength = parseInt(req.headers['content-length'] || '0', 10);
    const contentType = req.headers['content-type'];

    // If there's a body but no content-type
    if (contentLength > 0) {
      if (!contentType) {
        res.status(415).json({
          success: false,
          error: 'Unsupported Media Type',
          message: 'Content-Type header is required',
        });
        return;
      }

      const isAllowed = allowedTypes.some((type) =>
        contentType.toLowerCase().includes(type.toLowerCase())
      );

      if (!isAllowed) {
        logger.warn('Invalid content type', {
          path: req.path,
          method: req.method,
          contentType,
          allowedTypes,
        });

        res.status(415).json({
          success: false,
          error: 'Unsupported Media Type',
          message: 'Content-Type must be one of: ' + allowedTypes.join(', '),
        });
        return;
      }
    }

    next();
  };
};

// ===========================================
// PAYLOAD SIZE LIMIT
// ===========================================

/**
 * Parses size strings like '10mb' into bytes
 */
function parseSize(size: string): number {
  const units: Record<string, number> = {
    b: 1,
    kb: 1024,
    mb: 1024 * 1024,
    gb: 1024 * 1024 * 1024,
  };

  const match = size.toLowerCase().match(/^(\d+(?:\.\d+)?)(b|kb|mb|gb)$/);
  if (!match) {
    throw new Error('Invalid size format: ' + size);
  }

  const value = parseFloat(match[1]);
  const unit = match[2];

  return Math.floor(value * units[unit]);
}

export interface PayloadSizeLimitOptions {
  /** Maximum payload size (e.g., '10mb', '1kb') */
  maxSize: string;
}

/**
 * Middleware to enforce payload size limits
 */
export const payloadSizeLimit = (options: PayloadSizeLimitOptions = { maxSize: '10mb' }) => {
  const maxBytes = parseSize(options.maxSize);

  return (req: Request, res: Response, next: NextFunction): void => {
    const contentLength = parseInt(req.headers['content-length'] || '0', 10);

    if (contentLength > maxBytes) {
      logger.warn('Payload size limit exceeded', {
        path: req.path,
        method: req.method,
        contentLength,
        maxBytes,
        ip: req.ip,
      });

      res.status(413).json({
        success: false,
        error: 'Payload too large',
        message: 'Request body exceeds maximum size of ' + options.maxSize,
      });
      return;
    }

    next();
  };
};

// ===========================================
// COMBINED REQUEST VALIDATION MIDDLEWARE
// ===========================================

export interface RequestValidationOptions {
  /** Maximum payload size (default: '10mb') */
  maxPayloadSize?: string;
  /** Allowed content types (default: ['application/json']) */
  allowedContentTypes?: string[];
  /** Payload security options */
  security?: PayloadSecurityOptions;
}

/**
 * Combined validation middleware that applies all security checks:
 * - Payload size limit
 * - Content type validation
 * - Payload security (prototype pollution, depth, array size)
 *
 * Apply this middleware before route-specific schema validation
 */
export const requestValidation = (options: RequestValidationOptions = {}) => {
  const middlewares = [
    payloadSizeLimit({ maxSize: options.maxPayloadSize || '10mb' }),
    validateContentType(options.allowedContentTypes || ['application/json']),
    payloadSecurity(options.security || {}),
  ];

  return (req: Request, res: Response, next: NextFunction): void => {
    let index = 0;

    const runNext = (err?: Error): void => {
      if (err) {
        return next(err);
      }

      if (index >= middlewares.length) {
        return next();
      }

      const middleware = middlewares[index++];
      try {
        middleware(req, res, runNext as NextFunction);
      } catch (error) {
        next(error);
      }
    };

    runNext();
  };
};
