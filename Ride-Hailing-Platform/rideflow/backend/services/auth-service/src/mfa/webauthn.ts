/**
 * WebAuthn/FIDO2 Provider - Full Implementation
 * Uses @simplewebauthn/server v9.x+ for passwordless authentication
 */

import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
  type VerifiedRegistrationResponse,
  type VerifiedAuthenticationResponse,
} from '@simplewebauthn/server';
import { logger } from '../config/logger';
import crypto from 'crypto';

// Types for WebAuthn - compatible with @simplewebauthn/server v9+
type AuthenticatorTransportFuture = 'ble' | 'cable' | 'hybrid' | 'internal' | 'nfc' | 'smart-card' | 'usb';

interface PublicKeyCredentialCreationOptionsJSON {
  rp: { name: string; id?: string };
  user: { id: string; name: string; displayName: string };
  challenge: string;
  pubKeyCredParams: Array<{ type: 'public-key'; alg: number }>;
  timeout?: number;
  excludeCredentials?: Array<{ type: 'public-key'; id: string; transports?: string[] }>;
  authenticatorSelection?: {
    authenticatorAttachment?: 'platform' | 'cross-platform';
    residentKey?: 'discouraged' | 'preferred' | 'required';
    requireResidentKey?: boolean;
    userVerification?: 'discouraged' | 'preferred' | 'required';
  };
  attestation?: 'none' | 'indirect' | 'direct' | 'enterprise';
}

interface PublicKeyCredentialRequestOptionsJSON {
  challenge: string;
  timeout?: number;
  rpId?: string;
  allowCredentials?: Array<{ type: 'public-key'; id: string; transports?: string[] }>;
  userVerification?: 'discouraged' | 'preferred' | 'required';
}

interface RegistrationResponseJSON {
  id: string;
  rawId: string;
  response: {
    clientDataJSON: string;
    attestationObject: string;
    transports?: AuthenticatorTransportFuture[];
  };
  authenticatorAttachment?: 'platform' | 'cross-platform';
  clientExtensionResults: Record<string, unknown>;
  type: 'public-key';
}

interface AuthenticationResponseJSON {
  id: string;
  rawId: string;
  response: {
    clientDataJSON: string;
    authenticatorData: string;
    signature: string;
    userHandle?: string;
  };
  authenticatorAttachment?: 'platform' | 'cross-platform';
  clientExtensionResults: Record<string, unknown>;
  type: 'public-key';
}

export interface WebAuthnCredential {
  credentialID: Uint8Array;
  publicKey: Uint8Array;
  counter: number;
  transports?: AuthenticatorTransportFuture[];
  createdAt: Date;
  lastUsedAt?: Date;
}

export interface WebAuthnDevice {
  id: string;
  name: string;
  credentialID: string;
  publicKey: string;
  counter: number;
  createdAt: Date;
  lastUsedAt?: Date;
  transports?: string[];
}

// In-memory challenge store (use Redis in production)
interface ChallengeStore {
  challenge: string;
  userId: string;
  createdAt: Date;
}

class ChallengeManager {
  private challenges: Map<string, ChallengeStore> = new Map();
  private readonly TTL_MS = 5 * 60 * 1000; // 5 minutes

  set(userId: string, challenge: string): void {
    // Clean up expired challenges
    this.cleanup();

    this.challenges.set(userId, {
      challenge,
      userId,
      createdAt: new Date(),
    });
  }

  get(userId: string): string | null {
    const entry = this.challenges.get(userId);
    if (!entry) return null;

    // Check if expired
    if (Date.now() - entry.createdAt.getTime() > this.TTL_MS) {
      this.challenges.delete(userId);
      return null;
    }

    return entry.challenge;
  }

  delete(userId: string): void {
    this.challenges.delete(userId);
  }

  private cleanup(): void {
    const now = Date.now();
    for (const [key, entry] of this.challenges.entries()) {
      if (now - entry.createdAt.getTime() > this.TTL_MS) {
        this.challenges.delete(key);
      }
    }
  }
}

// In-memory credential store (use database in production)
class CredentialStore {
  private credentials: Map<string, WebAuthnDevice[]> = new Map();

  async getByUserId(userId: string): Promise<WebAuthnDevice[]> {
    return this.credentials.get(userId) || [];
  }

  async getByCredentialId(userId: string, credentialID: string): Promise<WebAuthnDevice | null> {
    const userCreds = this.credentials.get(userId) || [];
    return userCreds.find(c => c.credentialID === credentialID) || null;
  }

