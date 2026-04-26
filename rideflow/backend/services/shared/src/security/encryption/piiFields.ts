/**
 * PII Field Configuration
 *
 * Defines which fields contain PII data and require encryption.
 * This configuration is used by the Prisma middleware and migration scripts.
 *
 * Addresses: DATA-003 - PII fields not encrypted at application level
 */

export interface PIIFieldConfig {
  /**
   * The model name (as defined in Prisma schema)
   */
  model: string;

  /**
   * The field name
   */
  field: string;

  /**
   * Whether this field needs to be searchable (uses deterministic encryption)
   */
  searchable: boolean;

  /**
   * The type of PII data
   */
  piiType: PIIType;

  /**
   * Whether to create a search hash column for this field
   */
  createSearchHash?: boolean;
}

export type PIIType =
  | 'email'
  | 'phone'
  | 'name'
  | 'address'
  | 'ssn'
  | 'license'
  | 'dob'
  | 'financial'
  | 'identification'
  | 'ip_address'
  | 'biometric';

/**
 * Complete list of PII fields across all models
 *
 * Based on analysis of:
 * - user-service/prisma/schema.prisma
 * - driver-service/prisma/schema.prisma
 * - auth-service/prisma/schema.prisma
 * - payment-service/prisma/schema.prisma
 */
