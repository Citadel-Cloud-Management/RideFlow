import crypto from 'crypto';
import { config } from '../config/index';
import { logger } from '../config/logger';

/**
 * Payment Token Encryption Utility
 *
 * This module provides secure encryption for sensitive payment data
 * using AES-256-GCM for PCI DSS compliance.
 *
 * SECURITY REQUIREMENTS:
 * - PAYMENT_ENCRYPTION_KEY must be 32 bytes (256 bits) hex-encoded (64 chars)
 * - Key must be stored in secure vault (Azure Key Vault, AWS KMS, HashiCorp Vault)
 * - Key rotation should be implemented quarterly
 */

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 16; // 128 bits
const AUTH_TAG_LENGTH = 16; // 128 bits
const SALT_LENGTH = 32;

// Get encryption key from environment - REQUIRED for production
function getEncryptionKey(): Buffer {
  const envKey = process.env.PAYMENT_ENCRYPTION_KEY;

  // In production, PAYMENT_ENCRYPTION_KEY is REQUIRED
  if (config.isProd && (!envKey || envKey.length !== 64)) {
    throw new Error(
      'PAYMENT_ENCRYPTION_KEY environment variable is required in production.\n' +
      'The key must be a 64-character hex string (32 bytes).\n' +
      'Generate a secure key using: openssl rand -hex 32'
    );
  }

  // Validate key format if provided
  if (envKey) {
    if (envKey.length !== 64) {
      throw new Error(
        'PAYMENT_ENCRYPTION_KEY must be exactly 64 characters (32 bytes hex-encoded).\n' +
        'Generate a secure key using: openssl rand -hex 32'
      );
    }
    // Validate hex format
    if (!/^[0-9a-fA-F]{64}$/.test(envKey)) {
      throw new Error('PAYMENT_ENCRYPTION_KEY must be a valid hex string.');
    }
    return Buffer.from(envKey, 'hex');
  }

  // Development fallback: Derive key from JWT_SECRET (NOT FOR PRODUCTION)
  if (config.isDev) {
    logger.warn('Using derived encryption key for development. Set PAYMENT_ENCRYPTION_KEY for production use.');
    const salt = crypto.createHash('sha256').update('rideflow-payment-salt').digest();
    return crypto.pbkdf2Sync(config.server.jwtSecret, salt, 100000, 32, 'sha512');
  }

  // Shouldn't reach here, but fail safe
  throw new Error(
    'PAYMENT_ENCRYPTION_KEY environment variable is required.\n' +
    'Generate a secure key using: openssl rand -hex 32'
  );
}

/**
 * Encrypts sensitive payment data using AES-256-GCM
 *
 * @param plaintext - The sensitive data to encrypt (e.g., payment token)
 * @returns Encrypted string in format: iv:authTag:ciphertext (all base64)
 */
export function encryptPaymentToken(plaintext: string): string {
  if (!plaintext) {
    throw new Error('Cannot encrypt empty value');
  }

  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);

  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });

  let encrypted = cipher.update(plaintext, 'utf8', 'base64');
  encrypted += cipher.final('base64');

  const authTag = cipher.getAuthTag();

  // Format: iv:authTag:ciphertext (all base64 encoded)
  return `${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted}`;
}

/**
 * Decrypts payment data encrypted with encryptPaymentToken
 *
 * @param encryptedData - The encrypted string in format: iv:authTag:ciphertext
 * @returns Decrypted plaintext string
 */
export function decryptPaymentToken(encryptedData: string): string {
  if (!encryptedData) {
    throw new Error('Cannot decrypt empty value');
  }

  // Handle legacy plaintext tokens (migration support)
  if (!encryptedData.includes(':')) {
    logger.warn('Legacy unencrypted token detected. Migrate to encrypted format.');
    return encryptedData;
  }

  const parts = encryptedData.split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted data format');
  }

  const [ivBase64, authTagBase64, ciphertext] = parts;
  const key = getEncryptionKey();
  const iv = Buffer.from(ivBase64, 'base64');
  const authTag = Buffer.from(authTagBase64, 'base64');

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });

  decipher.setAuthTag(authTag);

  let decrypted = decipher.update(ciphertext, 'base64', 'utf8');
  decrypted += decipher.final('utf8');

  return decrypted;
}

/**
 * Validates that a string appears to be an encrypted token
 *
 * @param token - The token string to check
 * @returns true if the token appears to be encrypted
 */
export function isEncryptedToken(token: string): boolean {
  if (!token) return false;

  const parts = token.split(':');
  if (parts.length !== 3) return false;

  // Check if parts look like valid base64
  const base64Regex = /^[A-Za-z0-9+/]+=*$/;
  return parts.every(part => base64Regex.test(part) && part.length > 0);
}

/**
 * Masks a payment token for logging (shows only last 4 chars)
 *
 * @param token - The token to mask
 * @returns Masked token string safe for logging
 */
export function maskToken(token: string): string {
  if (!token || token.length < 8) return '****';
  return `****${token.slice(-4)}`;
}

/**
 * Generates a secure random token for idempotency keys, references, etc.
 *
 * @param length - Desired length of the token (default: 32)
 * @returns Random hex string
 */
export function generateSecureToken(length: number = 32): string {
  return crypto.randomBytes(Math.ceil(length / 2)).toString('hex').slice(0, length);
}

export const paymentCrypto = {
  encrypt: encryptPaymentToken,
  decrypt: decryptPaymentToken,
  isEncrypted: isEncryptedToken,
  mask: maskToken,
  generateToken: generateSecureToken,
};
