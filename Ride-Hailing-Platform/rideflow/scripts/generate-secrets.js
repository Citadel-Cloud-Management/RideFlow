#!/usr/bin/env node

/**
 * RideFlow Secrets Generator
 *
 * This script generates secure random secrets for RideFlow environment variables.
 * It can output in various formats (env, json, yaml) for different use cases.
 *
 * Usage:
 *   node scripts/generate-secrets.js [options]
 *
 * Options:
 *   --format, -f    Output format: env, json, yaml (default: env)
 *   --output, -o    Output file path (optional, defaults to stdout)
 *   --all           Generate all possible secrets including external services
 *   --help, -h      Show help message
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// Parse command line arguments
const args = process.argv.slice(2);
const options = {
  format: 'env',
  output: null,
  all: false,
  help: false,
};

for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  switch (arg) {
    case '--format':
    case '-f':
      options.format = args[++i];
      break;
    case '--output':
    case '-o':
      options.output = args[++i];
      break;
    case '--all':
      options.all = true;
      break;
    case '--help':
    case '-h':
      options.help = true;
      break;
  }
}

// Show help
if (options.help) {
  console.log(`
RideFlow Secrets Generator

Usage:
  node scripts/generate-secrets.js [options]

Options:
  --format, -f <format>   Output format: env, json, yaml (default: env)
  --output, -o <file>     Output file path (optional, defaults to stdout)
  --all                   Generate all possible secrets including external services
  --help, -h              Show this help message

Examples:
  # Generate secrets in env format to stdout
  node scripts/generate-secrets.js

  # Generate secrets in JSON format
  node scripts/generate-secrets.js --format json

  # Save secrets to a file
  node scripts/generate-secrets.js --output .secrets.env

  # Generate all secrets including placeholders for external services
  node scripts/generate-secrets.js --all --format json
`);
  process.exit(0);
}

// Validate format
if (!['env', 'json', 'yaml'].includes(options.format)) {
  console.error(`Error: Invalid format '${options.format}'. Use: env, json, or yaml`);
  process.exit(1);
}

/**
 * Generate random string
 */
function generateRandomString(length) {
  return crypto.randomBytes(Math.ceil(length / 2))
    .toString('hex')
    .slice(0, length);
}

/**
 * Generate random alphanumeric string
 */
function generateRandomAlphanumeric(length) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let result = '';
  const bytes = crypto.randomBytes(length);

  for (let i = 0; i < length; i++) {
    result += chars[bytes[i] % chars.length];
  }

  return result;
}

/**
 * Generate random hex string
 */
function generateRandomHex(byteLength) {
  return crypto.randomBytes(byteLength).toString('hex');
}

/**
 * Generate secure password
 */
function generateSecurePassword(length = 32) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*()_+-=[]{}|;:,.<>?';
  let result = '';
  const bytes = crypto.randomBytes(length);

  for (let i = 0; i < length; i++) {
    result += chars[bytes[i] % chars.length];
  }

  return result;
}

/**
 * Generate UUID v4
 */
function generateUUID() {
  return crypto.randomUUID();
}

/**
 * Generate all secrets
 */
