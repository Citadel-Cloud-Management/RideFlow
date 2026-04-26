/**
 * MFA Routes
 * Defines all MFA-related API endpoints
 */

import { Router } from 'express';
import * as mfaController from './mfaController';
import { authenticate } from '../middleware/authenticate';
import { rateLimitStrict } from '../middleware/rateLimit';

const router = Router();

/**
 * MFA Setup Routes
 * These require authentication
 */

// Setup TOTP (Authenticator App)
router.post(
  '/setup/totp',
  authenticate,
  rateLimitStrict,
  mfaController.setupTOTP
);

// Setup SMS
router.post(
  '/setup/sms',
  authenticate,
  rateLimitStrict,
  mfaController.setupSMS
);

// Setup Email
router.post(
  '/setup/email',
  authenticate,
  rateLimitStrict,
  mfaController.setupEmail
);

// Verify and enable MFA method
router.post(
  '/verify',
  authenticate,
  rateLimitStrict,
  mfaController.verifyAndEnable
);

// Enable MFA (alias for verify)
router.post(
  '/enable',
  authenticate,
  rateLimitStrict,
  mfaController.verifyAndEnable
);

// Disable MFA
router.post(
  '/disable',
  authenticate,
  rateLimitStrict,
  mfaController.disableMFA
);

/**
 * MFA Challenge Routes
 * Used during login flow
 */

// Create MFA challenge
router.post(
  '/challenge',
  rateLimitStrict,
  mfaController.createChallenge
);

// Validate MFA challenge
router.post(
  '/validate',
  rateLimitStrict,
  mfaController.validateChallenge
);

/**
 * MFA Settings Routes
 */

// Get MFA settings
router.get(
  '/settings',
  authenticate,
  mfaController.getSettings
);

/**
 * Backup Codes Routes
 */

// Generate new backup codes
router.post(
  '/backup-codes',
  authenticate,
  rateLimitStrict,
  mfaController.generateBackupCodes
);

// Get backup codes metadata
router.get(
  '/backup-codes/metadata',
  authenticate,
  mfaController.getBackupCodesMetadata
);

/**
 * Device Trust Routes
 */

// Trust current device
router.post(
  '/trust-device',
  authenticate,
  rateLimitStrict,
  mfaController.trustDevice
);

/**
 * WebAuthn Routes
 */

// Start WebAuthn registration
router.post(
  '/webauthn/register/start',
  authenticate,
  mfaController.startWebAuthnRegistration
);

// Verify WebAuthn registration
router.post(
  '/webauthn/register/verify',
  authenticate,
  rateLimitStrict,
  mfaController.verifyWebAuthnRegistration
);

// Start WebAuthn authentication
router.post(
  '/webauthn/authenticate/start',
  mfaController.startWebAuthnAuthentication
);

// Verify WebAuthn authentication
router.post(
  '/webauthn/authenticate/verify',
  rateLimitStrict,
  mfaController.verifyWebAuthnAuthentication
);

export { router as mfaRoutes };
