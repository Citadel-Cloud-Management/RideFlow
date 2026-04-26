/**
 * Apple Authentication Utilities
 * Handles Apple ID token verification with proper signature validation
 */

import jwt from 'jsonwebtoken';
import { logger } from '../config/logger';
import { AuthenticationError } from '../middleware/errorHandler';

/**
 * Apple's JWKS (JSON Web Key Set) response structure
 */
interface ApplePublicKey {
  kty: string; // Key type (RSA)
  kid: string; // Key ID
  use: string; // Public key use (sig for signature)
  alg: string; // Algorithm (RS256)
  n: string; // RSA modulus
  e: string; // RSA exponent
}

interface AppleJWKS {
  keys: ApplePublicKey[];
}

/**
 * Decoded Apple ID token payload
 */
export interface AppleTokenPayload {
  iss: string; // Issuer (https://appleid.apple.com)
  aud: string; // Audience (your client ID)
  exp: number; // Expiration time
  iat: number; // Issued at time
  sub: string; // Subject (unique user ID)
  email?: string; // User's email
  email_verified?: boolean | string; // Email verification status
  is_private_email?: boolean | string; // Whether email is private relay
  nonce?: string; // Nonce for replay protection
  nonce_supported?: boolean; // Whether nonce is supported
  real_user_status?: number; // 0 = unsupported, 1 = unknown, 2 = likely real
}

/**
 * Cache for Apple's public keys
 */
class ApplePublicKeyCache {
  private keys: ApplePublicKey[] = [];
  private lastFetch: number = 0;
  private readonly TTL = 24 * 60 * 60 * 1000; // 24 hours in milliseconds
  private readonly APPLE_KEYS_URL = 'https://appleid.apple.com/auth/keys';
  private fetchPromise: Promise<ApplePublicKey[]> | null = null;

  /**
   * Get Apple's public keys, fetching or using cache as appropriate
   */
  async getKeys(): Promise<ApplePublicKey[]> {
    const now = Date.now();

    // Return cached keys if still valid
    if (this.keys.length > 0 && now - this.lastFetch < this.TTL) {
      logger.debug('Using cached Apple public keys', {
        keyCount: this.keys.length,
        cacheAge: now - this.lastFetch,
      });
      return this.keys;
    }

    // If a fetch is already in progress, wait for it
    if (this.fetchPromise) {
      logger.debug('Waiting for in-progress Apple keys fetch');
      return this.fetchPromise;
    }

    // Fetch new keys
    this.fetchPromise = this.fetchKeys();

    try {
      const keys = await this.fetchPromise;
      this.keys = keys;
      this.lastFetch = now;
      return keys;
    } finally {
      this.fetchPromise = null;
    }
  }

  /**
   * Fetch Apple's public keys from their JWKS endpoint
   */
  private async fetchKeys(): Promise<ApplePublicKey[]> {
    logger.info('Fetching Apple public keys from JWKS endpoint');

    try {
      const response = await fetch(this.APPLE_KEYS_URL, {
        headers: {
          'Accept': 'application/json',
        },
        signal: AbortSignal.timeout(10000), // 10 second timeout
      });

      if (!response.ok) {
        throw new Error(`Failed to fetch Apple keys: ${response.status} ${response.statusText}`);
      }

      const jwks = await response.json() as AppleJWKS;

      if (!jwks.keys || !Array.isArray(jwks.keys) || jwks.keys.length === 0) {
        throw new Error('Invalid JWKS response from Apple: no keys found');
      }

      logger.info('Successfully fetched Apple public keys', {
        keyCount: jwks.keys.length,
        keyIds: jwks.keys.map(k => k.kid),
      });

      return jwks.keys;
    } catch (error: any) {
      logger.error('Failed to fetch Apple public keys', {
        error: error.message,
        stack: error.stack,
      });

      // If we have cached keys, use them even if expired
      if (this.keys.length > 0) {
        logger.warn('Using expired Apple public keys as fallback', {
          keyCount: this.keys.length,
          cacheAge: Date.now() - this.lastFetch,
        });
        return this.keys;
      }

      throw new Error(`Failed to fetch Apple public keys: ${error.message}`);
    }
  }

