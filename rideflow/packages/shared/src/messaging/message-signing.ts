/**
 * ===========================================
 * RideFlow Message Signing Module
 * HMAC-based message authentication for SQS/SNS
 * ===========================================
 *
 * This module provides cryptographic message signing and verification
 * for all inter-service messaging via SQS and SNS to ensure:
 * - Message integrity (tampering detection)
 * - Message authenticity (sender verification)
 * - Replay attack protection (timestamp validation)
 */

import crypto from 'crypto';

// ===========================================
// TYPES & INTERFACES
// ===========================================

export interface SignedMessage<T = unknown> {
  /** Original message payload */
  payload: T;
  /** Message metadata */
  metadata: MessageMetadata;
  /** HMAC signature */
  signature: string;
}

export interface MessageMetadata {
  /** Unique message ID */
  messageId: string;
  /** ISO 8601 timestamp */
  timestamp: string;
  /** Sending service name */
  source: string;
  /** Message type/event name */
  eventType: string;
  /** Schema version for forward compatibility */
  schemaVersion: string;
  /** Nonce to prevent replay attacks */
  nonce: string;
}

export interface MessageSigningConfig {
  /** HMAC secret key (from AWS Secrets Manager) */
  secretKey: string;
  /** Hash algorithm (default: sha256) */
  algorithm?: 'sha256' | 'sha384' | 'sha512';
  /** Max age for message timestamp validation (ms) */
  maxMessageAge?: number;
  /** Service name for source identification */
  serviceName: string;
}

export interface VerificationResult {
  valid: boolean;
  error?: string;
  payload?: unknown;
  metadata?: MessageMetadata;
}

// ===========================================
// MESSAGE SIGNING CLASS
// ===========================================

export class MessageSigner {
  private readonly secretKey: Buffer;
  private readonly algorithm: string;
  private readonly maxMessageAge: number;
  private readonly serviceName: string;
  private readonly usedNonces: Map<string, number> = new Map();
  private readonly nonceCleanupInterval: NodeJS.Timeout;

  constructor(config: MessageSigningConfig) {
    if (!config.secretKey || config.secretKey.length < 32) {
      throw new Error('Secret key must be at least 32 characters');
    }

    this.secretKey = Buffer.from(config.secretKey, 'utf-8');
    this.algorithm = config.algorithm || 'sha256';
    this.maxMessageAge = config.maxMessageAge || 5 * 60 * 1000; // 5 minutes default
    this.serviceName = config.serviceName;

    // Clean up old nonces every minute
    this.nonceCleanupInterval = setInterval(
      () => this.cleanupNonces(),
      60 * 1000
    );
  }

  /**
   * Sign a message payload with HMAC
   */
  sign<T>(payload: T, eventType: string, schemaVersion = '1.0'): SignedMessage<T> {
    const metadata: MessageMetadata = {
      messageId: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      source: this.serviceName,
      eventType,
      schemaVersion,
      nonce: crypto.randomBytes(16).toString('hex'),
    };

    const signature = this.computeSignature(payload, metadata);

    return {
      payload,
      metadata,
      signature,
    };
  }

