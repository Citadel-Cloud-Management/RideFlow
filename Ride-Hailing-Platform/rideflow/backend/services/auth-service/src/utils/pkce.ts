/**
 * PKCE (Proof Key for Code Exchange) Utilities
 * RFC 7636 - OAuth 2.0 Public Clients
 */

import crypto from 'crypto';

/**
 * Generate a cryptographically random code verifier
 * Must be 43-128 characters from [A-Z][a-z][0-9]-._~
 */
export function generateCodeVerifier(): string {
  // Generate 32 random bytes (256 bits)
  const randomBytes = crypto.randomBytes(32);

  // Base64url encode (without padding)
  return base64UrlEncode(randomBytes);
}

/**
 * Generate code challenge from verifier using S256 method
 * challenge = BASE64URL(SHA256(verifier))
 */
export function generateCodeChallenge(verifier: string): string {
  // SHA256 hash the verifier
  const hash = crypto.createHash('sha256').update(verifier).digest();

  // Base64url encode the hash
  return base64UrlEncode(hash);
}

/**
 * Verify that a code verifier matches a code challenge
 * @param verifier - The code verifier from the client
 * @param challenge - The stored code challenge
 * @param method - The challenge method (S256 or plain)
 */
export function verifyCodeChallenge(
  verifier: string,
  challenge: string,
  method: 'S256' | 'plain' = 'S256'
): boolean {
  if (!verifier || !challenge) {
    return false;
  }

  // Validate verifier format (43-128 chars, unreserved characters)
  if (!isValidVerifier(verifier)) {
    return false;
  }

  let computedChallenge: string;

  if (method === 'S256') {
    computedChallenge = generateCodeChallenge(verifier);
  } else if (method === 'plain') {
    // For plain method, challenge equals verifier
    computedChallenge = verifier;
  } else {
    return false;
  }

  // Constant-time comparison to prevent timing attacks
  return crypto.timingSafeEqual(
    Buffer.from(computedChallenge),
    Buffer.from(challenge)
  );
}

/**
 * Validate code verifier format
 * Must be 43-128 characters long and only contain unreserved characters
 */
export function isValidVerifier(verifier: string): boolean {
  if (!verifier || typeof verifier !== 'string') {
    return false;
  }

  // Check length (43-128 characters)
  if (verifier.length < 43 || verifier.length > 128) {
    return false;
  }

  // Check characters (unreserved: [A-Z][a-z][0-9]-._~)
  const unreservedPattern = /^[A-Za-z0-9\-._~]+$/;
  return unreservedPattern.test(verifier);
}

/**
 * Validate code challenge format
 */
export function isValidChallenge(challenge: string): boolean {
  if (!challenge || typeof challenge !== 'string') {
    return false;
  }

  // For S256, should be 43 characters (base64url of 32-byte hash)
  // For plain, same as verifier (43-128 chars)
  if (challenge.length < 43 || challenge.length > 128) {
    return false;
  }

  const unreservedPattern = /^[A-Za-z0-9\-._~]+$/;
  return unreservedPattern.test(challenge);
}

/**
 * Base64url encode (RFC 4648)
 * Standard base64 but with URL-safe characters and no padding
 */
function base64UrlEncode(buffer: Buffer): string {
  return buffer
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

/**
 * Base64url decode
 */
export function base64UrlDecode(str: string): Buffer {
  // Add back padding if needed
  let base64 = str.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4) {
    base64 += '=';
  }
  return Buffer.from(base64, 'base64');
}

/**
 * Generate a complete PKCE pair for testing
 */
export function generatePKCEPair(): {
  verifier: string;
  challenge: string;
  method: 'S256';
} {
  const verifier = generateCodeVerifier();
  const challenge = generateCodeChallenge(verifier);

  return {
    verifier,
    challenge,
    method: 'S256',
  };
}
