/**
 * Authentication Service for Mobile App
 * Handles OAuth with PKCE support
 */

import { api } from './api';
import * as Google from 'expo-auth-session/providers/google';
import * as Apple from 'expo-auth-session/providers/apple';
import * as Facebook from 'expo-auth-session/providers/facebook';
import { initiatePKCEFlow, completePKCEFlow } from '../utils/pkce';
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface OAuthConfig {
  googleClientId?: string;
  appleClientId?: string;
  facebookAppId?: string;
}

export interface OAuthResult {
  user: any;
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  isNewUser: boolean;
}

/**
 * Initialize OAuth configuration
 */
let oauthConfig: OAuthConfig = {};

export function setOAuthConfig(config: OAuthConfig) {
  oauthConfig = config;
}

/**
 * OAuth with Google using PKCE
 */
export async function loginWithGoogle(): Promise<OAuthResult> {
  try {
    // Generate PKCE pair and store verifier
    const pkce = await initiatePKCEFlow();

    // Configure Google OAuth
    const [request, response, promptAsync] = Google.useAuthRequest({
      clientId: oauthConfig.googleClientId,
      scopes: ['profile', 'email'],
      redirectUri: 'com.rideflow.app:/oauth2redirect',
    });

    // Prompt user for authentication
    const result = await promptAsync();

    if (result.type !== 'success') {
      throw new Error('Google authentication cancelled or failed');
    }

    const { id_token } = result.params;

    // Get device ID
    const deviceId = await AsyncStorage.getItem('deviceId') ||
      `device_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    await AsyncStorage.setItem('deviceId', deviceId);

    // Step 1: Get authorization code with PKCE challenge
    const authResponse = await api.post('/auth/oauth/google/authorize', {
      token: id_token,
      code_challenge: pkce.challenge,
      code_challenge_method: pkce.method,
    }, {
      headers: { 'x-device-id': deviceId }
    });

    const { code, isNewUser } = authResponse.data.data;

    // Step 2: Exchange code for tokens with verifier
    const verifier = await completePKCEFlow();

    if (!verifier) {
      throw new Error('Code verifier not found');
    }

    const tokenResponse = await api.post('/auth/oauth/token', {
      code,
      code_verifier: verifier,
    }, {
      headers: { 'x-device-id': deviceId }
    });

    return {
      ...tokenResponse.data.data,
      isNewUser,
    };
  } catch (error: any) {
    console.error('Google OAuth error:', error);
    throw new Error(error.response?.data?.error?.message || 'Google authentication failed');
  }
}

/**
 * OAuth with Apple using PKCE
 */
export async function loginWithApple(): Promise<OAuthResult> {
  try {
    // Generate PKCE pair and store verifier
    const pkce = await initiatePKCEFlow();

    // Configure Apple OAuth
    const [request, response, promptAsync] = Apple.useAuthRequest({
      clientId: oauthConfig.appleClientId || 'com.rideflow.app',
      scopes: ['email', 'name'],
      redirectUri: 'com.rideflow.app:/oauth2redirect',
    });

    // Prompt user for authentication
    const result = await promptAsync();

    if (result.type !== 'success') {
      throw new Error('Apple authentication cancelled or failed');
    }

    const { id_token } = result.params;

    // Get device ID
    const deviceId = await AsyncStorage.getItem('deviceId') ||
      `device_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    await AsyncStorage.setItem('deviceId', deviceId);

    // Step 1: Get authorization code with PKCE challenge
    const authResponse = await api.post('/auth/oauth/apple/authorize', {
      token: id_token,
      code_challenge: pkce.challenge,
      code_challenge_method: pkce.method,
    }, {
      headers: { 'x-device-id': deviceId }
    });

    const { code, isNewUser } = authResponse.data.data;

    // Step 2: Exchange code for tokens with verifier
    const verifier = await completePKCEFlow();

    if (!verifier) {
      throw new Error('Code verifier not found');
    }

    const tokenResponse = await api.post('/auth/oauth/token', {
      code,
      code_verifier: verifier,
    }, {
      headers: { 'x-device-id': deviceId }
    });

    return {
      ...tokenResponse.data.data,
      isNewUser,
    };
  } catch (error: any) {
    console.error('Apple OAuth error:', error);
    throw new Error(error.response?.data?.error?.message || 'Apple authentication failed');
  }
}

/**
 * OAuth with Facebook using PKCE
 */
export async function loginWithFacebook(): Promise<OAuthResult> {
  try {
    // Generate PKCE pair and store verifier
    const pkce = await initiatePKCEFlow();

    // Configure Facebook OAuth
    const [request, response, promptAsync] = Facebook.useAuthRequest({
      clientId: oauthConfig.facebookAppId,
      scopes: ['public_profile', 'email'],
      redirectUri: 'com.rideflow.app:/oauth2redirect',
    });

    // Prompt user for authentication
    const result = await promptAsync();

    if (result.type !== 'success') {
      throw new Error('Facebook authentication cancelled or failed');
    }

    const { access_token } = result.params;

    // Get device ID
    const deviceId = await AsyncStorage.getItem('deviceId') ||
      `device_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    await AsyncStorage.setItem('deviceId', deviceId);

    // Step 1: Get authorization code with PKCE challenge
    const authResponse = await api.post('/auth/oauth/facebook/authorize', {
      token: access_token,
      code_challenge: pkce.challenge,
      code_challenge_method: pkce.method,
    }, {
      headers: { 'x-device-id': deviceId }
    });

    const { code, isNewUser } = authResponse.data.data;

    // Step 2: Exchange code for tokens with verifier
    const verifier = await completePKCEFlow();

    if (!verifier) {
      throw new Error('Code verifier not found');
    }

    const tokenResponse = await api.post('/auth/oauth/token', {
      code,
      code_verifier: verifier,
    }, {
      headers: { 'x-device-id': deviceId }
    });

    return {
      ...tokenResponse.data.data,
      isNewUser,
    };
  } catch (error: any) {
    console.error('Facebook OAuth error:', error);
    throw new Error(error.response?.data?.error?.message || 'Facebook authentication failed');
  }
}

/**
 * Generic OAuth login handler
 */
export async function loginWithOAuth(provider: 'google' | 'apple' | 'facebook'): Promise<OAuthResult> {
  switch (provider) {
    case 'google':
      return loginWithGoogle();
    case 'apple':
      return loginWithApple();
    case 'facebook':
      return loginWithFacebook();
    default:
      throw new Error(`Unsupported OAuth provider: ${provider}`);
  }
}
