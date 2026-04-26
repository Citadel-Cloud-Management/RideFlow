/**
 * RideFlow Secret Rotation Client
 *
 * AWS Secrets Manager client with automatic rotation support.
 * Implements caching with TTL and handles graceful secret rotation.
 *
 * Features:
 * - Automatic secret refresh on rotation
 * - In-memory caching with configurable TTL
 * - Support for both current and previous secret versions (graceful rotation)
 * - Event emitter for rotation notifications
 * - Retry logic with exponential backoff
 *
 * Addresses: CRITICAL Finding DATA-002
 */

import {
  SecretsManagerClient,
  GetSecretValueCommand,
  DescribeSecretCommand,
  GetSecretValueCommandOutput,
} from '@aws-sdk/client-secrets-manager';
import { EventEmitter } from 'events';

// Types
export interface SecretCache {
  value: Record<string, unknown>;
  versionId: string;
  cachedAt: number;
  expiresAt: number;
  previousValue?: Record<string, unknown>;
}

export interface SecretRotationConfig {
  /** AWS region for Secrets Manager */
  region?: string;
  /** Cache TTL in milliseconds (default: 5 minutes) */
  cacheTtlMs?: number;
  /** Maximum retry attempts for failed operations */
  maxRetries?: number;
  /** Base delay for exponential backoff in ms */
  retryBaseDelayMs?: number;
  /** Whether to enable automatic background refresh */
  enableBackgroundRefresh?: boolean;
  /** Interval for background refresh checks in ms (default: 1 minute) */
  backgroundRefreshIntervalMs?: number;
}

export interface RotatedSecret<T = Record<string, unknown>> {
  current: T;
  previous?: T;
  versionId: string;
  rotatedAt?: string;
}

// Events
export type SecretRotationEvents = {
  secretRotated: [secretName: string, newVersionId: string];
  secretRefreshed: [secretName: string];
  secretError: [secretName: string, error: Error];
  cacheCleared: [secretName?: string];
};

const DEFAULT_CONFIG: Required<SecretRotationConfig> = {
  region: process.env.AWS_REGION || 'us-east-1',
  cacheTtlMs: 5 * 60 * 1000, // 5 minutes
  maxRetries: 3,
  retryBaseDelayMs: 1000,
  enableBackgroundRefresh: true,
  backgroundRefreshIntervalMs: 60 * 1000, // 1 minute
};

/**
 * Secret Rotation Client for AWS Secrets Manager
 *
 * Provides automatic handling of secret rotation with caching
 * and graceful transition between secret versions.
 */
export class SecretRotationClient extends EventEmitter {
  private client: SecretsManagerClient;
  private cache: Map<string, SecretCache> = new Map();
  private config: Required<SecretRotationConfig>;
  private refreshInterval?: NodeJS.Timeout;
  private secretSubscriptions: Set<string> = new Set();

  constructor(config: SecretRotationConfig = {}) {
    super();
    this.config = { ...DEFAULT_CONFIG, ...config };

    this.client = new SecretsManagerClient({
      region: this.config.region,
      maxAttempts: this.config.maxRetries,
    });

    if (this.config.enableBackgroundRefresh) {
      this.startBackgroundRefresh();
    }
  }

  /**
   * Get a secret value with automatic caching and rotation support.
   *
   * @param secretName - The name or ARN of the secret
   * @param forceRefresh - Force a refresh from Secrets Manager
   * @returns The secret value with current and previous versions
   */
  async getSecret<T = Record<string, unknown>>(
    secretName: string,
    forceRefresh = false
  ): Promise<RotatedSecret<T>> {
    this.secretSubscriptions.add(secretName);

    // Check cache first
    if (!forceRefresh) {
      const cached = this.cache.get(secretName);
      if (cached && Date.now() < cached.expiresAt) {
        return {
          current: cached.value as T,
          previous: cached.previousValue as T | undefined,
          versionId: cached.versionId,
        };
      }
    }

    // Fetch from Secrets Manager
    return this.fetchAndCacheSecret<T>(secretName);
  }

