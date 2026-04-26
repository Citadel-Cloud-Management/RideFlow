/**
 * Migration Script: Encrypt Existing PII Data
 *
 * This script encrypts all existing PII data in the database.
 * It should be run as a one-time migration after deploying the encryption feature.
 *
 * Usage:
 *   npx ts-node encryptExistingData.ts --service=user-service --dry-run
 *   npx ts-node encryptExistingData.ts --service=user-service
 *   npx ts-node encryptExistingData.ts --all
 *
 * Addresses: DATA-003 - PII fields not encrypted at application level
 */

import { PrismaClient } from '@prisma/client';
import {
  FieldEncryptionService,
  createEncryptionService,
} from '../fieldEncryption';
import {
  PII_FIELDS,
  PIIFieldConfig,
  getPIIFieldsForModel,
  getModelsWithPII,
} from '../piiFields';

interface MigrationOptions {
  /**
   * Service name (for logging)
   */
  serviceName: string;

  /**
   * Prisma client instance
   */
  prisma: PrismaClient;

  /**
   * Batch size for processing records
   */
  batchSize?: number;

  /**
   * Dry run - don't actually update records
   */
  dryRun?: boolean;

  /**
   * Models to process (empty = all models with PII fields)
   */
  models?: string[];

  /**
   * Custom encryption service
   */
  encryptionService?: FieldEncryptionService;

  /**
   * Progress callback
   */
  onProgress?: (model: string, processed: number, total: number) => void;

  /**
   * Error callback
   */
  onError?: (model: string, recordId: string, error: Error) => void;
}

interface MigrationResult {
  model: string;
  totalRecords: number;
  encryptedRecords: number;
  skippedRecords: number;
  errorRecords: number;
  errors: Array<{ id: string; error: string }>;
}

interface MigrationSummary {
  serviceName: string;
  startTime: Date;
  endTime: Date;
  durationMs: number;
  dryRun: boolean;
  results: MigrationResult[];
  totalRecords: number;
  totalEncrypted: number;
  totalSkipped: number;
  totalErrors: number;
}

/**
 * Check if a value appears to be already encrypted
 * Encrypted values are base64 and start with version byte
 */
function isAlreadyEncrypted(value: string | null | undefined): boolean {
  if (!value || typeof value !== 'string') return false;

  try {
    const decoded = Buffer.from(value, 'base64');
    // Check for encryption version bytes
    return decoded.length > 0 && (decoded[0] === 0x01 || decoded[0] === 0x02);
  } catch {
    return false;
  }
}

/**
 * Run migration for a single model
 */
async function migrateModel(
  prisma: PrismaClient,
  modelName: string,
  piiFields: PIIFieldConfig[],
  encryptionService: FieldEncryptionService,
  options: MigrationOptions,
): Promise<MigrationResult> {
  const result: MigrationResult = {
    model: modelName,
    totalRecords: 0,
    encryptedRecords: 0,
    skippedRecords: 0,
    errorRecords: 0,
    errors: [],
  };

  const batchSize = options.batchSize || 100;

  // Get the model from Prisma client (convert to camelCase for Prisma model access)
  const modelKey = modelName.charAt(0).toLowerCase() + modelName.slice(1);
  const model = (prisma as any)[modelKey];

  if (!model) {
    console.warn(`Model ${modelName} not found in Prisma client, skipping...`);
    return result;
  }

  try {
    // Count total records
    result.totalRecords = await model.count();
    console.log(`Processing ${modelName}: ${result.totalRecords} records`);

    if (result.totalRecords === 0) {
      return result;
    }

    let cursor: string | undefined;
    let processed = 0;

    while (true) {
      // Fetch batch of records
      const records = await model.findMany({
        take: batchSize,
        skip: cursor ? 1 : 0,
        cursor: cursor ? { id: cursor } : undefined,
        orderBy: { id: 'asc' },
      });

      if (records.length === 0) break;

      for (const record of records) {
        try {
          const updateData: Record<string, any> = {};
          let needsUpdate = false;

          for (const field of piiFields) {
            const value = record[field.field];

            // Skip null/undefined values
            if (value === null || value === undefined) continue;

            // Skip already encrypted values
            if (isAlreadyEncrypted(value)) {
              result.skippedRecords++;
              continue;
            }

            // Encrypt the value
            const encrypted = field.searchable
              ? encryptionService.encryptDeterministic(value)
              : encryptionService.encrypt(value);

            if (encrypted) {
              updateData[field.field] = encrypted;
              needsUpdate = true;

              // Create search hash if configured
              if (field.createSearchHash) {
                updateData[`${field.field}Hash`] = encryptionService.createSearchHash(value);
              }
            }
          }

          if (needsUpdate && !options.dryRun) {
            await model.update({
              where: { id: record.id },
              data: updateData,
            });
          }

          if (needsUpdate) {
            result.encryptedRecords++;
          }

          processed++;

          if (options.onProgress) {
            options.onProgress(modelName, processed, result.totalRecords);
          }
        } catch (error) {
          result.errorRecords++;
          const errorMessage = error instanceof Error ? error.message : String(error);
          result.errors.push({ id: record.id, error: errorMessage });

          if (options.onError) {
            options.onError(modelName, record.id, error as Error);
          }
        }
      }

      cursor = records[records.length - 1].id;

      // Log progress every 1000 records
      if (processed % 1000 === 0) {
        console.log(`  ${modelName}: ${processed}/${result.totalRecords} records processed`);
      }
    }
  } catch (error) {
    console.error(`Error processing model ${modelName}:`, error);
    throw error;
  }

  return result;
}

/**
 * Run the full migration
 */
