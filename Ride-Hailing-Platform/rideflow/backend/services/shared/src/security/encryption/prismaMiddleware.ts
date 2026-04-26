/**
 * Prisma Middleware for Transparent Field Encryption
 *
 * This middleware automatically encrypts PII fields before saving to database
 * and decrypts them when reading from database.
 *
 * Addresses: DATA-003 - PII fields not encrypted at application level
 */

import { FieldEncryptionService, createEncryptionService } from './fieldEncryption';
import { getPIIFieldsForModel, getFieldConfig, PIIFieldConfig } from './piiFields';

export interface PrismaEncryptionMiddlewareOptions {
  /**
   * Custom encryption service (optional - will create from env if not provided)
   */
  encryptionService?: FieldEncryptionService;

  /**
   * Models to exclude from encryption
   */
  excludeModels?: string[];

  /**
   * Enable debug logging
   */
  debug?: boolean;

  /**
   * Custom logger function
   */
  logger?: (message: string, data?: any) => void;
}

type PrismaAction =
  | 'findUnique'
  | 'findUniqueOrThrow'
  | 'findFirst'
  | 'findFirstOrThrow'
  | 'findMany'
  | 'create'
  | 'createMany'
  | 'update'
  | 'updateMany'
  | 'upsert'
  | 'delete'
  | 'deleteMany'
  | 'aggregate'
  | 'groupBy'
  | 'count';

interface PrismaMiddlewareParams {
  model?: string;
  action: PrismaAction;
  args: any;
  dataPath: string[];
  runInTransaction: boolean;
}

type PrismaMiddlewareNext = (params: PrismaMiddlewareParams) => Promise<any>;

/**
 * Creates Prisma middleware for transparent PII encryption
 *
 * Usage:
 * ```typescript
 * import { PrismaClient } from '@prisma/client';
 * import { createPrismaEncryptionMiddleware } from '@rideflow/shared/security/encryption';
 *
 * const prisma = new PrismaClient();
 * prisma.$use(createPrismaEncryptionMiddleware());
 * ```
 */
export function createPrismaEncryptionMiddleware(
  options: PrismaEncryptionMiddlewareOptions = {},
): (params: PrismaMiddlewareParams, next: PrismaMiddlewareNext) => Promise<any> {
  const {
    excludeModels = [],
    debug = false,
    logger = console.log,
  } = options;

  // Lazy initialization of encryption service
  let encryptionService: FieldEncryptionService | null = null;

  const getEncryptionService = (): FieldEncryptionService => {
    if (!encryptionService) {
      encryptionService = options.encryptionService || createEncryptionService({
        enableDeterministicEncryption: true,
      });
    }
    return encryptionService;
  };

  const log = (message: string, data?: any) => {
    if (debug) {
      logger(`[PII-Encryption] ${message}`, data);
    }
  };

  return async (
    params: PrismaMiddlewareParams,
    next: PrismaMiddlewareNext,
  ): Promise<any> => {
    const { model, action, args } = params;

    // Skip if no model or model is excluded
    if (!model || excludeModels.includes(model)) {
      return next(params);
    }

    // Get PII fields for this model
    const piiFields = getPIIFieldsForModel(model);

    // Skip if model has no PII fields
    if (piiFields.length === 0) {
      return next(params);
    }

    const service = getEncryptionService();

    // Handle write operations - encrypt before saving
    if (['create', 'update', 'upsert', 'createMany', 'updateMany'].includes(action)) {
      log(`Encrypting fields for ${model}.${action}`);
      params.args = encryptArgs(args, action, piiFields, service, log);
    }

    // Handle queries with encrypted fields - transform search conditions
    if (['findUnique', 'findFirst', 'findMany', 'findUniqueOrThrow', 'findFirstOrThrow', 'update', 'updateMany', 'delete', 'deleteMany', 'upsert'].includes(action)) {
      if (args?.where) {
        log(`Transforming where clause for ${model}.${action}`);
        params.args.where = transformWhereClause(args.where, piiFields, service, log);
      }
    }

    // Execute the query
    const result = await next(params);

    // Handle read operations - decrypt after reading
    if (result && ['findUnique', 'findFirst', 'findMany', 'findUniqueOrThrow', 'findFirstOrThrow', 'create', 'update', 'upsert'].includes(action)) {
      log(`Decrypting fields for ${model}.${action}`);
      return decryptResult(result, piiFields, service, log);
    }

    return result;
  };
}