  /**
   * Get a specific key from a secret.
   *
   * @param secretName - The name or ARN of the secret
   * @param key - The key to retrieve from the secret
   * @param forceRefresh - Force a refresh from Secrets Manager
   * @returns The value for the specified key
   */
  async getSecretKey<T = string>(
    secretName: string,
    key: string,
    forceRefresh = false
  ): Promise<T> {
    const secret = await this.getSecret(secretName, forceRefresh);
    const value = secret.current[key];

    if (value === undefined) {
      throw new Error(`Key "${key}" not found in secret "${secretName}"`);
    }

    return value as T;
  }

  /**
   * Validate a credential against both current and previous versions.
   * Useful for graceful rotation where old credentials should still work.
   *
   * @param secretName - The name of the secret
   * @param key - The key to validate
   * @param value - The value to validate
   * @returns True if the value matches current or previous version
   */
  async validateCredential(
    secretName: string,
    key: string,
    value: string
  ): Promise<{ valid: boolean; version: 'current' | 'previous' | null }> {
    const secret = await this.getSecret(secretName);

    // Check current version
    if (secret.current[key] === value) {
      return { valid: true, version: 'current' };
    }

    // Check previous version (for graceful rotation)
    if (secret.previous && secret.previous[key] === value) {
      return { valid: true, version: 'previous' };
    }

    return { valid: false, version: null };
  }

  /**
   * Get multiple secrets at once.
   *
   * @param secretNames - Array of secret names to fetch
   * @returns Map of secret names to their values
   */
  async getSecrets(
    secretNames: string[]
  ): Promise<Map<string, RotatedSecret>> {
    const results = new Map<string, RotatedSecret>();

    await Promise.all(
      secretNames.map(async (name) => {
        try {
          const secret = await this.getSecret(name);
          results.set(name, secret);
        } catch (error) {
          this.emit('secretError', name, error as Error);
        }
      })
    );

    return results;
  }

  /**
   * Force refresh a secret from Secrets Manager.
   *
   * @param secretName - The name of the secret to refresh
   */
  async refreshSecret(secretName: string): Promise<void> {
    await this.fetchAndCacheSecret(secretName);
    this.emit('secretRefreshed', secretName);
  }

  /**
   * Clear the cache for a specific secret or all secrets.
   *
   * @param secretName - Optional secret name to clear (clears all if not provided)
   */
  clearCache(secretName?: string): void {
    if (secretName) {
      this.cache.delete(secretName);
    } else {
      this.cache.clear();
    }
    this.emit('cacheCleared', secretName);
  }

  /**
   * Get cache statistics.
   */
  getCacheStats(): {
    size: number;
    secrets: Array<{
      name: string;
      versionId: string;
      cachedAt: Date;
      expiresAt: Date;
      ttlRemaining: number;
    }>;
  } {
    const stats = {
      size: this.cache.size,
      secrets: [] as Array<{
        name: string;
        versionId: string;
        cachedAt: Date;
        expiresAt: Date;
        ttlRemaining: number;
      }>,
    };

    for (const [name, cache] of this.cache) {
      stats.secrets.push({
        name,
        versionId: cache.versionId,
        cachedAt: new Date(cache.cachedAt),
        expiresAt: new Date(cache.expiresAt),
        ttlRemaining: Math.max(0, cache.expiresAt - Date.now()),
      });
    }

    return stats;
  }

  /**
   * Stop the background refresh and clean up resources.
   */
  destroy(): void {
    if (this.refreshInterval) {
      clearInterval(this.refreshInterval);
      this.refreshInterval = undefined;
    }
    this.cache.clear();
    this.secretSubscriptions.clear();
    this.removeAllListeners();
  }

