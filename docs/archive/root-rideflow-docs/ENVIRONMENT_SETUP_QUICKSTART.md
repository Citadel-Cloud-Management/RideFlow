# Environment Setup - Quick Start Guide

## TL;DR - Get Started in 3 Commands

```bash
# 1. Run automated setup
npm run env:setup

# 2. Validate configuration
npm run env:validate

# 3. Configure external API keys in .env files
# Edit .env files to add your API keys (Stripe, Google Maps, etc.)
```

## What Was Created

The environment setup system includes:

### Scripts
1. **`scripts/setup-env.sh`** - Bash script for Unix/Mac/Linux
   - Auto-copies all .env.example files to .env
   - Generates secure JWT secrets (64 chars)
   - Generates payment encryption keys (64 hex chars)
   - Generates database passwords
   - Creates necessary directories

2. **`scripts/setup-env.ps1`** - PowerShell script for Windows
   - Same functionality as bash script
   - Uses .NET crypto for secure random generation

3. **`scripts/validate-env.ts`** - TypeScript validation script
   - Validates all required environment variables
   - Checks format requirements (lengths, patterns)
   - Detects placeholder values
   - Reports security issues

4. **`scripts/generate-secrets.js`** - Node.js secrets generator
   - Generates all types of secrets
   - Supports multiple output formats (env, json, yaml)
   - Can include external service placeholders

### Configuration Files
1. **`.env.template`** - Comprehensive template with:
   - All environment variables across all services
   - Detailed comments explaining each variable
   - Grouped by service/purpose
   - Default values for development

2. **`docs/ENVIRONMENT_SETUP.md`** - Complete documentation
   - Detailed setup instructions
   - Service-specific configurations
   - Security best practices
   - Troubleshooting guide

## NPM Scripts Added

```json
{
  "env:setup": "bash scripts/setup-env.sh",
  "env:setup:windows": "powershell -ExecutionPolicy Bypass -File scripts/setup-env.ps1",
  "env:validate": "ts-node scripts/validate-env.ts",
  "env:generate-secrets": "node scripts/generate-secrets.js"
}
```

## Usage Examples

### Automated Setup

**Unix/Mac/Linux:**
```bash
npm run env:setup
```

**Windows:**
```powershell
npm run env:setup:windows
```

### Generate Secrets Only

```bash
# Display to console
npm run env:generate-secrets

# Save to file
npm run env:generate-secrets -- --output .secrets.env

# JSON format
npm run env:generate-secrets -- --format json --output secrets.json

# Include all external service placeholders
npm run env:generate-secrets -- --all
```

### Validate Configuration

```bash
npm run env:validate
```

Expected output:
```
╔════════════════════════════════════════════════════════════╗
║     RideFlow Environment Validation Results                ║
╚════════════════════════════════════════════════════════════╝

.env: ✓ VALID
backend/services/auth-service/.env: ✓ VALID
backend/services/payment-service/.env: ✓ VALID

════════════════════════════════════════════════════════════
Summary:
  Files checked: 15
  Valid: 15
  Invalid: 0
  Total errors: 0
  Total warnings: 0
════════════════════════════════════════════════════════════
```

## What Gets Generated

### Secrets Generated Automatically
- **JWT_SECRET**: 64 character alphanumeric string
- **JWT_REFRESH_SECRET**: 64 character alphanumeric string
- **PAYMENT_ENCRYPTION_KEY**: 64 hex characters (32 bytes for AES-256)
- **POSTGRES_PASSWORD**: 32 character secure password
- **MONGO_PASSWORD**: 32 character secure password
- **REDIS_PASSWORD**: 24 character secure password
- **RABBITMQ_PASSWORD**: 24 character secure password
- **GRAFANA_PASSWORD**: 24 character secure password

### Directories Created
- `logs/` - Application logs
- `uploads/` - File uploads
- `temp/` - Temporary files
- `.cache/` - Cache directory
- `infrastructure/postgres/data/` - PostgreSQL data
- `infrastructure/mongo/data/` - MongoDB data
- `infrastructure/redis/data/` - Redis data

## Manual Configuration Required

After running the setup, you need to configure:

### Payment Gateways
```bash
# Stripe
STRIPE_SECRET_KEY=sk_test_your_key
STRIPE_PUBLIC_KEY=pk_test_your_key

# Paystack (for African markets)
PAYSTACK_SECRET_KEY=sk_test_your_key

# Flutterwave
FLUTTERWAVE_SECRET_KEY=FLWSECK_TEST-your_key
```

