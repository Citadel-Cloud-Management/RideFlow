import { Request, Response, NextFunction } from 'express';
import { MapProvider } from '../types/maps';
import { logger } from '../config/logger';

// ============================================
// CUSTOM ERROR CLASSES
// ============================================

export class MapsApiError extends Error {
  constructor(
    message: string,
    public statusCode: number = 500,
    public provider?: MapProvider,
    public originalError?: any
  ) {
    super(message);
    this.name = 'MapsApiError';
    Error.captureStackTrace(this, this.constructor);
  }
}

export class GeocodingError extends MapsApiError {
  constructor(message: string, provider?: MapProvider, originalError?: any) {
    super(message, 400, provider, originalError);
    this.name = 'GeocodingError';
  }
}

export class RoutingError extends MapsApiError {
  constructor(message: string, provider?: MapProvider, originalError?: any) {
    super(message, 400, provider, originalError);
    this.name = 'RoutingError';
  }
}

export class ProviderError extends MapsApiError {
  constructor(message: string, provider: MapProvider, originalError?: any) {
    super(message, 503, provider, originalError);
    this.name = 'ProviderError';
  }
}

export class RateLimitError extends MapsApiError {
  constructor(message: string, public retryAfter?: number) {
    super(message, 429);
    this.name = 'RateLimitError';
  }
}

export class ValidationError extends MapsApiError {
  constructor(message: string, public validationErrors?: any[]) {
    super(message, 400);
    this.name = 'ValidationError';
  }
}

export class QuotaExceededError extends MapsApiError {
  constructor(message: string, provider?: MapProvider) {
    super(message, 429, provider);
    this.name = 'QuotaExceededError';
  }
}

// ============================================
// ERROR HANDLER MIDDLEWARE
// ============================================

export function errorHandler(
  error: Error | MapsApiError,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  logger.error({
    name: error.name,
    message: error.message,
    stack: error.stack,
    path: req.path,
    method: req.method,
  }, 'Error occurred');

  // Handle known error types
  if (error instanceof MapsApiError) {
    handleMapsApiError(error, req, res);
    return;
  }

  // Handle validation errors from Zod or other validators
  if (error.name === 'ZodError') {
    handleValidationError(error, req, res);
    return;
  }

  // Handle axios errors (from provider API calls)
  if (isAxiosError(error)) {
    handleProviderApiError(error, req, res);
    return;
  }

  // Default error response
  res.status(500).json({
    error: 'Internal server error',
    message: process.env.NODE_ENV === 'development' ? error.message : 'An unexpected error occurred',
    timestamp: new Date().toISOString(),
    path: req.path,
  });
}

// ============================================
// SPECIFIC ERROR HANDLERS
// ============================================

function handleMapsApiError(error: MapsApiError, req: Request, res: Response): void {
  const response: any = {
    error: error.name,
    message: error.message,
    statusCode: error.statusCode,
    timestamp: new Date().toISOString(),
    path: req.path,
  };

  if (error.provider) {
    response.provider = error.provider;
  }

  if (error instanceof RateLimitError && error.retryAfter) {
    response.retryAfter = error.retryAfter;
    res.setHeader('Retry-After', error.retryAfter.toString());
  }

  if (error instanceof ValidationError && error.validationErrors) {
    response.validationErrors = error.validationErrors;
  }

  if (process.env.NODE_ENV === 'development' && error.originalError) {
    response.originalError = {
      message: error.originalError.message,
      stack: error.originalError.stack,
    };
  }

  res.status(error.statusCode).json(response);
}

function handleValidationError(error: any, req: Request, res: Response): void {
  const validationErrors = error.errors || [];

  res.status(400).json({
    error: 'ValidationError',
    message: 'Request validation failed',
    validationErrors: validationErrors.map((err: any) => ({
      field: err.path?.join('.'),
      message: err.message,
      code: err.code,
    })),
    timestamp: new Date().toISOString(),
    path: req.path,
  });
}

function handleProviderApiError(error: any, req: Request, res: Response): void {
  const response = error.response;
  const provider = detectProvider(error);

  // Map provider-specific errors
  const mappedError = mapProviderError(response, provider);

  res.status(mappedError.statusCode).json({
    error: mappedError.type,
    message: mappedError.message,
    provider,
    providerStatusCode: response?.status,
    timestamp: new Date().toISOString(),
    path: req.path,
    ...(process.env.NODE_ENV === 'development' && {
      providerResponse: response?.data,
    }),
  });
}

// ============================================
// PROVIDER-SPECIFIC ERROR HANDLING
// ============================================

