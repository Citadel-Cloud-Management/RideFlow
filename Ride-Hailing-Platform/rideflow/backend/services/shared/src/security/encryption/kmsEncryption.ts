/**
 * AWS KMS Integration for Key Management
 *
 * This module provides integration with AWS KMS for:
 * - Data key generation and envelope encryption
 * - Key rotation support
 * - Secure key storage
 *
 * Addresses: DATA-003 - PII fields not encrypted at application level
 */

import * as crypto from 'crypto';

// KMS-related types (to avoid requiring aws-sdk as a hard dependency)
export interface KMSConfig {
  /**
   * AWS KMS Key ARN for data key encryption
   */
  keyArn: string;

  /**
   * AWS region
   */
  region: string;

  /**
   * Optional endpoint for local testing (e.g., LocalStack)
   */
  endpoint?: string;
}

export interface DataKeyResult {
  /**
   * Plaintext data key for encryption operations
   */
  plaintextKey: Buffer;

  /**
   * Encrypted data key (to be stored alongside encrypted data)
   */
  encryptedKey: Buffer;

  /**
   * Key ID used for encryption
   */
  keyId: string;
}

export interface EnvelopeEncryptedData {
  /**
   * Base64-encoded encrypted data key
   */
  encryptedDataKey: string;

  /**
   * Base64-encoded ciphertext
   */
  ciphertext: string;

  /**
   * Base64-encoded IV
   */
  iv: string;

  /**
   * Base64-encoded auth tag
   */
  authTag: string;

  /**
   * KMS key ARN used
   */
  keyArn: string;

  /**
   * Encryption algorithm
   */
  algorithm: string;
}

/**
 * KMS-based envelope encryption service
 *
 * Uses envelope encryption pattern:
 * 1. Generate a data key using KMS
 * 2. Encrypt data locally with the data key
 * 3. Store the encrypted data key alongside the encrypted data
 * 4. For decryption, use KMS to decrypt the data key, then decrypt data locally
 */
export class KMSEncryptionService {
  private kmsClient: any = null;
  private readonly config: KMSConfig;

  constructor(config: KMSConfig) {
    this.config = config;
  }

  /**
   * Lazily initialize KMS client to avoid requiring aws-sdk if not using KMS
   */
  private async getKMSClient(): Promise<any> {
    if (this.kmsClient) {
      return this.kmsClient;
    }

    try {
      // Dynamic import to avoid hard dependency
      const { KMSClient } = await import('@aws-sdk/client-kms');

      this.kmsClient = new KMSClient({
        region: this.config.region,
        ...(this.config.endpoint ? { endpoint: this.config.endpoint } : {}),
      });

      return this.kmsClient;
    } catch (error) {
      throw new Error(
        'AWS SDK is required for KMS encryption. Install @aws-sdk/client-kms: npm install @aws-sdk/client-kms'
      );
    }
  }

  /**
   * Generate a new data key from KMS
   */
  async generateDataKey(): Promise<DataKeyResult> {
    const client = await this.getKMSClient();

    const { GenerateDataKeyCommand } = await import('@aws-sdk/client-kms');

    const command = new GenerateDataKeyCommand({
      KeyId: this.config.keyArn,
      KeySpec: 'AES_256',
    });

    const response = await client.send(command);

    if (!response.Plaintext || !response.CiphertextBlob) {
      throw new Error('Failed to generate data key from KMS');
    }

    return {
      plaintextKey: Buffer.from(response.Plaintext),
      encryptedKey: Buffer.from(response.CiphertextBlob),
      keyId: response.KeyId || this.config.keyArn,
    };
  }

  /**
   * Decrypt an encrypted data key using KMS
   */
  async decryptDataKey(encryptedKey: Buffer): Promise<Buffer> {
    const client = await this.getKMSClient();

    const { DecryptCommand } = await import('@aws-sdk/client-kms');

    const command = new DecryptCommand({
      CiphertextBlob: encryptedKey,
      KeyId: this.config.keyArn,
    });

    const response = await client.send(command);

    if (!response.Plaintext) {
      throw new Error('Failed to decrypt data key from KMS');
    }

    return Buffer.from(response.Plaintext);
  }

  /**
   * Encrypt data using envelope encryption
   */
  async encrypt(plaintext: string): Promise<EnvelopeEncryptedData> {
    const dataKey = await this.generateDataKey();

    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', dataKey.plaintextKey, iv, {
      authTagLength: 16,
    });

    const encrypted = Buffer.concat([
      cipher.update(Buffer.from(plaintext, 'utf8')),
      cipher.final(),
    ]);

    const authTag = cipher.getAuthTag();

    // Clear the plaintext key from memory
    dataKey.plaintextKey.fill(0);

    return {
      encryptedDataKey: dataKey.encryptedKey.toString('base64'),
      ciphertext: encrypted.toString('base64'),
      iv: iv.toString('base64'),
      authTag: authTag.toString('base64'),
      keyArn: this.config.keyArn,
      algorithm: 'AES-256-GCM',
    };
  }

  /**
   * Decrypt envelope-encrypted data
   */
  async decrypt(data: EnvelopeEncryptedData): Promise<string> {
    const encryptedKey = Buffer.from(data.encryptedDataKey, 'base64');
    const plaintextKey = await this.decryptDataKey(encryptedKey);

    const iv = Buffer.from(data.iv, 'base64');
    const ciphertext = Buffer.from(data.ciphertext, 'base64');
    const authTag = Buffer.from(data.authTag, 'base64');

    const decipher = crypto.createDecipheriv('aes-256-gcm', plaintextKey, iv, {
      authTagLength: 16,
    });
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);

    // Clear the plaintext key from memory
    plaintextKey.fill(0);

    return decrypted.toString('utf8');
  }

  /**
   * Re-encrypt data with a new KMS key (for key rotation)
   */
  async rotateKey(
    data: EnvelopeEncryptedData,
    newKeyArn: string,
  ): Promise<EnvelopeEncryptedData> {
    // Decrypt with current key
    const plaintext = await this.decrypt(data);

    // Create new service with new key
    const newService = new KMSEncryptionService({
      ...this.config,
      keyArn: newKeyArn,
    });

    // Encrypt with new key
    return newService.encrypt(plaintext);
  }
}

/**
 * Create KMS encryption service from environment variables
 */
export function createKMSEncryptionService(): KMSEncryptionService | null {
  const keyArn = process.env.AWS_KMS_KEY_ARN;
  const region = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION;

  if (!keyArn || !region) {
    console.warn(
      'KMS encryption not configured. Set AWS_KMS_KEY_ARN and AWS_REGION to enable.'
    );
    return null;
  }

  return new KMSEncryptionService({
    keyArn,
    region,
    endpoint: process.env.AWS_KMS_ENDPOINT,
  });
}

/**
 * Generate a key rotation schedule
 */
export function getKeyRotationSchedule(): {
  rotationIntervalDays: number;
  nextRotationDate: Date;
} {
  const intervalDays = parseInt(process.env.KEY_ROTATION_INTERVAL_DAYS || '90', 10);
  const lastRotation = process.env.LAST_KEY_ROTATION_DATE
    ? new Date(process.env.LAST_KEY_ROTATION_DATE)
    : new Date();

  const nextRotation = new Date(lastRotation);
  nextRotation.setDate(nextRotation.getDate() + intervalDays);

  return {
    rotationIntervalDays: intervalDays,
    nextRotationDate: nextRotation,
  };
}
