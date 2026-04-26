/**
 * Secrets Validation Utility
 * 
 * Validates required environment variables and secrets on service startup.
 * Fails fast in production if critical secrets are missing.
 * Logs warnings in development mode.
 */

export interface SecretRequirement {
  name: string;
  requiredInProduction: boolean;
  requiredInDevelopment?: boolean;
  validator?: (value: string) => boolean;
  validationError?: string;
  description?: string;
}

export interface ValidationOptions {
  environment: 'development' | 'staging' | 'production';
  serviceName: string;
  exitOnFailure?: boolean;
}

export interface ValidationResult {
  success: boolean;
  errors: string[];
  warnings: string[];
  missingSecrets: string[];
}

export const COMMON_SECRETS: SecretRequirement[] = [
  {
    name: 'JWT_SECRET',
    requiredInProduction: true,
    requiredInDevelopment: true,
    validator: (value: string) => value.length >= 32,
    validationError: 'JWT_SECRET must be at least 32 characters long',
    description: 'Secret key for JWT token signing and verification',
  },
  {
    name: 'DATABASE_URL',
    requiredInProduction: true,
    requiredInDevelopment: true,
    validator: (value: string) => value.startsWith('postgresql://') || value.startsWith('postgres://'),
    validationError: 'DATABASE_URL must be a valid PostgreSQL connection string',
    description: 'PostgreSQL database connection string',
  },
  {
    name: 'REDIS_URL',
    requiredInProduction: true,
    requiredInDevelopment: false,
    validator: (value: string) => value.startsWith('redis://') || value.startsWith('rediss://'),
    validationError: 'REDIS_URL must be a valid Redis connection string',
    description: 'Redis connection string for caching and sessions',
  },
];

export const SERVICE_SPECIFIC_SECRETS: Record<string, SecretRequirement[]> = {
  'payment-service': [
    {
      name: 'PAYMENT_ENCRYPTION_KEY',
      requiredInProduction: true,
      requiredInDevelopment: false,
      validator: (value: string) => /^[0-9a-fA-F]{64}$/.test(value),
      validationError: 'PAYMENT_ENCRYPTION_KEY must be a 64-character hex string. Generate with: openssl rand -hex 32',
      description: 'AES-256 encryption key for payment data',
    },
  ],
  'auth-service': [
    {
      name: 'SESSION_SECRET',
      requiredInProduction: true,
      validator: (value: string) => value.length >= 32,
      validationError: 'SESSION_SECRET must be at least 32 characters long',
      description: 'Secret for session cookie signing',
    },
  ],
};

function validateSecret(requirement: SecretRequirement, environment: string): {
  valid: boolean;
  error?: string;
  warning?: string;
} {
  const value = process.env[requirement.name];
  const isProd = environment === 'production';
  const isDev = environment === 'development';

  if (!value) {
    if (requirement.requiredInProduction && isProd) {
      return {
        valid: false,
        error: requirement.name + ' is required in production but not set.',
      };
    }
    if (requirement.requiredInDevelopment && isDev) {
      return {
        valid: false,
        warning: requirement.name + ' is recommended in development but not set.',
      };
    }
    if (!isProd) {
      return {
        valid: true,
        warning: requirement.name + ' is not set. Using default or fallback.',
      };
    }
    return { valid: true };
  }

  if (requirement.validator && !requirement.validator(value)) {
    const errorMsg = requirement.validationError || requirement.name + ' failed validation';
    if (isProd) {
      return { valid: false, error: errorMsg };
    }
    return { valid: true, warning: errorMsg };
  }

  return { valid: true };
}

export function validateSecrets(
  serviceSecrets: SecretRequirement[],
  options: ValidationOptions
): ValidationResult {
  const { environment, serviceName } = options;
  const isProd = environment === 'production';
  
  const result: ValidationResult = {
    success: true,
    errors: [],
    warnings: [],
    missingSecrets: [],
  };

  const allSecrets = [...COMMON_SECRETS, ...serviceSecrets];

  console.log('\n🔒 Validating secrets for ' + serviceName + ' (' + environment + ')...\n');

  for (const requirement of allSecrets) {
    const validation = validateSecret(requirement, environment);

    if (!validation.valid) {
      result.success = false;
      result.errors.push(validation.error!);
      result.missingSecrets.push(requirement.name);
      console.error('❌ ' + validation.error);
    } else if (validation.warning) {
      result.warnings.push(validation.warning);
      console.warn('⚠️  ' + validation.warning);
    } else {
      console.log('✅ ' + requirement.name + ' validated');
    }
  }

  console.log('');

  if (result.success && result.warnings.length === 0) {
    console.log('✅ All secrets validated successfully for ' + serviceName + '\n');
  } else if (result.success && result.warnings.length > 0) {
    console.log('⚠️  Secrets validated with ' + result.warnings.length + ' warning(s) for ' + serviceName + '\n');
  } else {
    console.error('❌ Secret validation failed for ' + serviceName + '!');
    console.error('   Missing/Invalid secrets: ' + result.missingSecrets.join(', ') + '\n');
    
    if (isProd && (options.exitOnFailure !== false)) {
      console.error('🛑 Exiting due to missing critical secrets in production.\n');
      process.exit(1);
    }
  }

  return result;
}

export function getServiceSecrets(serviceName: string): SecretRequirement[] {
  return SERVICE_SPECIFIC_SECRETS[serviceName] || [];
}

export function validateServiceSecrets(
  serviceName: string,
  environment: 'development' | 'staging' | 'production',
  exitOnFailure = true
): ValidationResult {
  const serviceSecrets = getServiceSecrets(serviceName);
  return validateSecrets(serviceSecrets, {
    environment,
    serviceName,
    exitOnFailure,
  });
}