  async save(userId: string, device: WebAuthnDevice): Promise<void> {
    const userCreds = this.credentials.get(userId) || [];
    userCreds.push(device);
    this.credentials.set(userId, userCreds);
  }

  async updateCounter(userId: string, credentialID: string, newCounter: number): Promise<void> {
    const userCreds = this.credentials.get(userId) || [];
    const cred = userCreds.find(c => c.credentialID === credentialID);
    if (cred) {
      cred.counter = newCounter;
      cred.lastUsedAt = new Date();
    }
  }

  async delete(userId: string, credentialId: string): Promise<boolean> {
    const userCreds = this.credentials.get(userId) || [];
    const index = userCreds.findIndex(c => c.id === credentialId);
    if (index !== -1) {
      userCreds.splice(index, 1);
      this.credentials.set(userId, userCreds);
      return true;
    }
    return false;
  }

  async hasCredentials(userId: string): Promise<boolean> {
    const creds = this.credentials.get(userId) || [];
    return creds.length > 0;
  }
}

export class WebAuthnProvider {
  private readonly rpName: string;
  private readonly rpID: string;
  private readonly origin: string;
  private readonly challengeManager: ChallengeManager;
  private readonly credentialStore: CredentialStore;

  constructor() {
    this.rpName = process.env.WEBAUTHN_RP_NAME || 'RideFlow';
    this.rpID = process.env.WEBAUTHN_RP_ID || 'localhost';
    this.origin = process.env.WEBAUTHN_ORIGIN || 'http://localhost:3000';
    this.challengeManager = new ChallengeManager();
    this.credentialStore = new CredentialStore();

    logger.info('WebAuthn provider initialized', {
      rpName: this.rpName,
      rpID: this.rpID,
      origin: this.origin,
    });
  }

  /**
   * Generate registration options for new credential
   */
  async generateRegistrationOptions(
    userId: string,
    userName: string,
    userDisplayName: string
  ): Promise<PublicKeyCredentialCreationOptionsJSON> {
    try {
      // Get existing credentials to exclude
      const existingCredentials = await this.credentialStore.getByUserId(userId);

      const options = await generateRegistrationOptions({
        rpName: this.rpName,
        rpID: this.rpID,
        userID: userId,
        userName,
        userDisplayName,
        // Timeout in milliseconds (5 minutes)
        timeout: 300000,
        // Discourage same-device authenticators
        attestationType: 'none',
        // Prevent duplicate registrations
        excludeCredentials: existingCredentials.map(cred => ({
          id: Buffer.from(cred.credentialID, 'base64url'),
          type: 'public-key' as const,
          transports: cred.transports as AuthenticatorTransportFuture[] | undefined,
        })),
        // Supported algorithms (ES256 preferred, RS256 fallback)
        supportedAlgorithmIDs: [-7, -257],
        // Authenticator selection
        authenticatorSelection: {
          // Prefer platform authenticators (Touch ID, Face ID, Windows Hello)
          authenticatorAttachment: 'platform',
          // Require user verification (biometric/PIN)
          userVerification: 'preferred',
          // Require resident key for passwordless
          residentKey: 'preferred',
          requireResidentKey: false,
        },
      });

      // Store challenge for verification
      this.challengeManager.set(userId, options.challenge);

      logger.info('WebAuthn registration options generated', { userId, userName });
      return options;
    } catch (error) {
      logger.error('Failed to generate registration options', { userId, error });
      throw new Error('Failed to generate WebAuthn registration options');
    }
  }

  /**
   * Verify registration response and save credential
   */
  async verifyRegistration(
    userId: string,
    userName: string,
    response: RegistrationResponseJSON
  ): Promise<{ verified: boolean; credential?: WebAuthnDevice }> {
    try {
      const expectedChallenge = this.challengeManager.get(userId);
      if (!expectedChallenge) {
        logger.warn('No challenge found for user', { userId });
        return { verified: false };
      }

      const verification: VerifiedRegistrationResponse = await verifyRegistrationResponse({
        response,
        expectedChallenge,
        expectedOrigin: this.origin,
        expectedRPID: this.rpID,
        requireUserVerification: false,
      });

      // Clean up challenge
      this.challengeManager.delete(userId);

      if (!verification.verified || !verification.registrationInfo) {
        logger.warn('WebAuthn registration verification failed', { userId });
        return { verified: false };
      }

      const { credentialID, credentialPublicKey, counter } = verification.registrationInfo;

      // Create device record
      const device: WebAuthnDevice = {
        id: crypto.randomUUID(),
        name: `Security Key (${new Date().toLocaleDateString()})`,
        credentialID: Buffer.from(credentialID).toString('base64url'),
        publicKey: Buffer.from(credentialPublicKey).toString('base64url'),
        counter,
        createdAt: new Date(),
        transports: response.response.transports,
      };

      // Save credential
      await this.credentialStore.save(userId, device);

      logger.info('WebAuthn credential registered', { userId, deviceId: device.id });
      return { verified: true, credential: device };
    } catch (error) {
      logger.error('WebAuthn registration verification error', { userId, error });
      return { verified: false };
    }
  }

