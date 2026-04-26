/**
 * Audit Logger Middleware for User Service
 * Logs all requests for security auditing and compliance
 */

import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger';

interface AuditLogEntry {
  timestamp: string;
  requestId: string;
  method: string;
  path: string;
  userId?: string;
  userRole?: string;
  ip: string;
  userAgent?: string;
  statusCode?: number;
  responseTime?: number;
  action?: string;
  targetResource?: string;
  targetResourceId?: string;
  success?: boolean;
  errorCode?: string;
}

// Generate unique request ID
function generateRequestId(): string {
  return `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

// Determine action from method and path
function determineAction(method: string, path: string): string {
  const normalizedPath = path.toLowerCase();

  if (normalizedPath.includes('/favorites')) {
    return method === 'GET' ? 'READ_FAVORITES' :
           method === 'POST' ? 'ADD_FAVORITE' :
           method === 'DELETE' ? 'REMOVE_FAVORITE' : 'UPDATE_FAVORITE';
  }
  if (normalizedPath.includes('/addresses')) {
    return method === 'GET' ? 'READ_ADDRESSES' :
           method === 'POST' ? 'ADD_ADDRESS' :
           method === 'DELETE' ? 'REMOVE_ADDRESS' : 'UPDATE_ADDRESS';
  }
  if (normalizedPath.includes('/preferences')) {
    return method === 'GET' ? 'READ_PREFERENCES' : 'UPDATE_PREFERENCES';
  }
  if (normalizedPath.includes('/emergency-contacts')) {
    return method === 'GET' ? 'READ_EMERGENCY_CONTACTS' :
           method === 'POST' ? 'ADD_EMERGENCY_CONTACT' :
           method === 'DELETE' ? 'REMOVE_EMERGENCY_CONTACT' : 'UPDATE_EMERGENCY_CONTACT';
  }
  if (normalizedPath.includes('/notification')) {
    return method === 'GET' ? 'READ_NOTIFICATION_SETTINGS' : 'UPDATE_NOTIFICATION_SETTINGS';
  }
  if (normalizedPath.includes('/profile') || normalizedPath.includes('/avatar')) {
    return method === 'GET' ? 'READ_PROFILE' :
           method === 'POST' ? 'UPLOAD_AVATAR' : 'UPDATE_PROFILE';
  }
  if (normalizedPath.includes('/search')) {
    return 'SEARCH_USERS';
  }

  // Default user operations
  switch (method) {
    case 'GET': return 'READ_USER';
    case 'POST': return 'CREATE_USER';
    case 'PUT': return 'UPDATE_USER';
    case 'PATCH': return 'PARTIAL_UPDATE_USER';
    case 'DELETE': return 'DELETE_USER';
    default: return 'UNKNOWN_ACTION';
  }
}

// Extract resource ID from path
function extractResourceId(path: string): string | undefined {
  // Match UUID or custom ID patterns in path
  const uuidMatch = path.match(/([a-f0-9-]{36}|[a-z]+-\d+)/i);
  return uuidMatch ? uuidMatch[1] : undefined;
}

/**
 * Audit logging middleware
 * Logs all requests with relevant security information
 */
export function auditLogger(req: Request, res: Response, next: NextFunction): void {
  const startTime = Date.now();
  const requestId = generateRequestId();

  // Attach request ID for tracking
  (req as any).requestId = requestId;
  res.setHeader('X-Request-ID', requestId);

  const user = (req as any).user;
  const action = determineAction(req.method, req.path);
  const targetResourceId = extractResourceId(req.path);

  // Create initial audit entry
  const auditEntry: AuditLogEntry = {
    timestamp: new Date().toISOString(),
    requestId,
    method: req.method,
    path: req.path,
    userId: user?.id,
    userRole: user?.role,
    ip: req.ip || req.socket.remoteAddress || 'unknown',
    userAgent: req.get('User-Agent'),
    action,
    targetResource: 'user',
    targetResourceId,
  };

  // Log request start for write operations
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    logger.info('Audit: Request started', {
      ...auditEntry,
      body: sanitizeBody(req.body),
    });
  }

  // Capture response completion
  res.on('finish', () => {
    const responseTime = Date.now() - startTime;
    const success = res.statusCode < 400;

    const completedEntry: AuditLogEntry = {
      ...auditEntry,
      statusCode: res.statusCode,
      responseTime,
      success,
      errorCode: success ? undefined : getErrorCode(res.statusCode),
    };

    // Log level based on status
    if (res.statusCode >= 500) {
      logger.error('Audit: Server error', completedEntry);
    } else if (res.statusCode >= 400) {
      logger.warn('Audit: Client error', completedEntry);
    } else if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      // Log all write operations at info level
      logger.info('Audit: Request completed', completedEntry);
    } else {
      // Log read operations at debug level
      logger.debug('Audit: Request completed', completedEntry);
    }

    // Log security-relevant events
    if (res.statusCode === 401) {
      logger.warn('Security: Unauthorized access attempt', {
        requestId,
        ip: auditEntry.ip,
        path: req.path,
        userAgent: auditEntry.userAgent,
      });
    } else if (res.statusCode === 403) {
      logger.warn('Security: Forbidden access attempt', {
        requestId,
        userId: auditEntry.userId,
        ip: auditEntry.ip,
        path: req.path,
        targetResourceId,
      });
    }
  });

  next();
}

// Sanitize request body to avoid logging sensitive data
function sanitizeBody(body: any): any {
  if (!body) return undefined;

  const sensitiveFields = ['password', 'token', 'secret', 'creditCard', 'ssn', 'pin'];
  const sanitized = { ...body };

  for (const field of sensitiveFields) {
    if (field in sanitized) {
      sanitized[field] = '[REDACTED]';
    }
  }

  return sanitized;
}

// Map status codes to error codes
function getErrorCode(statusCode: number): string {
  switch (statusCode) {
    case 400: return 'BAD_REQUEST';
    case 401: return 'UNAUTHORIZED';
    case 403: return 'FORBIDDEN';
    case 404: return 'NOT_FOUND';
    case 409: return 'CONFLICT';
    case 422: return 'VALIDATION_ERROR';
    case 429: return 'RATE_LIMITED';
    case 500: return 'INTERNAL_ERROR';
    default: return `HTTP_${statusCode}`;
  }
}

/**
 * Log sensitive data access (for compliance)
 */
export function logSensitiveAccess(
  userId: string,
  accessedUserId: string,
  dataType: string,
  action: string,
  requestId?: string
): void {
  logger.info('Audit: Sensitive data access', {
    timestamp: new Date().toISOString(),
    requestId,
    actorUserId: userId,
    targetUserId: accessedUserId,
    dataType,
    action,
    compliance: true,
  });
}

export default auditLogger;
