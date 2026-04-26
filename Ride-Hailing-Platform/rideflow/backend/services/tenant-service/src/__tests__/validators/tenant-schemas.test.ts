import { describe, it, expect } from 'vitest';
import {
  createTenantSchema,
  updateTenantSchema,
  createApiKeySchema,
  inviteMemberSchema,
} from '../../validators/tenant-schemas';

describe('createTenantSchema', () => {
  it('validates valid input', () => {
    const input = {
      name: 'Acme Rides',
      slug: 'acme-rides',
      plan: 'GROWTH',
    };

    const result = createTenantSchema.safeParse(input);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.name).toBe('Acme Rides');
      expect(result.data.slug).toBe('acme-rides');
      expect(result.data.plan).toBe('GROWTH');
    }
  });

  it('accepts input without optional plan and defaults to STARTER', () => {
    const input = { name: 'Acme Rides', slug: 'acme-rides' };

    const result = createTenantSchema.safeParse(input);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.plan).toBe('STARTER');
    }
  });

  it('rejects slug with uppercase characters', () => {
    const input = { name: 'Acme Rides', slug: 'Acme-Rides' };

    const result = createTenantSchema.safeParse(input);

    expect(result.success).toBe(false);
  });

  it('rejects slug with special characters', () => {
    const input = { name: 'Acme Rides', slug: 'acme_rides!' };

    const result = createTenantSchema.safeParse(input);

    expect(result.success).toBe(false);
  });

  it('rejects slug with underscores', () => {
    const input = { name: 'Acme Rides', slug: 'acme_rides' };

    const result = createTenantSchema.safeParse(input);

    expect(result.success).toBe(false);
  });

  it('rejects name shorter than 2 characters', () => {
    const input = { name: 'A', slug: 'acme-rides' };

    const result = createTenantSchema.safeParse(input);

    expect(result.success).toBe(false);
  });

  it('accepts valid settings object', () => {
    const input = {
      name: 'Acme Rides',
      slug: 'acme-rides',
      settings: {
        brandName: 'Acme',
        brandColor: '#ff5500',
        supportEmail: 'support@acme.com',
        timezone: 'America/New_York',
        currency: 'USD',
      },
    };

    const result = createTenantSchema.safeParse(input);

    expect(result.success).toBe(true);
  });

  it('rejects invalid brandColor hex format in settings', () => {
    const input = {
      name: 'Acme Rides',
      slug: 'acme-rides',
      settings: { brandColor: 'red' },
    };

    const result = createTenantSchema.safeParse(input);

    expect(result.success).toBe(false);
  });

  it('accepts valid slug with hyphens', () => {
    const input = { name: 'My Company', slug: 'my-great-company' };

    const result = createTenantSchema.safeParse(input);

    expect(result.success).toBe(true);
  });

  it('rejects slug starting with hyphen', () => {
    const input = { name: 'Acme', slug: '-acme' };

    const result = createTenantSchema.safeParse(input);

    expect(result.success).toBe(false);
  });
});

describe('updateTenantSchema', () => {
  it('accepts all fields as optional', () => {
    const result = updateTenantSchema.safeParse({});

    expect(result.success).toBe(true);
  });

  it('validates name when provided', () => {
    const result = updateTenantSchema.safeParse({ name: 'Updated Name' });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.name).toBe('Updated Name');
    }
  });

  it('validates brandColor hex format', () => {
    const valid = updateTenantSchema.safeParse({
      settings: { brandColor: '#aabbcc' },
    });
    expect(valid.success).toBe(true);

    const invalid = updateTenantSchema.safeParse({
      settings: { brandColor: 'notahex' },
    });
    expect(invalid.success).toBe(false);
  });

  it('validates brandColor rejects short hex', () => {
    const result = updateTenantSchema.safeParse({
      settings: { brandColor: '#abc' },
    });

    expect(result.success).toBe(false);
  });

  it('validates email format in settings', () => {
    const valid = updateTenantSchema.safeParse({
      settings: { supportEmail: 'test@example.com' },
    });
    expect(valid.success).toBe(true);

    const invalid = updateTenantSchema.safeParse({
      settings: { supportEmail: 'not-an-email' },
    });
    expect(invalid.success).toBe(false);
  });

  it('accepts featureFlags as record of booleans', () => {
    const result = updateTenantSchema.safeParse({
      featureFlags: { surgePricing: true, ridePooling: false },
    });

    expect(result.success).toBe(true);
  });

  it('rejects featureFlags with non-boolean values', () => {
    const result = updateTenantSchema.safeParse({
      featureFlags: { surgePricing: 'yes' },
    });

    expect(result.success).toBe(false);
  });

  it('validates maxDrivers range', () => {
    const valid = updateTenantSchema.safeParse({ maxDrivers: 50 });
    expect(valid.success).toBe(true);

    const tooLow = updateTenantSchema.safeParse({ maxDrivers: 0 });
    expect(tooLow.success).toBe(false);

    const tooHigh = updateTenantSchema.safeParse({ maxDrivers: 200000 });
    expect(tooHigh.success).toBe(false);
  });
});

describe('createApiKeySchema', () => {
  it('validates valid input', () => {
    const input = { name: 'Production Key', scopes: ['read', 'write'] };

    const result = createApiKeySchema.safeParse(input);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.name).toBe('Production Key');
      expect(result.data.scopes).toEqual(['read', 'write']);
    }
  });

  it('rejects empty name', () => {
    const result = createApiKeySchema.safeParse({ name: '' });

    expect(result.success).toBe(false);
  });

  it('defaults scopes to read when not provided', () => {
    const result = createApiKeySchema.safeParse({ name: 'My Key' });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.scopes).toEqual(['read']);
    }
  });

  it('accepts valid expiresAt date', () => {
    const result = createApiKeySchema.safeParse({
      name: 'Temp Key',
      expiresAt: '2027-01-01T00:00:00.000Z',
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.expiresAt).toBeInstanceOf(Date);
    }
  });

  it('rejects invalid scope values', () => {
    const result = createApiKeySchema.safeParse({
      name: 'Key',
      scopes: ['read', 'delete'],
    });

    expect(result.success).toBe(false);
  });
});

describe('inviteMemberSchema', () => {
  it('validates valid email and role', () => {
    const result = inviteMemberSchema.safeParse({
      email: 'john@example.com',
      role: 'ADMIN',
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.email).toBe('john@example.com');
      expect(result.data.role).toBe('ADMIN');
    }
  });

  it('rejects invalid email', () => {
    const result = inviteMemberSchema.safeParse({
      email: 'not-an-email',
    });

    expect(result.success).toBe(false);
  });

  it('defaults role to USER when not provided', () => {
    const result = inviteMemberSchema.safeParse({
      email: 'jane@example.com',
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.role).toBe('USER');
    }
  });

  it('rejects invalid role', () => {
    const result = inviteMemberSchema.safeParse({
      email: 'jane@example.com',
      role: 'SUPERUSER',
    });

    expect(result.success).toBe(false);
  });

  it('requires email field', () => {
    const result = inviteMemberSchema.safeParse({});

    expect(result.success).toBe(false);
  });
});
