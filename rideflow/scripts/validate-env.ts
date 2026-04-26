#!/usr/bin/env ts-node

/**
 * RideFlow Environment Validation Script
 *
 * This script validates all required environment variables across RideFlow services.
 * It checks for:
 * - Required variables presence
 * - Format requirements (key lengths, formats)
 * - Invalid or placeholder values
 * - Missing critical configurations
 *
 * Usage: npm run validate:env
 *        ts-node scripts/validate-env.ts
 */

import * as fs from 'fs';
import * as path from 'path';
import { config } from 'dotenv';

// Color codes for terminal output
const colors = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
  bold: '\x1b[1m',
};

interface ValidationRule {
  name: string;
  required: boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: RegExp;
  format?: string;
  validator?: (value: string) => boolean;
  errorMessage?: string;
  warningOnly?: boolean;
}

interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  info: string[];
}

interface EnvFileResult {
  file: string;
  result: ValidationResult;
}

class EnvironmentValidator {
  private projectRoot: string;
  private results: EnvFileResult[] = [];
  private totalErrors = 0;
  private totalWarnings = 0;

  constructor() {
    this.projectRoot = path.resolve(__dirname, '..');
  }

  /**
   * Main validation rules for environment variables
   */
  private getValidationRules(): Record<string, ValidationRule[]> {
    return {
      // JWT and Authentication
      JWT_SECRET: [
        {
          name: 'JWT_SECRET',
          required: true,
          minLength: 32,
          errorMessage: 'JWT_SECRET must be at least 32 characters for security',
          validator: (value: string) => !this.isPlaceholder(value),
        },
      ],
      JWT_REFRESH_SECRET: [
        {
          name: 'JWT_REFRESH_SECRET',
          required: true,
          minLength: 32,
          errorMessage: 'JWT_REFRESH_SECRET must be at least 32 characters for security',
          validator: (value: string) => !this.isPlaceholder(value),
        },
      ],

      // Payment Encryption (PCI DSS)
      PAYMENT_ENCRYPTION_KEY: [
        {
          name: 'PAYMENT_ENCRYPTION_KEY',
          required: false,
          minLength: 64,
          maxLength: 64,
          pattern: /^[a-f0-9]{64}$/i,
          format: '64 hexadecimal characters (32 bytes)',
          errorMessage:
            'PAYMENT_ENCRYPTION_KEY must be exactly 64 hex characters for AES-256 encryption',
          validator: (value: string) => !this.isPlaceholder(value),
        },
      ],

      // Database
      DATABASE_URL: [
        {
          name: 'DATABASE_URL',
          required: true,
          pattern: /^postgresql:\/\/.+/,
          format: 'postgresql://user:password@host:port/database',
          errorMessage: 'DATABASE_URL must be a valid PostgreSQL connection string',
        },
      ],
      MONGODB_URL: [
        {
          name: 'MONGODB_URL',
          required: false,
          pattern: /^mongodb:\/\/.+/,
          format: 'mongodb://user:password@host:port/database',
          errorMessage: 'MONGODB_URL must be a valid MongoDB connection string',
        },
      ],
      REDIS_URL: [
        {
          name: 'REDIS_URL',
          required: false,
          pattern: /^redis:\/\/.+/,
          format: 'redis://host:port or redis://:password@host:port',
          errorMessage: 'REDIS_URL must be a valid Redis connection string',
        },
      ],

      // Passwords
      POSTGRES_PASSWORD: [
        {
          name: 'POSTGRES_PASSWORD',
          required: false,
          minLength: 12,
          errorMessage: 'POSTGRES_PASSWORD should be at least 12 characters',
          validator: (value: string) => !this.isPlaceholder(value),
          warningOnly: true,
        },
      ],
      MONGO_PASSWORD: [
        {
          name: 'MONGO_PASSWORD',
          required: false,
          minLength: 12,
          errorMessage: 'MONGO_PASSWORD should be at least 12 characters',
          validator: (value: string) => !this.isPlaceholder(value),
          warningOnly: true,
        },
      ],

      // External Services - Payment Gateways
      STRIPE_SECRET_KEY: [
        {
          name: 'STRIPE_SECRET_KEY',
          required: false,
          pattern: /^sk_(test|live)_[a-zA-Z0-9]+$/,
          format: 'sk_test_... or sk_live_...',
          errorMessage: 'STRIPE_SECRET_KEY must be a valid Stripe secret key',
          warningOnly: true,
        },
      ],
      PAYSTACK_SECRET_KEY: [
        {
          name: 'PAYSTACK_SECRET_KEY',
          required: false,
          pattern: /^sk_(test|live)_[a-zA-Z0-9]+$/,
          format: 'sk_test_... or sk_live_...',
          errorMessage: 'PAYSTACK_SECRET_KEY must be a valid Paystack secret key',
          warningOnly: true,
        },
      ],

      // External Services - Communication
      TWILIO_ACCOUNT_SID: [
        {
          name: 'TWILIO_ACCOUNT_SID',
          required: false,
          pattern: /^AC[a-f0-9]{32}$/,
          format: 'AC followed by 32 hex characters',
          errorMessage: 'TWILIO_ACCOUNT_SID must be a valid Twilio Account SID',
          warningOnly: true,
        },
      ],
      SENDGRID_API_KEY: [
        {
          name: 'SENDGRID_API_KEY',
          required: false,
          pattern: /^SG\..+/,
          format: 'SG.xxx',
          errorMessage: 'SENDGRID_API_KEY must be a valid SendGrid API key',
          warningOnly: true,
        },
      ],

      // Node Environment
      NODE_ENV: [
        {
          name: 'NODE_ENV',
          required: true,
          validator: (value: string) =>
            ['development', 'production', 'test', 'staging'].includes(value),
          errorMessage: "NODE_ENV must be one of: development, production, test, staging",
        },
      ],
    };
  }