  /**
   * Fetch a secret from Secrets Manager and cache it.
   */
  private async fetchAndCacheSecret<T = Record<string, unknown>>(
    secretName: string
  ): Promise<RotatedSecret<T>> {
    let response: GetSecretValueCommandOutput;

    try {
      response = await this.retryOperation(() =>
        this.client.send(
          new GetSecretValueCommand({
            SecretId: secretName,
            VersionStage: 'AWSCURRENT',
          })
        )
      );
    } catch (error) {
      this.emit('secretError', secretName, error as Error);
      throw error;
    }

    if (!response.SecretString) {
      throw new Error(`Secret "${secretName}" has no string value`);
    }

    const secretValue = JSON.parse(response.SecretString);
    const versionId = response.VersionId || 'unknown';

    // Check if this is a new version (rotation occurred)
    const existingCache = this.cache.get(secretName);
    if (existingCache && existingCache.versionId !== versionId) {
      this.emit('secretRotated', secretName, versionId);
    }

    // Extract previous values if present (stored by rotation Lambda)
    const previousValue = secretValue._previous || secretValue._previous_keys;

    // Cache the secret
    const now = Date.now();
    this.cache.set(secretName, {
      value: secretValue,
      versionId,
      cachedAt: now,
      expiresAt: now + this.config.cacheTtlMs,
      previousValue,
    });

    return {
      current: secretValue as T,
      previous: previousValue as T | undefined,
      versionId,
      rotatedAt: secretValue._rotated_at,
    };
  }

  /**
   * Start background refresh of subscribed secrets.
   */
  private startBackgroundRefresh(): void {
    this.refreshInterval = setInterval(async () => {
      for (const secretName of this.secretSubscriptions) {
        const cached = this.cache.get(secretName);

        // Refresh if cache is expired or about to expire (within 20% of TTL)
        if (
          !cached ||
          Date.now() > cached.expiresAt - this.config.cacheTtlMs * 0.2
        ) {
          try {
            await this.fetchAndCacheSecret(secretName);
          } catch (error) {
            // Log but don't throw - we'll try again next interval
            console.error(
              `Background refresh failed for secret ${secretName}:`,
              error
            );
          }
        }
      }
    }, this.config.backgroundRefreshIntervalMs);

    // Don't prevent Node from exiting
    this.refreshInterval.unref();
  }

  /**
   * Retry an operation with exponential backoff.
   */
  private async retryOperation<T>(
    operation: () => Promise<T>,
    attempt = 1
  ): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (attempt >= this.config.maxRetries) {
        throw error;
      }

      const delay = this.config.retryBaseDelayMs * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delay));

      return this.retryOperation(operation, attempt + 1);
    }
  }
}

// Singleton instance for shared use
let defaultClient: SecretRotationClient | null = null;

/**
 * Get the default SecretRotationClient instance.
 * Creates a new instance if one doesn't exist.
 */
export function getSecretRotationClient(
  config?: SecretRotationConfig
): SecretRotationClient {
  if (!defaultClient) {
    defaultClient = new SecretRotationClient(config);
  }
  return defaultClient;
}

/**
 * Helper function to get a secret value.
 */
export async function getSecret<T = Record<string, unknown>>(
  secretName: string,
  forceRefresh = false
): Promise<RotatedSecret<T>> {
  return getSecretRotationClient().getSecret<T>(secretName, forceRefresh);
}

/**
 * Helper function to get a specific key from a secret.
 */
export async function getSecretKey<T = string>(
  secretName: string,
  key: string,
  forceRefresh = false
): Promise<T> {
  return getSecretRotationClient().getSecretKey<T>(secretName, key, forceRefresh);
}

/**
 * Helper function to validate a credential against current and previous versions.
 */
export async function validateCredential(
  secretName: string,
  key: string,
  value: string
): Promise<{ valid: boolean; version: 'current' | 'previous' | null }> {
  return getSecretRotationClient().validateCredential(secretName, key, value);
}

export default SecretRotationClient;