### Communication Services
```bash
# Twilio (SMS)
TWILIO_ACCOUNT_SID=ACxxxxx
TWILIO_AUTH_TOKEN=your_token

# SendGrid (Email)
SENDGRID_API_KEY=SG.xxxxx

# Firebase (Push Notifications)
FIREBASE_PROJECT_ID=your_project_id
FIREBASE_PRIVATE_KEY=your_key
```

### Location Services
```bash
# Google Maps
GOOGLE_MAPS_API_KEY=your_api_key

# Mapbox (optional)
MAPBOX_ACCESS_TOKEN=your_token
```

### OAuth Providers (Optional)
```bash
GOOGLE_CLIENT_ID=your_id
GOOGLE_CLIENT_SECRET=your_secret

FACEBOOK_APP_ID=your_id
FACEBOOK_APP_SECRET=your_secret

APPLE_CLIENT_ID=your_id
```

## Security Notes

### Generated Secrets File
After running setup, a `.secrets-YYYYMMDD-HHMMSS.env` file is created with all generated secrets.

**IMPORTANT:**
- Store these secrets in a secure password manager
- Delete the secrets file after storing
- Never commit secrets to version control

### Production Deployment
For production, use a secrets manager:
- **Azure**: AWS Secrets Manager
- **AWS**: AWS Secrets Manager or Parameter Store
- **GCP**: Google Secret Manager
- **On-premise**: HashiCorp Vault

### Best Practices
1. Use different secrets for each environment (dev, staging, prod)
2. Rotate secrets regularly
3. Never use test API keys in production
4. Disable default admin in production
5. Use strong, unique passwords for databases

## Validation Rules

The validator checks:

### JWT Secrets
- Minimum 32 characters (recommends 64)
- Not placeholder values

### Payment Encryption Key
- Exactly 64 hex characters
- Valid hexadecimal format
- Not placeholder value

### Database URLs
- Valid connection string format
- Proper protocol (postgresql://, mongodb://, redis://)

### API Keys
- Valid format (e.g., Stripe: sk_test_ or sk_live_)
- Not placeholder values
- Appropriate for environment (test keys in dev, live keys in prod)

### Environment Checks
- NODE_ENV must be: development, staging, production, or test
- Default admin disabled in production
- No test keys in production

## Troubleshooting

### "Permission denied" on Unix/Mac
```bash
chmod +x scripts/setup-env.sh
bash scripts/setup-env.sh
```

### "Execution policy" error on Windows
```powershell
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
.\scripts\setup-env.ps1
```

### Validation fails
1. Check validation output for specific errors
2. Ensure secrets are 64 characters for JWT
3. Ensure payment key is 64 hex characters
4. Check database connection strings

### Missing ts-node
```bash
npm install -D ts-node @types/node
# or
npm install
```

## File Locations

All generated `.env` files:
```
rideflow/
├── .env                                    # Main config
├── .env.template                          # Template
├── .secrets-YYYYMMDD-HHMMSS.env          # Generated secrets (delete after use)
├── backend/services/
│   ├── auth-service/.env
│   ├── user-service/.env
│   ├── ride-service/.env
│   ├── payment-service/.env
│   ├── notification-service/.env
│   └── ... (all services)
├── infrastructure/docker-compose/.env     # Docker config
└── apps/
    ├── web-app/rider/.env
    └── mobile-app/mobile/.env
```

## Next Steps

After environment setup:

1. **Start Infrastructure**
   ```bash
   cd infrastructure/docker-compose
   docker-compose -f docker-compose.dev.yml up -d
   ```

2. **Run Migrations**
   ```bash
   bash scripts/run-migrations.sh
   ```

3. **Start Services**
   ```bash
   npm run dev
   ```

4. **Verify Setup**
   ```bash
   npm run env:validate
   ```

## Support

For detailed information:
- See `docs/ENVIRONMENT_SETUP.md` for complete guide
- See `.env.template` for all available variables
- See `DEVELOPMENT_SETUP.md` for full development setup

## Summary

The environment setup system provides:
- **Automated setup** with secure secret generation
- **Cross-platform support** (Unix/Windows)
- **Validation** to catch configuration errors
- **Flexibility** for manual or automated workflows
- **Security** with proper secret generation and storage guidance
- **Documentation** with comprehensive guides and examples

Run `npm run env:setup` to get started!
