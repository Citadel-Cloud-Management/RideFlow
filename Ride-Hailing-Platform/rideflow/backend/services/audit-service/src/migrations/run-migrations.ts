/**
 * Migration runner for audit service database migrations
 *
 * This runner executes SQL migrations in order and tracks which migrations
 * have been applied to prevent duplicate execution.
 *
 * Usage:
 *   npx ts-node src/migrations/run-migrations.ts
 *
 * Environment variables required:
 *   DATABASE_URL - PostgreSQL connection string
 */

import { Client } from 'pg';
import * as fs from 'fs';
import * as path from 'path';
import dotenv from 'dotenv';

dotenv.config();

interface MigrationRecord {
  id: string;
  name: string;
  applied_at: Date;
  checksum: string;
}

class MigrationRunner {
  private client: Client;
  private migrationsPath: string;

  constructor() {
    if (!process.env.DATABASE_URL) {
      throw new Error('DATABASE_URL environment variable is required');
    }

    this.client = new Client({
      connectionString: process.env.DATABASE_URL,
    });

    this.migrationsPath = __dirname;
  }

  async run(): Promise<void> {
    try {
      await this.client.connect();
      console.log('Connected to database');

      await this.ensureMigrationsTable();

      const appliedMigrations = await this.getAppliedMigrations();
      const pendingMigrations = await this.getPendingMigrations(appliedMigrations);

      if (pendingMigrations.length === 0) {
        console.log('No pending migrations');
        return;
      }

      console.log(`Found ${pendingMigrations.length} pending migration(s)`);

      for (const migration of pendingMigrations) {
        await this.applyMigration(migration);
      }

      console.log('All migrations applied successfully');
    } catch (error) {
      console.error('Migration failed:', error);
      throw error;
    } finally {
      await this.client.end();
    }
  }

  private async ensureMigrationsTable(): Promise<void> {
    await this.client.query(`
      CREATE TABLE IF NOT EXISTS _audit_migrations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name VARCHAR(255) NOT NULL UNIQUE,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        checksum VARCHAR(64) NOT NULL,
        execution_time_ms INTEGER
      );

      COMMENT ON TABLE _audit_migrations IS
        'Tracks applied migrations for the audit service';
    `);
  }

  private async getAppliedMigrations(): Promise<Set<string>> {
    const result = await this.client.query<MigrationRecord>(
      'SELECT name FROM _audit_migrations ORDER BY name'
    );
    return new Set(result.rows.map((row) => row.name));
  }

  private async getPendingMigrations(applied: Set<string>): Promise<string[]> {
    const files = fs.readdirSync(this.migrationsPath);

    const sqlMigrations = files
      .filter((f) => f.endsWith('.sql'))
      .filter((f) => !applied.has(f))
      .sort();

    return sqlMigrations;
  }

  private async applyMigration(migrationName: string): Promise<void> {
    const filePath = path.join(this.migrationsPath, migrationName);
    const sql = fs.readFileSync(filePath, 'utf-8');
    const checksum = this.calculateChecksum(sql);

    console.log(`Applying migration: ${migrationName}`);

    const startTime = Date.now();

    try {
      await this.client.query('BEGIN');

      await this.client.query(sql);

      await this.client.query(
        `INSERT INTO _audit_migrations (name, checksum, execution_time_ms)
         VALUES ($1, $2, $3)`,
        [migrationName, checksum, Date.now() - startTime]
      );

      await this.client.query('COMMIT');

      console.log(`  Applied successfully (${Date.now() - startTime}ms)`);
    } catch (error) {
      await this.client.query('ROLLBACK');
      throw new Error(`Failed to apply migration ${migrationName}: ${error}`);
    }
  }

  private calculateChecksum(content: string): string {
    const crypto = require('crypto');
    return crypto.createHash('sha256').update(content).digest('hex');
  }
}

// Run migrations when executed directly
if (require.main === module) {
  const runner = new MigrationRunner();
  runner
    .run()
    .then(() => {
      console.log('Migration runner completed');
      process.exit(0);
    })
    .catch((error) => {
      console.error('Migration runner failed:', error);
      process.exit(1);
    });
}

export { MigrationRunner };
