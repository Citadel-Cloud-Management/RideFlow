/**
 * Prisma Migration Generator for Search Hash Columns
 *
 * This script generates Prisma schema additions for search hash columns.
 * Run this to update your Prisma schema files before running migrations.
 *
 * Addresses: DATA-003 - PII fields not encrypted at application level
 */

import * as fs from 'fs';
import * as path from 'path';
import { getFieldsNeedingSearchHash, PIIFieldConfig } from '../piiFields';

interface SchemaUpdateConfig {
  servicePath: string;
  models: string[];
}

/**
 * Generate Prisma schema additions for search hash columns
 */
export function generateSearchHashSchemaAdditions(): string {
  const fields = getFieldsNeedingSearchHash();
  const additions: string[] = [];

  // Group by model
  const byModel = fields.reduce((acc, field) => {
    if (!acc[field.model]) {
      acc[field.model] = [];
    }
    acc[field.model].push(field);
    return acc;
  }, {} as Record<string, PIIFieldConfig[]>);

  additions.push('// ===========================================');
  additions.push('// Search Hash Columns for PII Fields');
  additions.push('// Add these fields to your Prisma schema');
  additions.push('// Addresses: DATA-003 - PII fields not encrypted');
  additions.push('// ===========================================');
  additions.push('');

  for (const [model, modelFields] of Object.entries(byModel)) {
    additions.push(`// ${model} model additions:`);
    additions.push(`model ${model} {`);
    additions.push('  // ... existing fields ...');
    additions.push('');
    additions.push('  // Search hash columns for encrypted PII fields');

    for (const field of modelFields) {
      const hashFieldName = `${field.field}Hash`;
      const columnName = toSnakeCase(hashFieldName);
      additions.push(`  ${hashFieldName}  String?  @map("${columnName}") // Hash of ${field.field} for lookups`);
    }

    additions.push('');
    additions.push('  // Add indexes for hash columns');
    for (const field of modelFields) {
      const hashFieldName = `${field.field}Hash`;
      additions.push(`  @@index([${hashFieldName}])`);
    }

    additions.push('}');
    additions.push('');
  }

  return additions.join('\n');
}

/**
 * Convert camelCase to snake_case
 */
function toSnakeCase(str: string): string {
  return str.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

/**
 * Generate the actual Prisma schema field definitions for a model
 */
export function generateModelFields(modelName: string): string[] {
  const fields = getFieldsNeedingSearchHash().filter((f) => f.model === modelName);
  const lines: string[] = [];

  for (const field of fields) {
    const hashFieldName = `${field.field}Hash`;
    const columnName = toSnakeCase(hashFieldName);
    lines.push(`  ${hashFieldName}  String?  @map("${columnName}")`);
  }

  return lines;
}

/**
 * Generate index definitions for a model
 */
export function generateModelIndexes(modelName: string): string[] {
  const fields = getFieldsNeedingSearchHash().filter((f) => f.model === modelName);
  const lines: string[] = [];

  for (const field of fields) {
    const hashFieldName = `${field.field}Hash`;
    lines.push(`  @@index([${hashFieldName}])`);
  }

  return lines;
}

/**
 * Apply schema updates to a Prisma schema file
 * This modifies the schema file in place
 */
export function applySchemaUpdates(schemaPath: string): {
  success: boolean;
  message: string;
  changes: string[];
} {
  const changes: string[] = [];

  try {
    let content = fs.readFileSync(schemaPath, 'utf-8');

    // Find all models in the schema
    const modelRegex = /model\s+(\w+)\s*\{/g;
    let match;
    const models: string[] = [];

    while ((match = modelRegex.exec(content)) !== null) {
      models.push(match[1]);
    }

    // Get fields that need search hashes
    const fieldsNeedingHash = getFieldsNeedingSearchHash();

    for (const modelName of models) {
      const modelFields = fieldsNeedingHash.filter((f) => f.model === modelName);

      if (modelFields.length === 0) continue;

      // Find the model in the schema
      const modelMatch = new RegExp(`(model\\s+${modelName}\\s*\\{[^}]*)(\\})`);
      const modelContent = content.match(modelMatch);

      if (!modelContent) continue;

      let modelBody = modelContent[1];

      // Check if hash fields already exist
      const existingFields = modelFields.filter((f) => {
        const hashFieldName = `${f.field}Hash`;
        return modelBody.includes(hashFieldName);
      });

      if (existingFields.length === modelFields.length) {
        // All hash fields already exist
        continue;
      }

      // Add missing hash fields
      const newFields: string[] = [];
      const newIndexes: string[] = [];

      for (const field of modelFields) {
        const hashFieldName = `${field.field}Hash`;
        if (!modelBody.includes(hashFieldName)) {
          const columnName = toSnakeCase(hashFieldName);
          newFields.push(`  ${hashFieldName}  String?  @map("${columnName}")`);
          newIndexes.push(`  @@index([${hashFieldName}])`);
          changes.push(`Added ${hashFieldName} to ${modelName}`);
        }
      }

      if (newFields.length > 0) {
        // Find the last field before @@map or closing brace
        const insertPoint = modelBody.lastIndexOf('@@') !== -1
          ? modelBody.lastIndexOf('@@')
          : modelBody.length;

        const beforeInsert = modelBody.substring(0, insertPoint).trimEnd();
        const afterInsert = modelBody.substring(insertPoint);

        modelBody = `${beforeInsert}\n\n  // Search hash columns for encrypted PII\n${newFields.join('\n')}\n\n${newIndexes.join('\n')}\n\n  ${afterInsert.trim()}`;

        content = content.replace(modelMatch, modelBody + modelContent[2]);
      }
    }

    if (changes.length > 0) {
      fs.writeFileSync(schemaPath, content);
      return {
        success: true,
        message: `Updated ${schemaPath} with ${changes.length} changes`,
        changes,
      };
    }

    return {
      success: true,
      message: 'No changes needed - all hash columns already exist',
      changes: [],
    };
  } catch (error) {
    return {
      success: false,
      message: `Error updating schema: ${error}`,
      changes,
    };
  }
}

// CLI usage
if (require.main === module) {
  const args = process.argv.slice(2);

  if (args.includes('--generate')) {
    console.log(generateSearchHashSchemaAdditions());
  } else if (args.includes('--apply') && args.length > 1) {
    const schemaPath = args[args.indexOf('--apply') + 1];
    const result = applySchemaUpdates(schemaPath);
    console.log(result.message);
    if (result.changes.length > 0) {
      console.log('Changes:');
      result.changes.forEach((c) => console.log(`  - ${c}`));
    }
  } else {
    console.log('Usage:');
    console.log('  --generate               Print schema additions');
    console.log('  --apply <schema.prisma>  Apply changes to schema file');
  }
}