  /**
   * Find a specific key by kid (key ID)
   */
  async getKeyByKid(kid: string): Promise<ApplePublicKey | null> {
    const keys = await this.getKeys();
    const key = keys.find(k => k.kid === kid);

    if (!key) {
      logger.warn('Apple public key not found by kid', { kid, availableKids: keys.map(k => k.kid) });
    }

    return key || null;
  }

  /**
   * Force refresh of keys (useful for key rotation)
   */
  async refresh(): Promise<ApplePublicKey[]> {
    logger.info('Force refreshing Apple public keys');
    this.lastFetch = 0; // Invalidate cache
    return this.getKeys();
  }
}

// Singleton instance
const keyCache = new ApplePublicKeyCache();

/**
 * Convert JWK (JSON Web Key) to PEM format for verification
 */
function jwkToPem(jwk: ApplePublicKey): string {
  // The 'n' and 'e' are base64url encoded
  const modulus = Buffer.from(jwk.n, 'base64');
  const exponent = Buffer.from(jwk.e, 'base64');

  // Helper to encode length
  const encodeLengthHex = (n: number): string => {
    if (n <= 127) {
      return ('0' + n.toString(16)).slice(-2);
    }
    const hexLength = n.toString(16);
    const lengthOfLength = 128 + hexLength.length / 2;
    return ('0' + lengthOfLength.toString(16)).slice(-2) + hexLength;
  };

  // Helper to encode integer
  const encodeInteger = (buf: Buffer): string => {
    let hex = buf.toString('hex');
    // Add leading zero if first byte >= 0x80
    if (parseInt(hex.substring(0, 2), 16) >= 0x80) {
      hex = '00' + hex;
    }
    return '02' + encodeLengthHex(hex.length / 2) + hex;
  };

  // Build the sequence
  const modulusHex = encodeInteger(modulus);
  const exponentHex = encodeInteger(exponent);
  const sequenceContent = modulusHex + exponentHex;
  const sequenceLength = encodeLengthHex(sequenceContent.length / 2);
  const sequence = '30' + sequenceLength + sequenceContent;

  // Wrap in BIT STRING
  const bitStringLength = encodeLengthHex(sequence.length / 2 + 1);
  const bitString = '03' + bitStringLength + '00' + sequence;

  // RSA algorithm identifier
  const algorithmIdentifier = '300d06092a864886f70d0101010500'; // RSA OID

  // Subject Public Key Info
  const publicKeyInfo = '30' + encodeLengthHex((algorithmIdentifier.length + bitString.length) / 2) +
                        algorithmIdentifier + bitString;

  // Convert to PEM format
  const base64 = Buffer.from(publicKeyInfo, 'hex').toString('base64');
  const pem = '-----BEGIN PUBLIC KEY-----\n' +
              base64.match(/.{1,64}/g)!.join('\n') +
              '\n-----END PUBLIC KEY-----\n';

  return pem;
}

/**
 * Get Apple's public keys
 * Exposed for testing and manual key management
 */
export async function getApplePublicKeys(): Promise<ApplePublicKey[]> {
  return keyCache.getKeys();
}

/**
 * Refresh Apple's public keys cache
 * Useful when key rotation is detected
 */
export async function refreshApplePublicKeys(): Promise<ApplePublicKey[]> {
  return keyCache.refresh();
}

/**
 * Verify Apple ID token with full signature validation
 *
 * @param idToken - The Apple ID token to verify
 * @param expectedClientId - Your Apple client ID (audience)
 * @param options - Additional verification options
 * @returns Decoded and verified token payload
 * @throws AuthenticationError if verification fails
 */