export const PII_FIELDS: PIIFieldConfig[] = [
  // ==========================================
  // User Service - User Model
  // ==========================================
  {
    model: 'User',
    field: 'email',
    searchable: true,
    piiType: 'email',
    createSearchHash: true,
  },
  {
    model: 'User',
    field: 'phone',
    searchable: true,
    piiType: 'phone',
    createSearchHash: true,
  },
  {
    model: 'User',
    field: 'firstName',
    searchable: false,
    piiType: 'name',
  },
  {
    model: 'User',
    field: 'lastName',
    searchable: false,
    piiType: 'name',
  },

  // ==========================================
  // User Service - Profile Model
  // ==========================================
  {
    model: 'Profile',
    field: 'dateOfBirth',
    searchable: false,
    piiType: 'dob',
  },
  {
    model: 'Profile',
    field: 'idDocumentUrl',
    searchable: false,
    piiType: 'identification',
  },

  // ==========================================
  // User Service - Address Model
  // ==========================================
  {
    model: 'Address',
    field: 'streetAddress',
    searchable: false,
    piiType: 'address',
  },
  {
    model: 'Address',
    field: 'apartment',
    searchable: false,
    piiType: 'address',
  },
  {
    model: 'Address',
    field: 'postalCode',
    searchable: false,
    piiType: 'address',
  },

  // ==========================================
  // User Service - Favorite Model
  // ==========================================
  {
    model: 'Favorite',
    field: 'address',
    searchable: false,
    piiType: 'address',
  },

  // ==========================================
  // User Service - Emergency Contact Model
  // ==========================================
  {
    model: 'EmergencyContact',
    field: 'name',
    searchable: false,
    piiType: 'name',
  },
  {
    model: 'EmergencyContact',
    field: 'phone',
    searchable: false,
    piiType: 'phone',
  },

  // ==========================================
  // Driver Service - Driver Model
  // ==========================================
  {
    model: 'Driver',
    field: 'first_name',
    searchable: false,
    piiType: 'name',
  },
  {
    model: 'Driver',
    field: 'last_name',
    searchable: false,
    piiType: 'name',
  },
  {
    model: 'Driver',
    field: 'email',
    searchable: true,
    piiType: 'email',
    createSearchHash: true,
  },
  {
    model: 'Driver',
    field: 'phone',
    searchable: true,
    piiType: 'phone',
    createSearchHash: true,
  },
  {
    model: 'Driver',
    field: 'date_of_birth',
    searchable: false,
    piiType: 'dob',
  },
  {
    model: 'Driver',
    field: 'license_number',
    searchable: true,
    piiType: 'license',
    createSearchHash: true,
  },

  // ==========================================
  // Driver Service - Vehicle Model
  // ==========================================
  {
    model: 'Vehicle',
    field: 'license_plate',
    searchable: true,
    piiType: 'identification',
    createSearchHash: true,
  },
  {
    model: 'Vehicle',
    field: 'insurance_number',
    searchable: false,
    piiType: 'financial',
  },

  // ==========================================
  // Auth Service - Session Model
  // ==========================================
  {
    model: 'Session',
    field: 'ipAddress',
    searchable: false,
    piiType: 'ip_address',
  },

  // ==========================================
  // Auth Service - OAuthProvider Model
  // ==========================================
  {
    model: 'OAuthProvider',
    field: 'providerEmail',
    searchable: false,
    piiType: 'email',
  },
  {
    model: 'OAuthProvider',
    field: 'accessToken',
    searchable: false,
    piiType: 'identification',
  },
  {
    model: 'OAuthProvider',
    field: 'refreshToken',
    searchable: false,
    piiType: 'identification',
  },

  // ==========================================
  // Auth Service - PasswordReset Model
  // ==========================================
  {
    model: 'PasswordReset',
    field: 'email',
    searchable: false,
    piiType: 'email',
  },
  {
    model: 'PasswordReset',
    field: 'ipAddress',
    searchable: false,
    piiType: 'ip_address',
  },

  // ==========================================
  // Auth Service - OTPCode Model
  // ==========================================
  {
    model: 'OTPCode',
    field: 'phone',
    searchable: true,
    piiType: 'phone',
    createSearchHash: true,
  },
  {
    model: 'OTPCode',
    field: 'ipAddress',
    searchable: false,
    piiType: 'ip_address',
  },

  // ==========================================
  // Auth Service - LoginAttempt Model
  // ==========================================
  {
    model: 'LoginAttempt',
    field: 'identifier',
    searchable: true,
    piiType: 'email', // Could be email or phone
    createSearchHash: true,
  },
  {
    model: 'LoginAttempt',
    field: 'ipAddress',
    searchable: true,
    piiType: 'ip_address',
    createSearchHash: true,
  },

  // ==========================================
  // Auth Service - AccountLockout Model
  // ==========================================
  {
    model: 'AccountLockout',
    field: 'identifier',
    searchable: true,
    piiType: 'email',
    createSearchHash: true,
  },

  // ==========================================
  // Payment Service - PaymentMethod Model
  // ==========================================
  {
    model: 'PaymentMethod',
    field: 'billing_name',
    searchable: false,
    piiType: 'name',
  },
  {
    model: 'PaymentMethod',
    field: 'billing_email',
    searchable: false,
    piiType: 'email',
  },
  {
    model: 'PaymentMethod',
    field: 'provider_token',
    searchable: false,
    piiType: 'financial',
  },
  {
    model: 'PaymentMethod',
    field: 'provider_customer_id',
    searchable: false,
    piiType: 'financial',
  },

  // ==========================================
  // Payment Service - Transaction Model
  // ==========================================
  {
    model: 'Transaction',
    field: 'ip_address',
    searchable: false,
    piiType: 'ip_address',
  },

  // ==========================================
  // Payment Service - Payout Model
  // ==========================================
  {
    model: 'Payout',
    field: 'account_name',
    searchable: false,
    piiType: 'name',
  },
];

/**
 * Searchable PII fields that require deterministic encryption
 */
export const SEARCHABLE_PII_FIELDS = PII_FIELDS.filter((f) => f.searchable);

/**
 * Get PII fields for a specific model
 */
export function getPIIFieldsForModel(modelName: string): PIIFieldConfig[] {
  return PII_FIELDS.filter((f) => f.model === modelName);
}

/**
 * Check if a field is a PII field
 */
export function isPIIField(modelName: string, fieldName: string): boolean {
  return PII_FIELDS.some((f) => f.model === modelName && f.field === fieldName);
}

/**
 * Get field configuration
 */
export function getFieldConfig(
  modelName: string,
  fieldName: string,
): PIIFieldConfig | undefined {
  return PII_FIELDS.find((f) => f.model === modelName && f.field === fieldName);
}

/**
 * Get all models that have PII fields
 */
export function getModelsWithPII(): string[] {
  return [...new Set(PII_FIELDS.map((f) => f.model))];
}

/**
 * Get fields that need search hash columns
 */
export function getFieldsNeedingSearchHash(): PIIFieldConfig[] {
  return PII_FIELDS.filter((f) => f.createSearchHash);
}