export async function runEncryptionMigration(
  options: MigrationOptions,
): Promise<MigrationSummary> {
  const startTime = new Date();
  console.log(`\n${'='.repeat(60)}`);
  console.log(`PII Encryption Migration - ${options.serviceName}`);
  console.log(`Started: ${startTime.toISOString()}`);
  console.log(`Dry Run: ${options.dryRun}`);
  console.log(`${'='.repeat(60)}\n`);

  const encryptionService =
    options.encryptionService ||
    createEncryptionService({ enableDeterministicEncryption: true });

  const modelsToProcess = options.models || getModelsWithPII();
  const results: MigrationResult[] = [];

  for (const modelName of modelsToProcess) {
    const piiFields = getPIIFieldsForModel(modelName);

    if (piiFields.length === 0) {
      console.log(`Skipping ${modelName}: no PII fields`);
      continue;
    }

    console.log(`\nMigrating ${modelName}...`);
    console.log(`  PII fields: ${piiFields.map((f) => f.field).join(', ')}`);

    try {
      const result = await migrateModel(
        options.prisma,
        modelName,
        piiFields,
        encryptionService,
        options,
      );
      results.push(result);

      console.log(`  Completed: ${result.encryptedRecords} encrypted, ${result.skippedRecords} skipped, ${result.errorRecords} errors`);
    } catch (error) {
      console.error(`  Failed: ${error}`);
      results.push({
        model: modelName,
        totalRecords: 0,
        encryptedRecords: 0,
        skippedRecords: 0,
        errorRecords: 1,
        errors: [{ id: 'N/A', error: String(error) }],
      });
    }
  }

  const endTime = new Date();
  const summary: MigrationSummary = {
    serviceName: options.serviceName,
    startTime,
    endTime,
    durationMs: endTime.getTime() - startTime.getTime(),
    dryRun: options.dryRun || false,
    results,
    totalRecords: results.reduce((sum, r) => sum + r.totalRecords, 0),
    totalEncrypted: results.reduce((sum, r) => sum + r.encryptedRecords, 0),
    totalSkipped: results.reduce((sum, r) => sum + r.skippedRecords, 0),
    totalErrors: results.reduce((sum, r) => sum + r.errorRecords, 0),
  };

  console.log(`\n${'='.repeat(60)}`);
  console.log(`Migration Summary`);
  console.log(`${'='.repeat(60)}`);
  console.log(`Duration: ${summary.durationMs}ms`);
  console.log(`Total Records: ${summary.totalRecords}`);
  console.log(`Encrypted: ${summary.totalEncrypted}`);
  console.log(`Skipped (already encrypted): ${summary.totalSkipped}`);
  console.log(`Errors: ${summary.totalErrors}`);

  if (summary.totalErrors > 0) {
    console.log(`\nErrors by model:`);
    for (const result of results) {
      if (result.errors.length > 0) {
        console.log(`  ${result.model}: ${result.errors.length} errors`);
        for (const error of result.errors.slice(0, 5)) {
          console.log(`    - ${error.id}: ${error.error}`);
        }
        if (result.errors.length > 5) {
          console.log(`    ... and ${result.errors.length - 5} more`);
        }
      }
    }
  }

  console.log(`${'='.repeat(60)}\n`);

  return summary;
}

/**
 * Verify that encryption is working correctly
 */
export async function verifyEncryption(
  prisma: PrismaClient,
  modelName: string,
  sampleSize: number = 10,
): Promise<{ success: boolean; message: string }> {
  const encryptionService = createEncryptionService({
    enableDeterministicEncryption: true,
  });

  const piiFields = getPIIFieldsForModel(modelName);

  if (piiFields.length === 0) {
    return { success: true, message: `No PII fields in ${modelName}` };
  }

  const modelKey = modelName.charAt(0).toLowerCase() + modelName.slice(1);
  const model = (prisma as any)[modelKey];

  if (!model) {
    return { success: false, message: `Model ${modelName} not found` };
  }

  const records = await model.findMany({ take: sampleSize });

  for (const record of records) {
    for (const field of piiFields) {
      const value = record[field.field];

      if (value === null || value === undefined) continue;

      // Check if value is encrypted
      if (!isAlreadyEncrypted(value)) {
        return {
          success: false,
          message: `Field ${field.field} in record ${record.id} is not encrypted`,
        };
      }

      // Try to decrypt
      try {
        const decrypted = encryptionService.decrypt(value);
        if (decrypted === null) {
          return {
            success: false,
            message: `Failed to decrypt ${field.field} in record ${record.id}`,
          };
        }
      } catch (error) {
        return {
          success: false,
          message: `Decryption error for ${field.field} in record ${record.id}: ${error}`,
        };
      }
    }
  }

  return {
    success: true,
    message: `Verified ${records.length} records in ${modelName}`,
  };
}

// CLI runner
if (require.main === module) {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const serviceArg = args.find((a) => a.startsWith('--service='));
  const allServices = args.includes('--all');

  if (!serviceArg && !allServices) {
    console.log('Usage:');
    console.log('  npx ts-node encryptExistingData.ts --service=user-service [--dry-run]');
    console.log('  npx ts-node encryptExistingData.ts --all [--dry-run]');
    process.exit(1);
  }

  const serviceName = serviceArg?.split('=')[1] || 'all-services';

  console.log('This script should be run from within each service directory.');
  console.log('Please import and call runEncryptionMigration() from your service code.');
  console.log('\nExample:');
  console.log(`
import { PrismaClient } from '@prisma/client';
import { runEncryptionMigration } from '@rideflow/shared/security/encryption/migrations/encryptExistingData';

const prisma = new PrismaClient();

async function main() {
  await runEncryptionMigration({
    serviceName: '${serviceName}',
    prisma,
    dryRun: ${dryRun},
    batchSize: 100,
  });
}

main().finally(() => prisma.$disconnect());
`);
}