export async function verifyAppleToken(
  idToken: string,
  expectedClientId: string,
  options: {
    requireEmail?: boolean;
    maxTokenAge?: number; // Maximum token age in seconds
    allowExpiredKeys?: boolean; // Allow using expired cache
  } = {}
): Promise<AppleTokenPayload> {
  const {
    requireEmail = false,
    maxTokenAge = 300, // 5 minutes default
    allowExpiredKeys = true,
  } = options;

  try {
    // Step 1: Decode token header to get kid
    const decoded = jwt.decode(idToken, { complete: true });

    if (!decoded || typeof decoded === 'string') {
      throw new AuthenticationError('Invalid Apple token format: unable to decode');
    }

    const { header, payload } = decoded;

    if (!header.kid) {
      throw new AuthenticationError('Invalid Apple token: missing kid in header');
    }

    if (typeof payload === 'string') {
      throw new AuthenticationError('Invalid Apple token: payload is string');
    }

    // Step 2: Validate basic claims before signature verification (fast fail)
    if (payload.iss !== 'https://appleid.apple.com') {
      throw new AuthenticationError(
        `Invalid Apple token issuer: expected "https://appleid.apple.com", got "${payload.iss}"`
      );
    }

    if (payload.aud !== expectedClientId) {
      throw new AuthenticationError(
        `Invalid Apple token audience: expected "${expectedClientId}", got "${payload.aud}"`
      );
    }

    const now = Math.floor(Date.now() / 1000);

    if (!payload.exp || payload.exp < now) {
      throw new AuthenticationError('Apple token has expired');
    }

    if (payload.iat && (now - payload.iat) > maxTokenAge) {
      throw new AuthenticationError(
        `Apple token is too old: issued ${now - payload.iat}s ago, max age is ${maxTokenAge}s`
      );
    }

    // Step 3: Fetch the public key
    let publicKey: ApplePublicKey | null = null;

    try {
      publicKey = await keyCache.getKeyByKid(header.kid);
    } catch (error: any) {
      logger.error('Error fetching Apple public key', { error: error.message, kid: header.kid });

      if (!allowExpiredKeys) {
        throw new AuthenticationError('Unable to fetch Apple public keys for verification');
      }
      // Continue to try with potentially expired keys
    }

    if (!publicKey) {
      // Key not found - try refreshing in case of key rotation
      logger.warn('Apple public key not found, refreshing keys', { kid: header.kid });

      try {
        await keyCache.refresh();
        publicKey = await keyCache.getKeyByKid(header.kid);
      } catch (error: any) {
        logger.error('Failed to refresh Apple public keys', { error: error.message });
      }

      if (!publicKey) {
        throw new AuthenticationError(
          `Apple public key not found for kid: ${header.kid}. This may indicate key rotation.`
        );
      }
    }

    // Step 4: Convert JWK to PEM format
    const pem = jwkToPem(publicKey);

    // Step 5: Verify the JWT signature
    let verifiedPayload: AppleTokenPayload;

    try {
      verifiedPayload = jwt.verify(idToken, pem, {
        algorithms: ['RS256'],
        issuer: 'https://appleid.apple.com',
        audience: expectedClientId,
      }) as AppleTokenPayload;
    } catch (error: any) {
      if (error.name === 'TokenExpiredError') {
        throw new AuthenticationError('Apple token has expired');
      } else if (error.name === 'JsonWebTokenError') {
        throw new AuthenticationError(`Invalid Apple token signature: ${error.message}`);
      } else {
        throw new AuthenticationError(`Apple token verification failed: ${error.message}`);
      }
    }

    // Step 6: Additional validation
    if (requireEmail && !verifiedPayload.email) {
      throw new AuthenticationError('Apple token does not contain required email');
    }

    if (!verifiedPayload.sub) {
      throw new AuthenticationError('Apple token does not contain subject (user ID)');
    }

    logger.info('Apple token successfully verified', {
      sub: verifiedPayload.sub,
      email: verifiedPayload.email,
      emailVerified: verifiedPayload.email_verified,
      isPrivateEmail: verifiedPayload.is_private_email,
    });

    return verifiedPayload;
  } catch (error: any) {
    if (error instanceof AuthenticationError) {
      throw error;
    }

    logger.error('Unexpected error during Apple token verification', {
      error: error.message,
      stack: error.stack,
    });

    throw new AuthenticationError(`Apple token verification failed: ${error.message}`);
  }
}

/**
 * Normalize email_verified value from Apple token
 * Apple may return this as string "true"/"false" or boolean
 */
export function normalizeEmailVerified(
  emailVerified: boolean | string | undefined
): boolean {
  if (typeof emailVerified === 'boolean') {
    return emailVerified;
  }
  if (typeof emailVerified === 'string') {
    return emailVerified.toLowerCase() === 'true';
  }
  return false;
}

/**
 * Normalize is_private_email value from Apple token
 */
export function normalizeIsPrivateEmail(
  isPrivateEmail: boolean | string | undefined
): boolean {
  if (typeof isPrivateEmail === 'boolean') {
    return isPrivateEmail;
  }
  if (typeof isPrivateEmail === 'string') {
    return isPrivateEmail.toLowerCase() === 'true';
  }
  return false;
}