/**
 * Encrypt fields in args for write operations
 */
function encryptArgs(
  args: any,
  action: string,
  piiFields: PIIFieldConfig[],
  service: FieldEncryptionService,
  log: (message: string, data?: any) => void,
): any {
  if (!args) return args;

  const encryptedArgs = { ...args };

  // Handle 'data' field for create/update
  if (encryptedArgs.data) {
    if (Array.isArray(encryptedArgs.data)) {
      // createMany
      encryptedArgs.data = encryptedArgs.data.map((item: any) =>
        encryptObject(item, piiFields, service, log),
      );
    } else {
      encryptedArgs.data = encryptObject(encryptedArgs.data, piiFields, service, log);
    }
  }

  // Handle 'create' and 'update' in upsert
  if (encryptedArgs.create) {
    encryptedArgs.create = encryptObject(encryptedArgs.create, piiFields, service, log);
  }
  if (encryptedArgs.update) {
    encryptedArgs.update = encryptObject(encryptedArgs.update, piiFields, service, log);
  }

  return encryptedArgs;
}

/**
 * Encrypt fields in a data object
 */
function encryptObject(
  data: any,
  piiFields: PIIFieldConfig[],
  service: FieldEncryptionService,
  log: (message: string, data?: any) => void,
): any {
  if (!data || typeof data !== 'object') return data;

  const result = { ...data };

  for (const field of piiFields) {
    if (field.field in result && result[field.field] !== null && result[field.field] !== undefined) {
      const value = result[field.field];

      // Handle Prisma's set operation
      const actualValue = typeof value === 'object' && 'set' in value ? value.set : value;

      if (typeof actualValue === 'string') {
        log(`Encrypting field: ${field.field}`);

        // Use deterministic encryption for searchable fields
        const encrypted = field.searchable
          ? service.encryptDeterministic(actualValue)
          : service.encrypt(actualValue);

        // If it was a 'set' operation, wrap it back
        if (typeof value === 'object' && 'set' in value) {
          result[field.field] = { set: encrypted };
        } else {
          result[field.field] = encrypted;
        }

        // Create search hash if configured
        if (field.createSearchHash) {
          const hashFieldName = `${field.field}Hash`;
          result[hashFieldName] = service.createSearchHash(actualValue);
          log(`Created search hash for: ${field.field}`);
        }
      }
    }
  }

  return result;
}

/**
 * Transform where clause for searching encrypted fields
 */