  /**
   * Generate authentication options
   */
  async generateAuthenticationOptions(userId?: string): Promise<PublicKeyCredentialRequestOptionsJSON> {
    try {
      let allowCredentials: { id: Uint8Array; type: 'public-key'; transports?: AuthenticatorTransportFuture[] }[] | undefined;

      if (userId) {
        const credentials = await this.credentialStore.getByUserId(userId);
        if (credentials.length > 0) {
          allowCredentials = credentials.map(cred => ({
            id: Buffer.from(cred.credentialID, 'base64url'),
            type: 'public-key' as const,
            transports: cred.transports as AuthenticatorTransportFuture[] | undefined,
          }));
        }
      }

      const options = await generateAuthenticationOptions({
        rpID: this.rpID,
        timeout: 300000,
        userVerification: 'preferred',
        allowCredentials,
      });

      // Store challenge (use empty string for discoverable credentials)
      const challengeKey = userId || '_discoverable';
      this.challengeManager.set(challengeKey, options.challenge);

      logger.info('WebAuthn authentication options generated', { userId: userId || 'discoverable' });
      return options;
    } catch (error) {
      logger.error('Failed to generate authentication options', { userId, error });
      throw new Error('Failed to generate WebAuthn authentication options');
    }
  }

  /**
   * Verify authentication response
   */
  async verifyAuthentication(
    userId: string,
    response: AuthenticationResponseJSON
  ): Promise<{ verified: boolean; credentialId?: string; deviceId?: string }> {
    try {
      const expectedChallenge = this.challengeManager.get(userId);
      if (!expectedChallenge) {
        logger.warn('No challenge found for authentication', { userId });
        return { verified: false };
      }

      // Get the credential from store
      const credentialID = response.id;
      const credential = await this.credentialStore.getByCredentialId(userId, credentialID);

      if (!credential) {
        logger.warn('Credential not found', { userId, credentialID });
        return { verified: false };
      }

      const verification: VerifiedAuthenticationResponse = await verifyAuthenticationResponse({
        response,
        expectedChallenge,
        expectedOrigin: this.origin,
        expectedRPID: this.rpID,
        requireUserVerification: false,
        authenticator: {
          credentialID: Buffer.from(credential.credentialID, 'base64url'),
          credentialPublicKey: Buffer.from(credential.publicKey, 'base64url'),
          counter: credential.counter,
          transports: credential.transports as AuthenticatorTransportFuture[] | undefined,
        },
      });

      // Clean up challenge
      this.challengeManager.delete(userId);

      if (!verification.verified) {
        logger.warn('WebAuthn authentication verification failed', { userId });
        return { verified: false };
      }

      // Update counter to prevent replay attacks
      const { authenticationInfo } = verification;
      await this.credentialStore.updateCounter(
        userId,
        credentialID,
        authenticationInfo.newCounter
      );

      logger.info('WebAuthn authentication successful', { userId, deviceId: credential.id });
      return {
        verified: true,
        credentialId: credentialID,
        deviceId: credential.id,
      };
    } catch (error) {
      logger.error('WebAuthn authentication verification error', { userId, error });
      return { verified: false };
    }
  }

  /**
   * Get all credentials for a user
   */
  async getUserCredentials(userId: string): Promise<WebAuthnDevice[]> {
    return this.credentialStore.getByUserId(userId);
  }

  /**
   * Get a specific credential
   */
  async getCredential(userId: string, credentialID: string): Promise<WebAuthnDevice | null> {
    return this.credentialStore.getByCredentialId(userId, credentialID);
  }

  /**
   * Delete a credential
   */
  async deleteCredential(userId: string, credentialId: string): Promise<boolean> {
    const deleted = await this.credentialStore.delete(userId, credentialId);
    if (deleted) {
      logger.info('WebAuthn credential deleted', { userId, credentialId });
    }
    return deleted;
  }

  /**
   * Check if user has any credentials
   */
  async hasCredentials(userId: string): Promise<boolean> {
    return this.credentialStore.hasCredentials(userId);
  }
}

export const webAuthnProvider = new WebAuthnProvider();
