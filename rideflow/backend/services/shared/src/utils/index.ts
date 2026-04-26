/**
 * Utils Module Index
 *
 * Exports utility functions and classes for RideFlow services.
 */

// Secret rotation client for AWS Secrets Manager
export {
  SecretRotationClient,
  getSecretRotationClient,
  getSecret,
  getSecretKey,
  validateCredential,
} from './secretRotationClient';

export type {
  SecretCache,
  SecretRotationConfig,
  RotatedSecret,
  SecretRotationEvents,
} from './secretRotationClient';

// Secrets validation utilities
export {
  validateSecrets,
  validateServiceSecrets,
  getServiceSecrets,
  COMMON_SECRETS,
  SERVICE_SPECIFIC_SECRETS,
} from './secretsValidation';

export type {
  SecretRequirement,
  ValidationOptions,
  ValidationResult,
} from './secretsValidation';