  /**
   * Check if a value is a placeholder
   */
  private isPlaceholder(value: string): boolean {
    const placeholders = [
      'your_',
      'xxxxx',
      'your-',
      'change_me',
      'replace_me',
      'todo',
      'example',
      'placeholder',
    ];

    const lowerValue = value.toLowerCase();
    return placeholders.some((placeholder) => lowerValue.includes(placeholder));
  }

  /**
   * Validate a single environment variable
   */
  private validateVariable(
    name: string,
    value: string | undefined,
    rules: ValidationRule[]
  ): { errors: string[]; warnings: string[] } {
    const errors: string[] = [];
    const warnings: string[] = [];

    for (const rule of rules) {
      // Check if required
      if (rule.required && !value) {
        errors.push(`${name} is required but not set`);
        continue;
      }

      // Skip further validation if not set and not required
      if (!value) continue;

      // Check minimum length
      if (rule.minLength && value.length < rule.minLength) {
        const message =
          rule.errorMessage ||
          `${name} must be at least ${rule.minLength} characters (currently ${value.length})`;
        if (rule.warningOnly) {
          warnings.push(message);
        } else {
          errors.push(message);
        }
      }

      // Check maximum length
      if (rule.maxLength && value.length > rule.maxLength) {
        const message =
          rule.errorMessage ||
          `${name} must be at most ${rule.maxLength} characters (currently ${value.length})`;
        if (rule.warningOnly) {
          warnings.push(message);
        } else {
          errors.push(message);
        }
      }

      // Check pattern
      if (rule.pattern && !rule.pattern.test(value)) {
        const message =
          rule.errorMessage ||
          `${name} must match format: ${rule.format || rule.pattern.toString()}`;
        if (rule.warningOnly) {
          warnings.push(message);
        } else {
          errors.push(message);
        }
      }

      // Custom validator
      if (rule.validator && !rule.validator(value)) {
        const message = rule.errorMessage || `${name} failed custom validation`;
        if (rule.warningOnly) {
          warnings.push(message);
        } else {
          errors.push(message);
        }
      }
    }

    return { errors, warnings };
  }

  /**
   * Validate a single .env file
   */
  private validateEnvFile(envPath: string): ValidationResult {
    const result: ValidationResult = {
      valid: true,
      errors: [],
      warnings: [],
      info: [],
    };

    // Check if file exists
    if (!fs.existsSync(envPath)) {
      result.valid = false;
      result.errors.push('File does not exist');
      return result;
    }

    // Load environment variables from file
    const envConfig = config({ path: envPath });

    if (envConfig.error) {
      result.valid = false;
      result.errors.push(`Failed to parse file: ${envConfig.error.message}`);
      return result;
    }

    // Get validation rules
    const rules = this.getValidationRules();

    // Validate each variable
    for (const [varName, varRules] of Object.entries(rules)) {
      const value = envConfig.parsed?.[varName];
      const { errors, warnings } = this.validateVariable(varName, value, varRules);

      result.errors.push(...errors);
      result.warnings.push(...warnings);
    }

    // Check for common security issues
    if (envConfig.parsed) {
      // Check for default admin in production
      if (
        envConfig.parsed.NODE_ENV === 'production' &&
        envConfig.parsed.ENABLE_DEFAULT_ADMIN === 'true'
      ) {
        result.errors.push(
          'ENABLE_DEFAULT_ADMIN must be false in production for security'
        );
      }

      // Check for test keys in production
      if (envConfig.parsed.NODE_ENV === 'production') {
        const testKeyPatterns = ['_test_', 'sk_test', 'pk_test'];
        for (const [key, value] of Object.entries(envConfig.parsed)) {
          if (
            typeof value === 'string' &&
            testKeyPatterns.some((pattern) => value.toLowerCase().includes(pattern))
          ) {
            result.warnings.push(
              `${key} appears to be a test key but NODE_ENV is production`
            );
          }
        }
      }
    }

    result.valid = result.errors.length === 0;
    return result;
  }

