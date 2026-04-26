/**
 * Security Module
 *
 * Provides security utilities for the RideFlow platform including:
 * - Field-level encryption for PII data
 * - AWS KMS integration for key management
 * - Prisma middleware for transparent encryption
 *
 * Addresses: DATA-003 - PII fields not encrypted at application level
 */

export * from './encryption';
