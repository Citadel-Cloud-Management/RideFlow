/**
 * Request Validation Schemas
 *
 * This module exports all Zod schemas for request validation.
 * Use these schemas with the validateRequest middleware from validation.ts
 *
 * @example
 * ```typescript
 * import { validateRequest } from '../middleware/validation';
 * import { createRideSchema } from '../schemas';
 *
 * router.post('/rides', validateRequest(createRideSchema), createRideHandler);
 * ```
 */

// Common field validators
export * from './common';

// Auth schemas
export * from './auth';

// Ride schemas
export * from './rides';

// User schemas
export * from './users';

// Driver schemas
export * from './drivers';

// Payment schemas
export * from './payments';
