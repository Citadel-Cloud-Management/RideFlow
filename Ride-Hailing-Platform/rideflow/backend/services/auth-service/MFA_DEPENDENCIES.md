# MFA Implementation - Required Dependencies

## Backend Dependencies (auth-service)

Add the following dependencies to `backend/services/auth-service/package.json`:

```json
{
  "dependencies": {
    "otplib": "^12.0.1",
    "qrcode": "^1.5.3",
    "nodemailer": "^6.9.7",
    "@simplewebauthn/server": "^9.0.0"
  },
  "devDependencies": {
    "@types/qrcode": "^1.5.5",
    "@types/nodemailer": "^6.4.14",
    "@simplewebauthn/typescript-types": "^9.0.0"
  }
}
```

### Install Commands

```bash
cd backend/services/auth-service

# Install production dependencies
npm install otplib@^12.0.1 qrcode@^1.5.3 nodemailer@^6.9.7 @simplewebauthn/server@^9.0.0

# Install dev dependencies
npm install --save-dev @types/qrcode@^1.5.5 @types/nodemailer@^6.4.14 @simplewebauthn/typescript-types@^9.0.0
```

## Frontend Dependencies (web-app)

Add the following dependencies to `apps/web-app/package.json`:

```json
{
  "dependencies": {
    "qrcode.react": "^3.1.0",
    "@simplewebauthn/browser": "^9.0.0"
  },
  "devDependencies": {
    "@types/qrcode.react": "^1.0.5"
  }
}
```

### Install Commands

```bash
cd apps/web-app

# Install production dependencies
npm install qrcode.react@^3.1.0 @simplewebauthn/browser@^9.0.0

# Install dev dependencies
npm install --save-dev @types/qrcode.react@^1.0.5
```

## Environment Variables

Add the following to your `.env` files:

### Auth Service (.env)

```env
# Twilio Configuration (for SMS MFA)
TWILIO_ACCOUNT_SID=your_account_sid
TWILIO_AUTH_TOKEN=your_auth_token
TWILIO_PHONE_NUMBER=+1234567890

# SMTP Configuration (for Email MFA)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your_email@gmail.com
SMTP_PASSWORD=your_app_password
SMTP_FROM=noreply@rideflow.com

# WebAuthn Configuration
WEBAUTHN_RP_ID=localhost  # Use your domain in production
WEBAUTHN_ORIGIN=http://localhost:3000  # Use your origin in production
```

## Database Migrations

Run the following migrations in order:

```bash
# From backend/services/auth-service directory
psql -U your_user -d your_database -f src/migrations/001_create_mfa_settings.sql
psql -U your_user -d your_database -f src/migrations/002_create_mfa_attempts.sql
psql -U your_user -d your_database -f src/migrations/003_create_trusted_devices.sql
```

## Optional: Automated Cleanup

Add to your cron jobs or scheduled tasks:

```bash
# Clean up old MFA attempts (daily at 2 AM)
0 2 * * * psql -U your_user -d your_database -c "SELECT cleanup_old_mfa_attempts();"

# Clean up expired devices (daily at 3 AM)
0 3 * * * psql -U your_user -d your_database -c "SELECT cleanup_expired_devices();"
```

## Verification

After installation, verify all dependencies are correctly installed:

```bash
# Backend
cd backend/services/auth-service
npm list otplib qrcode nodemailer @simplewebauthn/server

# Frontend
cd apps/web-app
npm list qrcode.react @simplewebauthn/browser
```

## Notes

- **otplib**: Generates and validates TOTP codes (RFC 6238)
- **qrcode**: Generates QR codes for TOTP setup
- **nodemailer**: Sends email OTP codes
- **@simplewebauthn**: Implements WebAuthn/FIDO2 protocol
- **qrcode.react**: React component for displaying QR codes

All packages are well-maintained and widely used in production environments.
