import Redis from 'ioredis';
import pino from 'pino';

// --- Types ---

interface FlagState {
  readonly [flag: string]: boolean;
}

interface FlagUpdate {
  readonly flag: string;
  readonly enabled: boolean;
}

interface TenantFlagUpdate {
  readonly tenantId: string;
  readonly flag: string;
  readonly enabled: boolean;
}

// --- Constants ---

const GLOBAL_FLAGS_PREFIX = 'global:flags:' as const;
const TENANT_FLAGS_PREFIX = 'tenant:flags:' as const;
const GLOBAL_FLAGS_INDEX = 'global:flags:__index' as const;

// --- Service ---

export class FeatureFlagService {
  private readonly logger: pino.Logger;

  constructor(
    private readonly redis: Redis,
    logger: pino.Logger
  ) {
    this.logger = logger.child({ service: 'FeatureFlagService' });
  }

  async getFlags(): Promise<FlagState> {
    const flagNames = await this.redis.smembers(GLOBAL_FLAGS_INDEX);
    if (flagNames.length === 0) {
      return {};
    }

    const keys = flagNames.map((name) => `${GLOBAL_FLAGS_PREFIX}${name}`);
    const values = await this.redis.mget(...keys);

    const flags: Record<string, boolean> = {};
    flagNames.forEach((name, index) => {
      const raw = values[index];
      flags[name] = raw === 'true';
    });

    return flags;
  }

  async setFlag({ flag, enabled }: Readonly<FlagUpdate>): Promise<void> {
    const key = `${GLOBAL_FLAGS_PREFIX}${flag}`;
    await Promise.all([
      this.redis.set(key, String(enabled)),
      this.redis.sadd(GLOBAL_FLAGS_INDEX, flag),
    ]);

    this.logger.info({ flag, enabled }, 'Global feature flag updated');
  }

  async getFlagForTenant(tenantId: string, flag: string): Promise<boolean> {
    // Tenant override takes precedence over global default
    const tenantKey = `${TENANT_FLAGS_PREFIX}${tenantId}:${flag}`;
    const tenantOverride = await this.redis.get(tenantKey);

    if (tenantOverride !== null) {
      return tenantOverride === 'true';
    }

    // Fall back to global default
    const globalKey = `${GLOBAL_FLAGS_PREFIX}${flag}`;
    const globalValue = await this.redis.get(globalKey);

    return globalValue === 'true';
  }

  async setFlagForTenant({ tenantId, flag, enabled }: Readonly<TenantFlagUpdate>): Promise<void> {
    const key = `${TENANT_FLAGS_PREFIX}${tenantId}:${flag}`;
    await this.redis.set(key, String(enabled));

    this.logger.info({ tenantId, flag, enabled }, 'Tenant feature flag updated');
  }

  async deleteFlagForTenant(tenantId: string, flag: string): Promise<void> {
    const key = `${TENANT_FLAGS_PREFIX}${tenantId}:${flag}`;
    await this.redis.del(key);

    this.logger.info({ tenantId, flag }, 'Tenant feature flag override removed');
  }

  async getTenantFlags(tenantId: string): Promise<FlagState> {
    const globalFlags = await this.getFlags();
    const flagNames = Object.keys(globalFlags);

    if (flagNames.length === 0) {
      return {};
    }

    const tenantKeys = flagNames.map((name) => `${TENANT_FLAGS_PREFIX}${tenantId}:${name}`);
    const tenantValues = await this.redis.mget(...tenantKeys);

    const resolved: Record<string, boolean> = {};
    flagNames.forEach((name, index) => {
      const tenantOverride = tenantValues[index];
      resolved[name] = tenantOverride !== null
        ? tenantOverride === 'true'
        : globalFlags[name];
    });

    return resolved;
  }
}