  /**
   * Find all .env files (excluding .example files)
   */
  private findEnvFiles(): string[] {
    const envFiles: string[] = [];

    const searchDir = (dir: string) => {
      try {
        const entries = fs.readdirSync(dir, { withFileTypes: true });

        for (const entry of entries) {
          const fullPath = path.join(dir, entry.name);

          // Skip node_modules, .git, dist, etc.
          if (
            entry.name === 'node_modules' ||
            entry.name === '.git' ||
            entry.name === 'dist' ||
            entry.name === 'build'
          ) {
            continue;
          }

          if (entry.isDirectory()) {
            searchDir(fullPath);
          } else if (
            entry.isFile() &&
            entry.name === '.env' &&
            !entry.name.includes('.example')
          ) {
            envFiles.push(fullPath);
          }
        }
      } catch (error) {
        // Ignore permission errors
      }
    };

    searchDir(this.projectRoot);
    return envFiles;
  }

  /**
   * Print validation results
   */
  private printResults(): void {
    console.log('\n');
    console.log(
      `${colors.bold}${colors.blue}╔════════════════════════════════════════════════════════════╗${colors.reset}`
    );
    console.log(
      `${colors.bold}${colors.blue}║     RideFlow Environment Validation Results               ║${colors.reset}`
    );
    console.log(
      `${colors.bold}${colors.blue}╚════════════════════════════════════════════════════════════╝${colors.reset}`
    );
    console.log('\n');

    let filesChecked = 0;
    let filesValid = 0;
    let filesInvalid = 0;

    for (const { file, result } of this.results) {
      filesChecked++;
      const relativePath = path.relative(this.projectRoot, file);
      const status = result.valid
        ? `${colors.green}✓ VALID${colors.reset}`
        : `${colors.red}✗ INVALID${colors.reset}`;

      console.log(`${colors.cyan}${relativePath}${colors.reset}: ${status}`);

      if (result.errors.length > 0) {
        filesInvalid++;
        console.log(`${colors.red}  Errors:${colors.reset}`);
        result.errors.forEach((error) => {
          console.log(`${colors.red}    ✗ ${error}${colors.reset}`);
        });
      } else {
        filesValid++;
      }

      if (result.warnings.length > 0) {
        console.log(`${colors.yellow}  Warnings:${colors.reset}`);
        result.warnings.forEach((warning) => {
          console.log(`${colors.yellow}    ⚠ ${warning}${colors.reset}`);
        });
      }

      if (result.info.length > 0) {
        result.info.forEach((info) => {
          console.log(`${colors.blue}    ℹ ${info}${colors.reset}`);
        });
      }

      console.log('');
    }

    // Summary
    console.log(
      `${colors.bold}${colors.blue}════════════════════════════════════════════════════════════${colors.reset}`
    );
    console.log(`${colors.bold}Summary:${colors.reset}`);
    console.log(`  Files checked: ${filesChecked}`);
    console.log(`  ${colors.green}Valid: ${filesValid}${colors.reset}`);
    console.log(`  ${colors.red}Invalid: ${filesInvalid}${colors.reset}`);
    console.log(`  ${colors.red}Total errors: ${this.totalErrors}${colors.reset}`);
    console.log(`  ${colors.yellow}Total warnings: ${this.totalWarnings}${colors.reset}`);
    console.log(
      `${colors.bold}${colors.blue}════════════════════════════════════════════════════════════${colors.reset}\n`
    );
  }

  /**
   * Run validation
   */
  public async validate(): Promise<boolean> {
    console.log(`${colors.bold}${colors.blue}Searching for .env files...${colors.reset}`);

    const envFiles = this.findEnvFiles();

    if (envFiles.length === 0) {
      console.log(
        `${colors.yellow}⚠ No .env files found. Run setup-env script first.${colors.reset}\n`
      );
      return false;
    }

    console.log(
      `${colors.green}Found ${envFiles.length} .env file(s)${colors.reset}\n`
    );

    // Validate each file
    for (const file of envFiles) {
      const result = this.validateEnvFile(file);
      this.results.push({ file, result });

      this.totalErrors += result.errors.length;
      this.totalWarnings += result.warnings.length;
    }

    // Print results
    this.printResults();

    // Return overall validation status
    const allValid = this.results.every((r) => r.result.valid);

    if (allValid) {
      console.log(
        `${colors.green}${colors.bold}✓ All environment files are valid!${colors.reset}\n`
      );
    } else {
      console.log(
        `${colors.red}${colors.bold}✗ Some environment files have errors.${colors.reset}\n`
      );
      console.log(
        `${colors.yellow}Please fix the errors above before proceeding.${colors.reset}\n`
      );
    }

    return allValid;
  }
}

// Main execution
if (require.main === module) {
  const validator = new EnvironmentValidator();

  validator
    .validate()
    .then((success) => {
      process.exit(success ? 0 : 1);
    })
    .catch((error) => {
      console.error(`${colors.red}Fatal error:${colors.reset}`, error);
      process.exit(1);
    });
}

export default EnvironmentValidator;
