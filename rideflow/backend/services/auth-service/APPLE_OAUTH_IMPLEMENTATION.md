# Apple OAuth Signature Verification Implementation

## Overview
This document describes the complete Apple OAuth signature verification implementation that was added to the auth service.

## Changes Made

### 1. Created Apple Authentication Utility (`src/utils/appleAuth.ts`)

A comprehensive utility module for handling Apple ID token verification with proper JWT signature validation.

#### Key Features:
- **Public Key Caching**: Fetches and caches Apple's public keys from `https://appleid.apple.com/auth/keys` with a 24-hour TTL
- **Automatic Key Rotation**: Handles Apple's key rotation by refreshing keys when a key ID is not found
- **JWT Signature Verification**: Converts JWK (JSON Web Key) to PEM format and verifies JWT signatures using RS256
- **Comprehensive Validation**: Validates issuer (iss), audience (aud), expiration (exp), and issued-at (iat) claims
- **Error Handling**: Gracefully handles network errors, expired tokens, invalid signatures, and missing keys
- **Fallback Support**: Uses expired cached keys as fallback if key fetching fails

#### Main Functions:

**`verifyAppleToken(idToken, expectedClientId, options)`**
- Performs complete Apple ID token verification with signature validation
- Options:
  - `requireEmail`: Whether to require email in token (default: false)
  - `maxTokenAge`: Maximum token age in seconds (default: 300)
  - `allowExpiredKeys`: Allow using expired cache as fallback (default: true)

**`getApplePublicKeys()`**
- Fetches and caches Apple's public keys
- Returns array of public keys from Apple's JWKS endpoint

**`refreshApplePublicKeys()`**
- Forces a refresh of the public keys cache
- Useful when key rotation is detected

**`normalizeEmailVerified(emailVerified)`**
- Normalizes the email_verified claim which can be boolean or string

**`normalizeIsPrivateEmail(isPrivateEmail)`**
- Normalizes the is_private_email claim which can be boolean or string

#### Technical Details:

**JWK to PEM Conversion**
- Converts Apple's JWK format to PEM format for JWT verification
- Handles RSA public key encoding (modulus and exponent)
- Properly encodes ASN.1 DER format

**Caching Strategy**
- 24-hour TTL for public keys
- Thread-safe fetching (prevents multiple simultaneous fetches)
- Automatic refresh on key not found errors
- Fallback to expired keys if network fails

**Error Handling**
- `AuthenticationError`: For invalid tokens, expired tokens, wrong audience, etc.
- Network errors: Gracefully handled with fallback to cached keys
- Missing keys: Triggers automatic refresh and retry

### 2. Updated OAuth Service (`src/services/oauthService.ts`)

#### Changes:
1. **Added Imports**:
   ```typescript
   import {
     verifyAppleToken as verifyAppleIdToken,
     normalizeEmailVerified,
     normalizeIsPrivateEmail,
   } from '../utils/appleAuth';
   ```

2. **Updated `verifyAppleToken` Method**:
   - Replaced incomplete token verification with complete signature verification
   - Now calls `verifyAppleIdToken()` from the utility module
   - Properly validates all token claims
   - Logs additional Apple-specific information (isPrivateEmail, realUserStatus)

#### Before (Incomplete):
```typescript
// Note: In production, you should verify the token signature using Apple's public keys
// Apple rotates their public keys, so you need to fetch them from:
// https://appleid.apple.com/auth/keys
```

#### After (Complete):
```typescript
// Verify the Apple ID token with complete signature validation
const payload = await verifyAppleIdToken(idToken, config.oauth.apple.clientId, {
  requireEmail: false, // Apple may not always provide email
  maxTokenAge: 300, // 5 minutes
  allowExpiredKeys: true, // Allow using cached keys if fetch fails
});
```

## Security Improvements

1. **Signature Verification**: Now properly verifies JWT signatures using Apple's public keys
2. **Key Rotation Support**: Automatically handles Apple's key rotation
3. **Comprehensive Validation**: Validates issuer, audience, expiration, and issued-at claims
4. **Replay Protection**: Validates token age to prevent replay attacks
5. **Error Handling**: Proper error handling for all failure scenarios

## Usage

The OAuth service can now be used securely for Apple Sign-In:

```typescript
import { oauthService } from './services/oauthService';

// Verify Apple ID token
const result = await oauthService.verifyAppleToken(appleIdToken, deviceId);

// Result contains:
// - user: User object
// - tokens: Access and refresh tokens
// - isNewUser: Whether this is a new user registration
```

## Configuration

Required environment variables:
- `APPLE_CLIENT_ID`: Your Apple client ID (audience)

Optional configuration:
- Key cache TTL: 24 hours (hardcoded in `appleAuth.ts`)
- Token max age: 5 minutes (configurable in verification call)

## Error Messages

The implementation provides clear error messages for debugging:

### Invalid Token Errors:
- "Invalid Apple token format: unable to decode"
- "Invalid Apple token: missing kid in header"
- "Invalid Apple token issuer: expected \"https://appleid.apple.com\", got \"...\""
- "Invalid Apple token audience: expected \"...\", got \"...\""

### Expiration Errors:
- "Apple token has expired"
- "Apple token is too old: issued Xs ago, max age is Ys"

### Signature Errors:
- "Invalid Apple token signature: ..."
- "Apple public key not found for kid: ..."

### Network Errors:
- "Failed to fetch Apple keys: ..."
- "Unable to fetch Apple public keys for verification"

## Logging

The implementation logs important events:

- Public key fetching and caching
- Token verification success/failure
- Key rotation detection
- Network errors with fallback usage

## Testing

To test the implementation:

1. **Unit Tests**: Test individual functions in `appleAuth.ts`
   - Mock Apple's JWKS endpoint
   - Test key caching behavior
   - Test signature verification
   - Test error handling

2. **Integration Tests**: Test the OAuth service
   - Use real Apple ID tokens from Apple's sandbox
   - Test with expired tokens
   - Test with invalid signatures
   - Test key rotation scenarios

## Future Enhancements

Potential improvements:
1. **Configurable TTL**: Make key cache TTL configurable via environment variable
2. **Metrics**: Add metrics for key fetches, cache hits, and verification failures
3. **Rate Limiting**: Add rate limiting for key fetches to prevent abuse
4. **Nonce Verification**: Add support for nonce verification for enhanced security

## References

- [Apple Sign In Documentation](https://developer.apple.com/documentation/sign_in_with_apple)
- [Apple JWKS Endpoint](https://appleid.apple.com/auth/keys)
- [JWT RFC 7519](https://tools.ietf.org/html/rfc7519)
- [JWK RFC 7517](https://tools.ietf.org/html/rfc7517)
