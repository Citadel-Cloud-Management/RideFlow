# Multi-Factor Authentication (MFA) Implementation

## Overview

RideFlow implements a comprehensive Multi-Factor Authentication (MFA) system to provide enhanced security for user accounts. This document covers the complete implementation, including setup, usage, and administration.

## Table of Contents

1. [Supported MFA Methods](#supported-mfa-methods)
2. [Architecture](#architecture)
3. [User Setup Guide](#user-setup-guide)
4. [Recovery Procedures](#recovery-procedures)
5. [Security Best Practices](#security-best-practices)
6. [Admin Controls](#admin-controls)
7. [API Reference](#api-reference)
8. [Database Schema](#database-schema)
9. [Troubleshooting](#troubleshooting)

## Supported MFA Methods

### 1. TOTP (Time-based One-Time Password)
- **Recommended**: Yes
- **Apps**: Google Authenticator, Authy, 1Password, Microsoft Authenticator
- **How it works**: Generates 6-digit codes that refresh every 30 seconds
- **Offline support**: Yes
- **Setup time**: ~2 minutes

### 2. SMS-based OTP
- **Provider**: Twilio
- **How it works**: Sends 6-digit codes via text message
- **Offline support**: No
- **Setup time**: ~1 minute
- **Rate limit**: 3 SMS per 5 minutes per phone number

### 3. Email-based OTP
- **Provider**: SMTP (Nodemailer)
- **How it works**: Sends 6-digit codes via email
- **Offline support**: No
- **Setup time**: ~1 minute
- **Rate limit**: 3 emails per 5 minutes

### 4. WebAuthn/FIDO2
- **Devices**: YubiKey, Google Titan, Windows Hello, TouchID
- **How it works**: Uses hardware security keys or biometrics
- **Offline support**: Yes
- **Setup time**: ~1 minute
- **Most secure**: Yes

### 5. Backup Codes
- **Purpose**: Account recovery
- **Count**: 10 codes per generation
- **Single use**: Yes
- **Regeneration**: Available anytime

## Architecture

### Backend Components

```
backend/services/auth-service/src/mfa/
├── totpProvider.ts       # TOTP generation and validation
├── smsProvider.ts        # SMS OTP via Twilio
├── emailProvider.ts      # Email OTP via SMTP
├── backupCodes.ts        # Backup code management
├── mfaManager.ts         # Central MFA orchestration
└── webauthn.ts           # WebAuthn/FIDO2 support
```

### Frontend Components

```
apps/web-app/src/components/mfa/
├── MFASetup.tsx          # Setup wizard
├── MFAChallenge.tsx      # Login challenge UI
├── MFASettings.tsx       # Settings management
├── BackupCodes.tsx       # Backup codes display
└── index.ts              # Component exports
```

### Database Tables

1. **mfa_settings**: User MFA configuration
2. **mfa_attempts**: Audit log for all MFA attempts
3. **trusted_devices**: Device trust/remember me

## User Setup Guide

### Setting Up TOTP (Recommended)

1. Navigate to **Settings** > **Security** > **Two-Factor Authentication**
2. Click **Enable Two-Factor Authentication**
3. Select **Authenticator App**
4. Scan the QR code with your authenticator app
5. Enter the 6-digit code from your app
6. Save the 10 backup codes in a secure location
7. Click **I've Saved My Backup Codes** to complete setup

### Setting Up SMS

1. Navigate to **Settings** > **Security** > **Two-Factor Authentication**
2. Click **Enable Two-Factor Authentication**
3. Select **SMS**
4. Enter your phone number (international format: +1234567890)
5. Click **Send Verification Code**
6. Enter the 6-digit code received via SMS
7. Save your backup codes

### Setting Up Email

1. Navigate to **Settings** > **Security** > **Two-Factor Authentication**
2. Click **Enable Two-Factor Authentication**
3. Select **Email**
4. Verify your email address is correct
5. Click **Send Verification Code**
6. Check your email and enter the 6-digit code
7. Save your backup codes

### Setting Up WebAuthn (Security Key)

1. Navigate to **Settings** > **Security** > **Two-Factor Authentication**
2. Click **Add Authentication Method**
3. Select **Security Key**
4. Insert your security key when prompted
5. Touch/activate the key
6. Give the key a memorable name (e.g., "YubiKey 5C")
7. Complete setup

## Login Flow with MFA

### Standard Login

1. User enters email and password
2. System creates MFA challenge
3. User receives/generates verification code
4. User enters code
5. System validates and grants access

### Using Backup Codes

1. User enters email and password
2. MFA challenge is presented
3. User clicks "Use backup code instead"
4. User enters one backup code
5. System validates and grants access
6. Used code is marked as consumed

### Trusted Devices

Users can mark devices as trusted to skip MFA for 30 days:

1. After successful MFA verification
2. Check "Trust this device for 30 days"
3. Device receives a secure trust token
4. Future logins from this device skip MFA

## Recovery Procedures

### Lost Primary 2FA Method

1. Use a backup code to log in
2. Go to **Settings** > **Security**
3. Disable the lost method
4. Set up a new MFA method
5. Generate new backup codes

### Lost Backup Codes

If you've lost all backup codes but have access to your primary method:

1. Log in with your primary MFA method
2. Go to **Settings** > **Security** > **Backup Codes**
3. Click **Regenerate Backup Codes**
4. Save the new codes securely

### Complete Lockout

If you've lost access to both your primary method and backup codes:

1. Contact support with proof of identity
2. Provide account details and recent activity
3. Support will verify your identity
4. MFA will be temporarily disabled
5. You'll receive instructions to set up new MFA

## Security Best Practices

### For Users

1. **Use TOTP over SMS/Email**: Authenticator apps are more secure
2. **Save Backup Codes**: Store them in a password manager or secure location
3. **Enable Multiple Methods**: Add a backup method for redundancy
4. **Don't Share Codes**: Never give your 2FA codes to anyone
5. **Review Trusted Devices**: Regularly check and remove old devices
6. **Keep Contact Info Updated**: Ensure email and phone number are current

### For Administrators

1. **Enforce MFA for Admins**: Require all admin accounts to use MFA
2. **Monitor Failed Attempts**: Review `mfa_failed_attempts_summary` view
3. **Audit Regularly**: Check `mfa_attempts` table for suspicious activity
4. **Set Lockout Policies**: Adjust `maxFailedAttempts` in `mfaManager.ts`
5. **Educate Users**: Provide training on MFA best practices
6. **Backup Recovery Procedures**: Have a documented process for lockouts

## Admin Controls

### Viewing User MFA Status

```sql
SELECT
    u.id,
    u.email,
    m.enabled,
    m.primary_method,
    m.methods,
    m.created_at,
    m.updated_at
FROM users u
LEFT JOIN mfa_settings m ON u.id = m.user_id;
```

### Disabling MFA for a User (Emergency)

```sql
-- Disable MFA
UPDATE mfa_settings
SET enabled = false, methods = '[]'::jsonb
WHERE user_id = 'user-uuid-here';

-- Revoke trusted devices
SELECT revoke_user_devices('user-uuid-here', 'Admin intervention');
```

### Viewing Failed Attempts

```sql
-- Recent failed attempts
SELECT * FROM mfa_failed_attempts_summary;

-- Detailed attempt history for a user
SELECT * FROM mfa_attempts
WHERE user_id = 'user-uuid-here'
ORDER BY created_at DESC
LIMIT 50;
```

### Analytics Queries

```sql
-- MFA adoption rate
SELECT
    COUNT(*) FILTER (WHERE enabled = true) as mfa_enabled,
    COUNT(*) FILTER (WHERE enabled = false) as mfa_disabled,
    ROUND(COUNT(*) FILTER (WHERE enabled = true)::numeric / COUNT(*) * 100, 2) as adoption_rate
FROM mfa_settings;

-- Popular MFA methods
SELECT
    jsonb_array_elements_text(methods) as method,
    COUNT(*) as count
FROM mfa_settings
WHERE enabled = true
GROUP BY method
ORDER BY count DESC;

-- Success rate by method
SELECT * FROM mfa_success_by_method
ORDER BY attempt_date DESC
LIMIT 30;
```

## API Reference

### Setup Endpoints

#### POST /api/v1/mfa/setup/totp
Set up TOTP (Authenticator App)

**Request:**
```json
{
  "email": "user@example.com"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "method": "totp",
    "qrCode": "data:image/png;base64,...",
    "secret": "BASE32SECRET",
    "backupCodes": ["XXXX-XXXX", ...],
    "message": "TOTP setup initiated"
  }
}
```

#### POST /api/v1/mfa/setup/sms
Set up SMS-based MFA

**Request:**
```json
{
  "phoneNumber": "+1234567890"
}
```

#### POST /api/v1/mfa/setup/email
Set up Email-based MFA

**Request:**
```json
{
  "email": "user@example.com"
}
```

### Verification Endpoints

#### POST /api/v1/mfa/verify
Verify and enable MFA method

**Request:**
```json
{
  "method": "totp",
  "code": "123456"
}
```

**Response:**
```json
{
  "success": true,
  "message": "MFA enabled successfully",
  "method": "totp"
}
```

### Challenge Endpoints

#### POST /api/v1/mfa/challenge
Create MFA challenge during login

**Request:**
```json
{
  "userId": "user-uuid"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "challengeId": "challenge-id",
    "method": "totp",
    "expiresAt": "2025-12-02T10:05:00Z",
    "message": "MFA challenge sent via totp"
  }
}
```

#### POST /api/v1/mfa/validate
Validate MFA challenge

**Request:**
```json
{
  "challengeId": "challenge-id",
  "code": "123456"
}
```

### Management Endpoints

#### GET /api/v1/mfa/settings
Get user's MFA settings

#### POST /api/v1/mfa/disable
Disable MFA (requires verification)

#### POST /api/v1/mfa/backup-codes
Generate new backup codes

#### POST /api/v1/mfa/trust-device
Mark device as trusted

## Database Schema

### mfa_settings Table

```sql
- id: UUID (Primary Key)
- user_id: UUID (Unique, Foreign Key)
- enabled: BOOLEAN
- primary_method: VARCHAR(50)
- methods: JSONB
- totp_secret: TEXT (encrypted)
- sms_phone_number: VARCHAR(20)
- email_address: VARCHAR(255)
- webauthn_credentials: JSONB
- backup_codes_hashed: JSONB
- created_at: TIMESTAMP
- updated_at: TIMESTAMP
```

### mfa_attempts Table

```sql
- id: UUID (Primary Key)
- user_id: UUID (Foreign Key)
- method: VARCHAR(50)
- attempt_type: VARCHAR(50)
- success: BOOLEAN
- ip_address: INET
- user_agent: TEXT
- country_code: VARCHAR(2)
- city: VARCHAR(100)
- failure_reason: VARCHAR(255)
- created_at: TIMESTAMP
```

### trusted_devices Table

```sql
- id: UUID (Primary Key)
- user_id: UUID (Foreign Key)
- device_fingerprint: VARCHAR(255)
- device_name: VARCHAR(255)
- trust_token: VARCHAR(512) (Unique)
- ip_address: INET
- trusted: BOOLEAN
- expires_at: TIMESTAMP
- last_used_at: TIMESTAMP
- created_at: TIMESTAMP
```

## Troubleshooting

### Common Issues

#### TOTP Codes Not Working

**Symptoms**: "Invalid verification code" error

**Solutions**:
1. Check device time synchronization
2. Ensure 30-second window hasn't expired
3. Verify correct secret was scanned
4. Try manual entry of secret key

#### SMS Not Received

**Symptoms**: No text message received

**Solutions**:
1. Check phone number format (+country code)
2. Verify SMS rate limits not exceeded
3. Check Twilio account balance
4. Verify phone can receive SMS from short codes

#### Email Not Received

**Symptoms**: No email received

**Solutions**:
1. Check spam/junk folder
2. Verify email address is correct
3. Check SMTP configuration
4. Verify email rate limits

### Error Codes

- **EXPIRED_CHALLENGE**: MFA challenge expired (5 minutes)
- **MAX_ATTEMPTS**: Too many failed attempts (locked for 15 minutes)
- **INVALID_CODE**: Code is incorrect or already used
- **RATE_LIMIT**: Too many requests, try again later
- **NOT_ENROLLED**: User hasn't enabled MFA

## Configuration

### Rate Limiting

Default settings in `mfaManager.ts`:

```typescript
maxFailedAttempts = 5      // Lock after 5 failures
lockoutDuration = 900      // 15 minutes lockout
challengeTTL = 300         // Challenge valid for 5 minutes
```

### Code Expiry

- TOTP: 30 seconds per code
- SMS OTP: 10 minutes
- Email OTP: 15 minutes
- Backup codes: Never expire (until used)

### Storage

- MFA settings: Redis (1 year TTL)
- Challenges: Redis (5 minutes TTL)
- Backup codes: Redis (persistent)
- Audit logs: PostgreSQL (90 days retention)

## Integration Example

### React Login Flow

```typescript
import { MFAChallenge } from '@/components/mfa';

const LoginPage = () => {
  const [mfaRequired, setMfaRequired] = useState(false);
  const [challengeId, setChallengeId] = useState('');
  const [method, setMethod] = useState<'totp' | 'sms' | 'email'>('totp');

  const handleLogin = async (email, password) => {
    const response = await login(email, password);

    if (response.mfaRequired) {
      setChallengeId(response.challengeId);
      setMethod(response.method);
      setMfaRequired(true);
    } else {
      // Direct login success
      navigate('/dashboard');
    }
  };

  const handleMfaSuccess = (token) => {
    localStorage.setItem('token', token);
    navigate('/dashboard');
  };

  if (mfaRequired) {
    return (
      <MFAChallenge
        challengeId={challengeId}
        method={method}
        onSuccess={handleMfaSuccess}
        onCancel={() => setMfaRequired(false)}
      />
    );
  }

  return <LoginForm onSubmit={handleLogin} />;
};
```

## Security Considerations

### Encryption

- TOTP secrets are encrypted at rest
- Backup codes are hashed (SHA-256)
- Trust tokens are hashed before storage

### Transport Security

- All MFA endpoints require HTTPS in production
- WebAuthn enforces secure origin validation

### Attack Prevention

- Rate limiting on all MFA endpoints
- Progressive delays on failed attempts
- IP-based anomaly detection
- Device fingerprinting for trust validation

## Future Enhancements

Planned improvements:

1. **Push Notifications**: Mobile app push for MFA approval
2. **Biometric Authentication**: Fingerprint/Face ID on mobile
3. **Risk-based Authentication**: Adaptive MFA based on login context
4. **Passkeys**: Full passwordless authentication
5. **Admin Dashboard**: Visual MFA analytics and management
6. **Multi-device Sync**: Sync TOTP across devices securely

## Support

For issues or questions:
- GitHub Issues: [RideFlow Repository]
- Email: security@rideflow.com
- Documentation: https://docs.rideflow.com/security/mfa

## License

This MFA implementation is part of the RideFlow platform and subject to the project's license terms.
