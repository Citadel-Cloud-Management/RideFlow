/**
 * MFA Module Exports
 * Central export point for all MFA-related functionality
 */

// Providers
export { totpProvider, TOTPProvider } from './totpProvider';
export { smsProvider, SMSProvider } from './smsProvider';
export { emailProvider, EmailProvider } from './emailProvider';
export { backupCodesManager, BackupCodesManager } from './backupCodes';
export { webAuthnProvider, WebAuthnProvider } from './webauthn';

// Manager
export { mfaManager, MFAManager, MFAMethod } from './mfaManager';

// Types
export type {
  TOTPSetupResult,
  TOTPVerifyOptions,
} from './totpProvider';

export type {
  SMSOTPOptions,
  SMSVerifyResult,
} from './smsProvider';

export type {
  EmailOTPOptions,
  EmailVerifyResult,
} from './emailProvider';

export type {
  BackupCode,
  BackupCodesResult,
} from './backupCodes';

export type {
  WebAuthnCredential,
  WebAuthnDevice,
} from './webauthn';

export type {
  MFASettings,
  MFASetupResult,
  MFAChallengeResult,
  MFAVerifyResult,
} from './mfaManager';