function mapProviderError(response: any, provider?: MapProvider): {
  type: string;
  message: string;
  statusCode: number;
} {
  const status = response?.status;
  const data = response?.data;

  // Google Maps errors
  if (provider === MapProvider.GOOGLE) {
    return mapGoogleMapsError(data, status);
  }

  // Mapbox errors
  if (provider === MapProvider.MAPBOX) {
    return mapMapboxError(data, status);
  }

  // HERE errors
  if (provider === MapProvider.HERE) {
    return mapHereError(data, status);
  }

  // OSM errors
  if (provider === MapProvider.OSM) {
    return mapOsmError(data, status);
  }

  // Default error mapping
  if (status === 401 || status === 403) {
    return {
      type: 'AuthenticationError',
      message: 'Provider authentication failed',
      statusCode: 503,
    };
  }

  if (status === 429) {
    return {
      type: 'QuotaExceededError',
      message: 'Provider rate limit or quota exceeded',
      statusCode: 429,
    };
  }

  if (status >= 500) {
    return {
      type: 'ProviderError',
      message: 'Map provider service unavailable',
      statusCode: 503,
    };
  }

  return {
    type: 'ProviderError',
    message: data?.message || 'Provider request failed',
    statusCode: 400,
  };
}

function mapGoogleMapsError(data: any, status: number): {
  type: string;
  message: string;
  statusCode: number;
} {
  const googleStatus = data?.status;

  const errorMap: Record<string, { type: string; message: string; statusCode: number }> = {
    ZERO_RESULTS: {
      type: 'NotFoundError',
      message: 'No results found for the given request',
      statusCode: 404,
    },
    INVALID_REQUEST: {
      type: 'ValidationError',
      message: 'Invalid request parameters',
      statusCode: 400,
    },
    OVER_QUERY_LIMIT: {
      type: 'QuotaExceededError',
      message: 'Google Maps API quota exceeded',
      statusCode: 429,
    },
    REQUEST_DENIED: {
      type: 'AuthenticationError',
      message: 'Google Maps API request denied',
      statusCode: 403,
    },
    UNKNOWN_ERROR: {
      type: 'ProviderError',
      message: 'Google Maps API encountered an error',
      statusCode: 503,
    },
    NOT_FOUND: {
      type: 'NotFoundError',
      message: 'Location not found',
      statusCode: 404,
    },
  };

  return errorMap[googleStatus] || {
    type: 'ProviderError',
    message: data?.error_message || 'Google Maps API error',
    statusCode: status || 500,
  };
}

function mapMapboxError(data: any, status: number): {
  type: string;
  message: string;
  statusCode: number;
} {
  const message = data?.message || '';

  if (message.includes('Not Authorized') || status === 401) {
    return {
      type: 'AuthenticationError',
      message: 'Mapbox API authentication failed',
      statusCode: 503,
    };
  }

  if (message.includes('rate limit') || status === 429) {
    return {
      type: 'QuotaExceededError',
      message: 'Mapbox API rate limit exceeded',
      statusCode: 429,
    };
  }

  if (message.includes('No results found')) {
    return {
      type: 'NotFoundError',
      message: 'No results found',
      statusCode: 404,
    };
  }

  return {
    type: 'ProviderError',
    message: data?.message || 'Mapbox API error',
    statusCode: status || 500,
  };
}

function mapHereError(data: any, status: number): {
  type: string;
  message: string;
  statusCode: number;
} {
  const error = data?.error || data?.title;

  if (error === 'Unauthorized' || status === 401 || status === 403) {
    return {
      type: 'AuthenticationError',
      message: 'HERE API authentication failed',
      statusCode: 503,
    };
  }

  if (status === 429) {
    return {
      type: 'QuotaExceededError',
      message: 'HERE API rate limit exceeded',
      statusCode: 429,
    };
  }

  return {
    type: 'ProviderError',
    message: data?.detail || data?.title || 'HERE API error',
    statusCode: status || 500,
  };
}

function mapOsmError(data: any, status: number): {
  type: string;
  message: string;
  statusCode: number;
} {
  if (status === 429) {
    return {
      type: 'QuotaExceededError',
      message: 'OSM API rate limit exceeded',
      statusCode: 429,
    };
  }

  if (status === 503) {
    return {
      type: 'ProviderError',
      message: 'OSM service temporarily unavailable',
      statusCode: 503,
    };
  }

  return {
    type: 'ProviderError',
    message: data?.error || 'OSM API error',
    statusCode: status || 500,
  };
}

// ============================================
// HELPER FUNCTIONS
// ============================================

function isAxiosError(error: any): boolean {
  return error.isAxiosError === true || error.response !== undefined;
}

function detectProvider(error: any): MapProvider | undefined {
  const url = error.config?.url || error.request?.url || '';

  if (url.includes('googleapis.com/maps')) {
    return MapProvider.GOOGLE;
  }
  if (url.includes('mapbox.com') || url.includes('api.mapbox')) {
    return MapProvider.MAPBOX;
  }
  if (url.includes('here.com') || url.includes('api.here')) {
    return MapProvider.HERE;
  }
  if (url.includes('openstreetmap.org') || url.includes('nominatim') || url.includes('osrm')) {
    return MapProvider.OSM;
  }

  return undefined;
}

// ============================================
// ASYNC ERROR WRAPPER
// ============================================

// Wrapper for async route handlers to catch errors
export function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<any>) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

// Not found handler
export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    error: 'NotFound',
    message: `Route ${req.method} ${req.path} not found`,
    timestamp: new Date().toISOString(),
  });
}