function generateSecrets(includeAll = false) {
  const secrets = {
    // Core Authentication
    JWT_SECRET: generateRandomAlphanumeric(64),
    JWT_REFRESH_SECRET: generateRandomAlphanumeric(64),
    JWT_EXPIRES_IN: '15m',
    JWT_REFRESH_EXPIRES_IN: '7d',

    // Payment Encryption (PCI DSS)
    PAYMENT_ENCRYPTION_KEY: generateRandomHex(32), // 64 hex chars = 32 bytes for AES-256

    // Database Passwords
    POSTGRES_PASSWORD: generateSecurePassword(32),
    MONGO_PASSWORD: generateSecurePassword(32),
    REDIS_PASSWORD: generateSecurePassword(24),
    RABBITMQ_PASSWORD: generateSecurePassword(24),
    CLICKHOUSE_PASSWORD: generateSecurePassword(24),

    // Admin/Monitoring
    GRAFANA_PASSWORD: generateSecurePassword(24),

    // API Keys (internal)
    INTERNAL_API_KEY: generateRandomHex(32),
    WEBHOOK_SECRET: generateRandomHex(32),

    // Session Secret
    SESSION_SECRET: generateRandomAlphanumeric(64),

    // Encryption Keys
    DATA_ENCRYPTION_KEY: generateRandomHex(32),
    TOKEN_ENCRYPTION_KEY: generateRandomHex(32),
  };

  if (includeAll) {
    // Add placeholders for external service keys
    Object.assign(secrets, {
      // Stripe
      STRIPE_PUBLIC_KEY: 'pk_test_REPLACE_WITH_YOUR_STRIPE_PUBLIC_KEY',
      STRIPE_SECRET_KEY: 'sk_test_REPLACE_WITH_YOUR_STRIPE_SECRET_KEY',
      STRIPE_WEBHOOK_SECRET: 'whsec_REPLACE_WITH_YOUR_STRIPE_WEBHOOK_SECRET',

      // Paystack
      PAYSTACK_PUBLIC_KEY: 'pk_test_REPLACE_WITH_YOUR_PAYSTACK_PUBLIC_KEY',
      PAYSTACK_SECRET_KEY: 'sk_test_REPLACE_WITH_YOUR_PAYSTACK_SECRET_KEY',

      // Flutterwave
      FLUTTERWAVE_PUBLIC_KEY: 'FLWPUBK_TEST-REPLACE_WITH_YOUR_KEY',
      FLUTTERWAVE_SECRET_KEY: 'FLWSECK_TEST-REPLACE_WITH_YOUR_KEY',

      // Twilio
      TWILIO_ACCOUNT_SID: 'ACXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
      TWILIO_AUTH_TOKEN: 'REPLACE_WITH_YOUR_TWILIO_AUTH_TOKEN',
      TWILIO_PHONE_NUMBER: '+1234567890',
      TWILIO_VERIFY_SERVICE_SID: 'VAXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',

      // SendGrid
      SENDGRID_API_KEY: 'SG.REPLACE_WITH_YOUR_SENDGRID_API_KEY',

      // Google
      GOOGLE_CLIENT_ID: 'REPLACE_WITH_YOUR_GOOGLE_CLIENT_ID',
      GOOGLE_CLIENT_SECRET: 'REPLACE_WITH_YOUR_GOOGLE_CLIENT_SECRET',
      GOOGLE_MAPS_API_KEY: 'REPLACE_WITH_YOUR_GOOGLE_MAPS_API_KEY',

      // Facebook
      FACEBOOK_APP_ID: 'REPLACE_WITH_YOUR_FACEBOOK_APP_ID',
      FACEBOOK_APP_SECRET: 'REPLACE_WITH_YOUR_FACEBOOK_APP_SECRET',

      // Apple
      APPLE_CLIENT_ID: 'REPLACE_WITH_YOUR_APPLE_CLIENT_ID',
      APPLE_TEAM_ID: 'REPLACE_WITH_YOUR_APPLE_TEAM_ID',
      APPLE_KEY_ID: 'REPLACE_WITH_YOUR_APPLE_KEY_ID',

      // Firebase
      FIREBASE_PROJECT_ID: 'REPLACE_WITH_YOUR_FIREBASE_PROJECT_ID',
      FIREBASE_PRIVATE_KEY: 'REPLACE_WITH_YOUR_FIREBASE_PRIVATE_KEY',
      FIREBASE_CLIENT_EMAIL: 'REPLACE_WITH_YOUR_FIREBASE_CLIENT_EMAIL',

      // Mapbox
      MAPBOX_ACCESS_TOKEN: 'REPLACE_WITH_YOUR_MAPBOX_ACCESS_TOKEN',

      // Sentry
      SENTRY_DSN: 'https://REPLACE_WITH_YOUR_SENTRY_DSN',

      // AWS
      AWS_ACCESS_KEY_ID: 'REPLACE_WITH_YOUR_AWS_ACCESS_KEY_ID',
      AWS_SECRET_ACCESS_KEY: 'REPLACE_WITH_YOUR_AWS_SECRET_ACCESS_KEY',
      AWS_REGION: 'us-east-1',

      // Azure
      AZURE_SUBSCRIPTION_ID: generateUUID(),
      AZURE_TENANT_ID: generateUUID(),
      AZURE_CLIENT_ID: generateUUID(),
      AZURE_CLIENT_SECRET: generateRandomAlphanumeric(40),
    });
  }

  return secrets;
}

/**
 * Format secrets as .env file
 */