  /**
   * Verify a signed message
   */
  verify<T>(message: SignedMessage<T>): VerificationResult {
    try {
      // 1. Check message structure
      if (!message.payload || !message.metadata || !message.signature) {
        return { valid: false, error: 'Invalid message structure' };
      }

      // 2. Validate timestamp (prevent replay of old messages)
      const messageTime = new Date(message.metadata.timestamp).getTime();
      const now = Date.now();
      const age = now - messageTime;

      if (age > this.maxMessageAge) {
        return {
          valid: false,
          error: `Message too old: ${age}ms (max: ${this.maxMessageAge}ms)`,
        };
      }

      if (age < -60000) {
        // Allow 1 minute clock skew
        return {
          valid: false,
          error: 'Message timestamp is in the future',
        };
      }

      // 3. Check nonce (prevent replay attacks)
      if (this.usedNonces.has(message.metadata.nonce)) {
        return {
          valid: false,
          error: 'Nonce already used (potential replay attack)',
        };
      }

      // 4. Compute and compare signature
      const expectedSignature = this.computeSignature(
        message.payload,
        message.metadata
      );

      const isValid = crypto.timingSafeEqual(
        Buffer.from(message.signature, 'hex'),
        Buffer.from(expectedSignature, 'hex')
      );

      if (!isValid) {
        return {
          valid: false,
          error: 'Signature verification failed',
        };
      }

      // 5. Store nonce to prevent replay
      this.usedNonces.set(message.metadata.nonce, now);

      return {
        valid: true,
        payload: message.payload,
        metadata: message.metadata,
      };
    } catch (error) {
      return {
        valid: false,
        error: `Verification error: ${error instanceof Error ? error.message : 'Unknown'}`,
      };
    }
  }

  /**
   * Compute HMAC signature for message
   */
  private computeSignature<T>(payload: T, metadata: MessageMetadata): string {
    // Create canonical string for signing
    const canonicalString = this.createCanonicalString(payload, metadata);

    // Compute HMAC
    const hmac = crypto.createHmac(this.algorithm, this.secretKey);
    hmac.update(canonicalString);

    return hmac.digest('hex');
  }

  /**
   * Create deterministic canonical string for signing
   */
  private createCanonicalString<T>(payload: T, metadata: MessageMetadata): string {
    // Sort metadata keys for deterministic ordering
    const metadataString = [
      `eventType:${metadata.eventType}`,
      `messageId:${metadata.messageId}`,
      `nonce:${metadata.nonce}`,
      `schemaVersion:${metadata.schemaVersion}`,
      `source:${metadata.source}`,
      `timestamp:${metadata.timestamp}`,
    ].join('\n');

    // Stringify payload with sorted keys
    const payloadString = JSON.stringify(payload, this.sortedReplacer);

    return `${metadataString}\n${payloadString}`;
  }

  /**
   * JSON replacer that sorts object keys
   */
  private sortedReplacer = (_key: string, value: unknown): unknown => {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return Object.keys(value as Record<string, unknown>)
        .sort()
        .reduce((sorted, key) => {
          sorted[key] = (value as Record<string, unknown>)[key];
          return sorted;
        }, {} as Record<string, unknown>);
    }
    return value;
  };

  /**
   * Clean up expired nonces
   */
  private cleanupNonces(): void {
    const cutoff = Date.now() - this.maxMessageAge * 2;
    for (const [nonce, timestamp] of this.usedNonces.entries()) {
      if (timestamp < cutoff) {
        this.usedNonces.delete(nonce);
      }
    }
  }

  /**
   * Cleanup resources on shutdown
   */
  destroy(): void {
    clearInterval(this.nonceCleanupInterval);
    this.usedNonces.clear();
  }
}

// ===========================================
// SQS MESSAGE WRAPPER
// ===========================================

export interface SQSSignedMessageBody<T = unknown> {
  signedMessage: SignedMessage<T>;
}

/**
 * Create a signed message body for SQS
 */
export function createSignedSQSMessage<T>(
  signer: MessageSigner,
  payload: T,
  eventType: string,
  schemaVersion = '1.0'
): string {
  const signedMessage = signer.sign(payload, eventType, schemaVersion);
  const body: SQSSignedMessageBody<T> = { signedMessage };
  return JSON.stringify(body);
}

/**
 * Parse and verify a signed SQS message
 */
export function verifySignedSQSMessage<T>(
  signer: MessageSigner,
  messageBody: string
): VerificationResult {
  try {
    const body = JSON.parse(messageBody) as SQSSignedMessageBody<T>;
    if (!body.signedMessage) {
      return { valid: false, error: 'Missing signedMessage in body' };
    }
    return signer.verify(body.signedMessage);
  } catch (error) {
    return {
      valid: false,
      error: `Parse error: ${error instanceof Error ? error.message : 'Unknown'}`,
    };
  }
}

