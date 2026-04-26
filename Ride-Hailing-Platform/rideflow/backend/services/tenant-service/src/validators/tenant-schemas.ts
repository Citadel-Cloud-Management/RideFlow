import { z } from 'zod';

const slugRegex = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export const createTenantSchema = z.object({
  name: z.string().min(2).max(100),
  slug: z.string().min(2).max(63).regex(slugRegex, 'Slug must be lowercase alphanumeric with hyphens'),
  plan: z.enum(['STARTER', 'GROWTH', 'ENTERPRISE']).optional().default('STARTER'),
  settings: z.object({
    brandName: z.string().max(100).optional(),
    brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    supportEmail: z.string().email().optional(),
    timezone: z.string().max(50).optional(),
    currency: z.string().length(3).optional(),
    locale: z.string().max(10).optional(),
  }).optional(),
});

export const updateTenantSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  settings: z.object({
    brandName: z.string().max(100).optional(),
    brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    logoUrl: z.string().url().optional(),
    supportEmail: z.string().email().optional(),
    timezone: z.string().max(50).optional(),
    currency: z.string().length(3).optional(),
    locale: z.string().max(10).optional(),
    customDomain: z.string().max(253).optional(),
  }).optional(),
  featureFlags: z.record(z.boolean()).optional(),
  maxDrivers: z.number().int().min(1).max(100000).optional(),
  maxRidesPerMonth: z.number().int().min(100).max(10000000).optional(),
});

export const createApiKeySchema = z.object({
  name: z.string().min(1).max(100),
  scopes: z.array(z.enum(['read', 'write', 'admin'])).optional().default(['read']),
  expiresAt: z.coerce.date().optional(),
});

export const updateMemberRoleSchema = z.object({
  role: z.enum(['ADMIN', 'USER', 'GUEST']),
});

export const inviteMemberSchema = z.object({
  email: z.string().email(),
  role: z.enum(['ADMIN', 'USER', 'GUEST']).optional().default('USER'),
});