function transformWhereClause(
  where: any,
  piiFields: PIIFieldConfig[],
  service: FieldEncryptionService,
  log: (message: string, data?: any) => void,
): any {
  if (!where || typeof where !== 'object') return where;

  const result = { ...where };

  // Handle AND/OR/NOT
  if (result.AND) {
    result.AND = Array.isArray(result.AND)
      ? result.AND.map((w: any) => transformWhereClause(w, piiFields, service, log))
      : transformWhereClause(result.AND, piiFields, service, log);
  }
  if (result.OR) {
    result.OR = result.OR.map((w: any) => transformWhereClause(w, piiFields, service, log));
  }
  if (result.NOT) {
    result.NOT = Array.isArray(result.NOT)
      ? result.NOT.map((w: any) => transformWhereClause(w, piiFields, service, log))
      : transformWhereClause(result.NOT, piiFields, service, log);
  }

  // Transform encrypted field conditions
  for (const field of piiFields) {
    if (field.field in result) {
      const condition = result[field.field];

      if (!field.searchable) {
        // Non-searchable fields can only be searched via hash
        if (field.createSearchHash) {
          log(`Transforming non-searchable field to hash search: ${field.field}`);
          const value = typeof condition === 'object' ? condition.equals : condition;
          if (typeof value === 'string') {
            result[`${field.field}Hash`] = service.createSearchHash(value);
            delete result[field.field];
          }
        } else {
          log(`Warning: Searching on non-searchable encrypted field: ${field.field}`);
        }
        continue;
      }

      // Handle different condition types for searchable fields
      if (typeof condition === 'string') {
        // Direct equality
        log(`Encrypting search value for: ${field.field}`);
        result[field.field] = service.encryptDeterministic(condition);
      } else if (typeof condition === 'object' && condition !== null) {
        // Complex conditions
        const transformedCondition: any = {};

        if ('equals' in condition && typeof condition.equals === 'string') {
          transformedCondition.equals = service.encryptDeterministic(condition.equals);
        }
        if ('not' in condition && typeof condition.not === 'string') {
          transformedCondition.not = service.encryptDeterministic(condition.not);
        }
        if ('in' in condition && Array.isArray(condition.in)) {
          transformedCondition.in = condition.in.map((v: string) =>
            service.encryptDeterministic(v),
          );
        }
        if ('notIn' in condition && Array.isArray(condition.notIn)) {
          transformedCondition.notIn = condition.notIn.map((v: string) =>
            service.encryptDeterministic(v),
          );
        }

        // These operations are not supported on encrypted fields
        if ('contains' in condition || 'startsWith' in condition || 'endsWith' in condition) {
          log(`Warning: Pattern matching not supported on encrypted field: ${field.field}. Use search hash instead.`);
          // If search hash is available, use it for equality checks only
          if (field.createSearchHash && 'equals' in condition) {
            result[`${field.field}Hash`] = service.createSearchHash(condition.equals);
            delete result[field.field];
            continue;
          }
        }

        if (Object.keys(transformedCondition).length > 0) {
          result[field.field] = transformedCondition;
        }
      }
    }
  }

  return result;
}

/**
 * Decrypt fields in query result
 */
function decryptResult(
  result: any,
  piiFields: PIIFieldConfig[],
  service: FieldEncryptionService,
  log: (message: string, data?: any) => void,
): any {
  if (result === null || result === undefined) return result;

  if (Array.isArray(result)) {
    return result.map((item) => decryptResult(item, piiFields, service, log));
  }

  if (typeof result !== 'object') return result;

  const decrypted = { ...result };

  for (const field of piiFields) {
    if (field.field in decrypted && decrypted[field.field] !== null) {
      const value = decrypted[field.field];
      if (typeof value === 'string') {
        try {
          log(`Decrypting field: ${field.field}`);
          decrypted[field.field] = service.decrypt(value);
        } catch (error) {
          log(`Failed to decrypt field ${field.field}: ${error}`);
          // Keep the encrypted value if decryption fails
        }
      }
    }
  }

  // Handle nested relations
  for (const key of Object.keys(decrypted)) {
    const value = decrypted[key];
    if (value !== null && typeof value === 'object') {
      // Check if this is a relation by looking for model name patterns
      const nestedPiiFields = getPIIFieldsForModel(capitalizeFirst(key));
      if (nestedPiiFields.length > 0) {
        decrypted[key] = decryptResult(value, nestedPiiFields, service, log);
      }
    }
  }

  return decrypted;
}

/**
 * Helper to capitalize first letter
 */
function capitalizeFirst(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Type-safe decorator for encrypted fields (for use in DTOs/classes)
 */
export function Encrypted(options?: { searchable?: boolean }): PropertyDecorator {
  return (target: Object, propertyKey: string | symbol) => {
    // Store metadata for the field
    const existingFields = Reflect.getMetadata('encrypted:fields', target.constructor) || [];
    Reflect.defineMetadata(
      'encrypted:fields',
      [...existingFields, { field: propertyKey, searchable: options?.searchable }],
      target.constructor,
    );
  };
}

/**
 * Get encrypted fields from a class decorated with @Encrypted
 */
export function getEncryptedFields(target: any): Array<{ field: string; searchable: boolean }> {
  return Reflect.getMetadata('encrypted:fields', target) || [];
}
