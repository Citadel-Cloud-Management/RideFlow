/**
 * PKCE (Proof Key for Code Exchange) Utilities for React Native
 * RFC 7636 - OAuth 2.0 Public Clients
 */

import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

const VERIFIER_KEY = 'oauth_code_verifier';

/**
 * Generate a cryptographically random code verifier
 * Must be 43-128 characters from [A-Z][a-z][0-9]-._~
 */
export async function generateCodeVerifier(): Promise<string> {
  // Generate 32 random bytes (256 bits)
  const randomBytes = await Crypto.getRandomBytesAsync(32);

  // Base64url encode (without padding)
  return base64UrlEncode(randomBytes);
}

/**
 * Generate code challenge from verifier using S256 method
 * challenge = BASE64URL(SHA256(verifier))
 */
export async function generateCodeChallenge(verifier: string): Promise<string> {
  // SHA256 hash the verifier
  const hash = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    verifier,
    { encoding: Crypto.CryptoEncoding.BASE64 }
  );

  // Convert to base64url format (remove padding and replace chars)
  return hash
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

/**
 * Generate a complete PKCE pair
 */
export async function generatePKCEPair(): Promise<{
  verifier: string;
  challenge: string;
  method: 'S256';
}> {
  const verifier = await generateCodeVerifier();
  const challenge = await generateCodeChallenge(verifier);

  return {
    verifier,
    challenge,
    method: 'S256',
  };
}

/**
 * Store code verifier securely in device keychain/keystore
 */
export async function storeCodeVerifier(verifier: string): Promise<void> {
  try {
    await SecureStore.setItemAsync(VERIFIER_KEY, verifier);
  } catch (error) {
    console.error('Failed to store code verifier:', error);
    throw new Error('Failed to securely store code verifier');
  }
}

/**
 * Retrieve stored code verifier
 */
export async function getCodeVerifier(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(VERIFIER_KEY);
  } catch (error) {
    console.error('Failed to retrieve code verifier:', error);
    return null;
  }
}

/**
 * Remove stored code verifier
 */
export async function removeCodeVerifier(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(VERIFIER_KEY);
  } catch (error) {
    console.error('Failed to remove code verifier:', error);
  }
}

/**
 * Base64url encode for React Native
 * Standard base64 but with URL-safe characters and no padding
 */
function base64UrlEncode(bytes: Uint8Array): string {
  // Convert bytes to base64
  const base64 = btoa(String.fromCharCode(...bytes));

  // Make it URL-safe
  return base64
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

/**
 * Helper for browsers that don't have btoa (polyfill)
 */
function btoa(str: string): string {
  if (typeof global.btoa !== 'undefined') {
    return global.btoa(str);
  }

  // Fallback implementation
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let result = '';
  let i = 0;

  while (i < str.length) {
    const a = str.charCodeAt(i++);
    const b = i < str.length ? str.charCodeAt(i++) : 0;
    const c = i < str.length ? str.charCodeAt(i++) : 0;

    const bitmap = (a << 16) | (b << 8) | c;

    result += chars[(bitmap >> 18) & 63];
    result += chars[(bitmap >> 12) & 63];
    result += i > str.length + 1 ? '=' : chars[(bitmap >> 6) & 63];
    result += i > str.length ? '=' : chars[bitmap & 63];
  }

  return result;
}

/**
 * Complete OAuth PKCE flow helper
 * 1. Generate and store verifier
 * 2. Return challenge for authorization request
 */
export async function initiatePKCEFlow(): Promise<{
  verifier: string;
  challenge: string;
  method: 'S256';
}> {
  const pkce = await generatePKCEPair();
  await storeCodeVerifier(pkce.verifier);
  return pkce;
}

/**
 * Complete OAuth PKCE flow helper
 * 1. Retrieve stored verifier
 * 2. Clean up after use
 */
export async function completePKCEFlow(): Promise<string | null> {
  const verifier = await getCodeVerifier();
  if (verifier) {
    await removeCodeVerifier();
  }
  return verifier;
}