// ===========================================
// SNS MESSAGE WRAPPER
// ===========================================

export interface SNSSignedMessageAttributes {
  signature: {
    DataType: 'String';
    StringValue: string;
  };
  messageId: {
    DataType: 'String';
    StringValue: string;
  };
  timestamp: {
    DataType: 'String';
    StringValue: string;
  };
  source: {
    DataType: 'String';
    StringValue: string;
  };
  eventType: {
    DataType: 'String';
    StringValue: string;
  };
  schemaVersion: {
    DataType: 'String';
    StringValue: string;
  };
  nonce: {
    DataType: 'String';
    StringValue: string;
  };
}

/**
 * Create signed SNS message with message attributes
 */
export function createSignedSNSMessage<T>(
  signer: MessageSigner,
  payload: T,
  eventType: string,
  schemaVersion = '1.0'
): { message: string; attributes: SNSSignedMessageAttributes } {
  const signedMessage = signer.sign(payload, eventType, schemaVersion);

  return {
    message: JSON.stringify(signedMessage.payload),
    attributes: {
      signature: {
        DataType: 'String',
        StringValue: signedMessage.signature,
      },
      messageId: {
        DataType: 'String',
        StringValue: signedMessage.metadata.messageId,
      },
      timestamp: {
        DataType: 'String',
        StringValue: signedMessage.metadata.timestamp,
      },
      source: {
        DataType: 'String',
        StringValue: signedMessage.metadata.source,
      },
      eventType: {
        DataType: 'String',
        StringValue: signedMessage.metadata.eventType,
      },
      schemaVersion: {
        DataType: 'String',
        StringValue: signedMessage.metadata.schemaVersion,
      },
      nonce: {
        DataType: 'String',
        StringValue: signedMessage.metadata.nonce,
      },
    },
  };
}

/**
 * Reconstruct and verify signed SNS message from attributes
 */
export function verifySignedSNSMessage<T>(
  signer: MessageSigner,
  message: string,
  attributes: Record<string, { StringValue?: string }>
): VerificationResult {
  try {
    const payload = JSON.parse(message) as T;

    const metadata: MessageMetadata = {
      messageId: attributes.messageId?.StringValue || '',
      timestamp: attributes.timestamp?.StringValue || '',
      source: attributes.source?.StringValue || '',
      eventType: attributes.eventType?.StringValue || '',
      schemaVersion: attributes.schemaVersion?.StringValue || '1.0',
      nonce: attributes.nonce?.StringValue || '',
    };

    const signature = attributes.signature?.StringValue || '';

    const signedMessage: SignedMessage<T> = {
      payload,
      metadata,
      signature,
    };

    return signer.verify(signedMessage);
  } catch (error) {
    return {
      valid: false,
      error: `Parse error: ${error instanceof Error ? error.message : 'Unknown'}`,
    };
  }
}

// ===========================================
// FACTORY FUNCTION
// ===========================================

let defaultSigner: MessageSigner | null = null;

/**
 * Get or create default message signer
 */
export function getMessageSigner(config?: MessageSigningConfig): MessageSigner {
  if (config) {
    if (defaultSigner) {
      defaultSigner.destroy();
    }
    defaultSigner = new MessageSigner(config);
  }

  if (!defaultSigner) {
    throw new Error('Message signer not initialized. Call with config first.');
  }

  return defaultSigner;
}

/**
 * Initialize message signer from environment
 */
export function initializeMessageSigner(serviceName: string): MessageSigner {
  const secretKey = process.env.MESSAGE_SIGNING_SECRET;

  if (!secretKey) {
    throw new Error('MESSAGE_SIGNING_SECRET environment variable not set');
  }

  return getMessageSigner({
    secretKey,
    serviceName,
    algorithm: 'sha256',
    maxMessageAge: 5 * 60 * 1000, // 5 minutes
  });
}