function formatAsEnv(secrets) {
  const timestamp = new Date().toISOString();
  let output = `# RideFlow Generated Secrets
# Generated on: ${timestamp}
#
# IMPORTANT: Keep this file secure and do not commit to version control!
# Store these secrets in a secure password manager or vault.
#
# Usage: Copy these values to your .env files or use a secrets manager

`;

  // Group secrets by category
  const categories = {
    'Authentication & JWT': ['JWT_SECRET', 'JWT_REFRESH_SECRET', 'JWT_EXPIRES_IN', 'JWT_REFRESH_EXPIRES_IN', 'SESSION_SECRET'],
    'Payment & Encryption': ['PAYMENT_ENCRYPTION_KEY', 'DATA_ENCRYPTION_KEY', 'TOKEN_ENCRYPTION_KEY'],
    'Database Passwords': ['POSTGRES_PASSWORD', 'MONGO_PASSWORD', 'REDIS_PASSWORD', 'RABBITMQ_PASSWORD', 'CLICKHOUSE_PASSWORD'],
    'API Keys & Webhooks': ['INTERNAL_API_KEY', 'WEBHOOK_SECRET'],
    'Monitoring & Admin': ['GRAFANA_PASSWORD'],
  };

  if (options.all) {
    Object.assign(categories, {
      'Payment Gateways': ['STRIPE_PUBLIC_KEY', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'PAYSTACK_PUBLIC_KEY', 'PAYSTACK_SECRET_KEY', 'FLUTTERWAVE_PUBLIC_KEY', 'FLUTTERWAVE_SECRET_KEY'],
      'Communication Services': ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_PHONE_NUMBER', 'TWILIO_VERIFY_SERVICE_SID', 'SENDGRID_API_KEY'],
      'OAuth Providers': ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'FACEBOOK_APP_ID', 'FACEBOOK_APP_SECRET', 'APPLE_CLIENT_ID', 'APPLE_TEAM_ID', 'APPLE_KEY_ID'],
      'Maps & Location': ['GOOGLE_MAPS_API_KEY', 'MAPBOX_ACCESS_TOKEN'],
      'Firebase': ['FIREBASE_PROJECT_ID', 'FIREBASE_PRIVATE_KEY', 'FIREBASE_CLIENT_EMAIL'],
      'Cloud Providers': ['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_REGION', 'AZURE_SUBSCRIPTION_ID', 'AZURE_TENANT_ID', 'AZURE_CLIENT_ID', 'AZURE_CLIENT_SECRET'],
      'Monitoring': ['SENTRY_DSN'],
    });
  }

  for (const [category, keys] of Object.entries(categories)) {
    output += `\n# ${category}\n`;
    for (const key of keys) {
      if (secrets[key]) {
        output += `${key}=${secrets[key]}\n`;
      }
    }
  }

  return output;
}

/**
 * Format secrets as JSON
 */
function formatAsJSON(secrets) {
  return JSON.stringify({
    generated: new Date().toISOString(),
    warning: 'IMPORTANT: Keep this file secure and do not commit to version control!',
    secrets: secrets,
  }, null, 2);
}

/**
 * Format secrets as YAML
 */
function formatAsYAML(secrets) {
  const timestamp = new Date().toISOString();
  let output = `# RideFlow Generated Secrets
# Generated on: ${timestamp}
# IMPORTANT: Keep this file secure and do not commit to version control!

generated: "${timestamp}"
warning: "IMPORTANT: Keep this file secure and do not commit to version control!"

secrets:
`;

  for (const [key, value] of Object.entries(secrets)) {
    // Escape special characters in YAML
    const escapedValue = value.replace(/"/g, '\\"');
    output += `  ${key}: "${escapedValue}"\n`;
  }

  return output;
}

/**
 * Main execution
 */
function main() {
  console.error('Generating secrets...');

  const secrets = generateSecrets(options.all);

  let output;
  switch (options.format) {
    case 'json':
      output = formatAsJSON(secrets);
      break;
    case 'yaml':
      output = formatAsYAML(secrets);
      break;
    case 'env':
    default:
      output = formatAsEnv(secrets);
      break;
  }

  if (options.output) {
    const outputPath = path.resolve(options.output);
    fs.writeFileSync(outputPath, output, 'utf8');

    // Set restrictive permissions on the file (Unix-like systems)
    try {
      fs.chmodSync(outputPath, 0o600);
    } catch (err) {
      // Ignore on Windows
    }

    console.error(`\nSecrets saved to: ${outputPath}`);
    console.error('\nIMPORTANT: Store these secrets securely and delete this file after use!');
    console.error('           Never commit this file to version control!\n');
  } else {
    console.log(output);
  }
}

// Run main function
main();
