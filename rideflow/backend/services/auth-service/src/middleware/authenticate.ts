/**
 * Authentication Middleware
 * Re-export from auth.ts for compatibility
 */

export {
  authenticate,
  optionalAuth,
  requireRole,
  requireAdmin,
  requireDriver,
  requireSelf,
} from './auth';

export { authenticate as default } from './auth';
