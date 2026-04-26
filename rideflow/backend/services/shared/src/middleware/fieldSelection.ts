/**
 * Field Selection Middleware
 * Implements sparse fieldsets to reduce response payload size
 */

import { Request, Response, NextFunction } from 'express';
import { logger } from '../observability/logger';

/**
 * Parse fields parameter from query string
 */
export function parseFields(fieldsParam?: string): string[] | null {
  if (!fieldsParam) {
    return null;
  }

  return fieldsParam.split(',').map(f => f.trim()).filter(Boolean);
}

/**
 * Filter object fields based on selection
 */
export function filterFields<T extends Record<string, any>>(
  obj: T,
  fields: string[] | null
): Partial<T> {
  if (!fields || fields.length === 0) {
    return obj;
  }

  const result: any = {};

  for (const field of fields) {
    // Support nested fields with dot notation
    if (field.includes('.')) {
      const parts = field.split('.');
      const firstPart = parts[0];

      if (obj[firstPart] !== undefined) {
        if (!result[firstPart]) {
          result[firstPart] = {};
        }

        const nestedField = parts.slice(1).join('.');
        const nestedValue = getNestedValue(obj[firstPart], nestedField);

        if (nestedValue !== undefined) {
          setNestedValue(result[firstPart], nestedField, nestedValue);
        }
      }
    } else {
      // Simple field
      if (obj[field] !== undefined) {
        result[field] = obj[field];
      }
    }
  }

  return result;
}

/**
 * Get nested value from object
 */
function getNestedValue(obj: any, path: string): any {
  const parts = path.split('.');
  let current = obj;

  for (const part of parts) {
    if (current === null || current === undefined) {
      return undefined;
    }
    current = current[part];
  }

  return current;
}

/**
 * Set nested value in object
 */
function setNestedValue(obj: any, path: string, value: any): void {
  const parts = path.split('.');
  let current = obj;

  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (!current[part]) {
      current[part] = {};
    }
    current = current[part];
  }

  current[parts[parts.length - 1]] = value;
}

/**
 * Field selection middleware
 */
export function fieldSelectionMiddleware() {
  return (req: Request, res: Response, next: NextFunction) => {
    const originalJson = res.json;

    res.json = function (body: any): Response {
      const fields = parseFields(req.query.fields as string);

      if (fields && fields.length > 0) {
        let filteredBody: any;

        if (Array.isArray(body)) {
          // Filter array of objects
          filteredBody = body.map(item => filterFields(item, fields));
        } else if (body && typeof body === 'object') {
          // Handle paginated responses
          if (body.data && Array.isArray(body.data)) {
            filteredBody = {
              ...body,
              data: body.data.map((item: any) => filterFields(item, fields)),
            };
          } else {
            // Filter single object
            filteredBody = filterFields(body, fields);
          }
        } else {
          filteredBody = body;
        }

        logger.debug('Field selection applied', {
          path: req.path,
          fields,
          originalSize: JSON.stringify(body).length,
          filteredSize: JSON.stringify(filteredBody).length,
        });

        return originalJson.call(this, filteredBody);
      }

      return originalJson.call(this, body);
    };

    next();
  };
}

/**
 * Prisma select helper for field selection
 */
export class PrismaFieldSelector {
  /**
   * Convert field list to Prisma select object
   */
  static toSelect(fields: string[] | null): any {
    if (!fields || fields.length === 0) {
      return undefined;
    }

    const select: any = {};

    for (const field of fields) {
      if (field.includes('.')) {
        // Nested field
        const parts = field.split('.');
        let current = select;

        for (let i = 0; i < parts.length; i++) {
          const part = parts[i];

          if (i === parts.length - 1) {
            // Last part - set to true
            if (typeof current[part] === 'object') {
              current[part].select = current[part].select || {};
              current[part].select[part] = true;
            } else {
              current[part] = true;
            }
          } else {
            // Intermediate part - create select object
            if (!current[part]) {
              current[part] = { select: {} };
            }
            current = current[part].select;
          }
        }
      } else {
        // Simple field
        select[field] = true;
      }
    }

    return select;
  }

  /**
   * Get default fields for a model
   */
  static getDefaultFields(model: string): string[] {
    const defaults: Record<string, string[]> = {
      user: ['id', 'email', 'firstName', 'lastName', 'createdAt'],
      driver: ['id', 'userId', 'rating', 'status', 'vehicleType'],
      ride: ['id', 'riderId', 'driverId', 'status', 'pickupLocation', 'dropoffLocation', 'createdAt'],
      payment: ['id', 'rideId', 'amount', 'status', 'createdAt'],
    };

    return defaults[model] || [];
  }
}

/**
 * Field exclusion middleware (exclude sensitive fields)
 */
export function excludeSensitiveFields(sensitiveFields: string[] = []) {
  const defaultSensitive = [
    'password',
    'passwordHash',
    'accessToken',
    'refreshToken',
    'secret',
    'apiKey',
    'privateKey',
    'ssn',
    'creditCard',
  ];

  const allSensitive = [...defaultSensitive, ...sensitiveFields];

  return (req: Request, res: Response, next: NextFunction) => {
    const originalJson = res.json;

    res.json = function (body: any): Response {
      const cleaned = removeSensitiveFields(body, allSensitive);
      return originalJson.call(this, cleaned);
    };

    next();
  };
}

/**
 * Remove sensitive fields from response
 */
function removeSensitiveFields(obj: any, sensitiveFields: string[]): any {
  if (Array.isArray(obj)) {
    return obj.map(item => removeSensitiveFields(item, sensitiveFields));
  }

  if (obj && typeof obj === 'object') {
    const cleaned: any = {};

    for (const [key, value] of Object.entries(obj)) {
      if (!sensitiveFields.includes(key)) {
        if (typeof value === 'object' && value !== null) {
          cleaned[key] = removeSensitiveFields(value, sensitiveFields);
        } else {
          cleaned[key] = value;
        }
      }
    }

    return cleaned;
  }

  return obj;
}

/**
 * Response size limiter
 */
export function responseSizeLimiter(maxSizeKB = 1024) {
  return (req: Request, res: Response, next: NextFunction) => {
    const originalJson = res.json;

    res.json = function (body: any): Response {
      const size = Buffer.byteLength(JSON.stringify(body));
      const sizeKB = size / 1024;

      if (sizeKB > maxSizeKB) {
        logger.warn('Response size exceeds limit', {
          path: req.path,
          sizeKB: sizeKB.toFixed(2),
          maxSizeKB,
        });

        return this.status(413).json({
          error: 'Response too large',
          message: `Response size (${sizeKB.toFixed(2)}KB) exceeds limit (${maxSizeKB}KB). Use field selection or pagination.`,
        });
      }

      return originalJson.call(this, body);
    };

    next();
  };
}

export default fieldSelectionMiddleware;
