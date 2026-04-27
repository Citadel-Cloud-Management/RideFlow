import axios from 'axios';
import Redis from 'ioredis';
import pino from 'pino';
import { config } from '../config';

// --- Types ---

interface MrrMetrics {
  readonly currentMrr: number;
  readonly previousMrr: number;
  readonly mrrGrowth: number;
  readonly projectedArr: number;
}

interface ChurnMetrics {
  readonly churnRate: number;
  readonly churnedTenants: number;
  readonly retainedTenants: number;
  readonly netRevenueRetention: number;
}

interface TenantHealth {
  readonly tenantId: string;
  readonly name: string;
  readonly healthScore: number;
  readonly riskLevel: 'low' | 'medium' | 'high' | 'critical';
  readonly lastActive: string;
}

interface PlatformOverview {
  readonly totalTenants: number;
  readonly activeTenants: number;
  readonly trialTenants: number;
  readonly totalRides: number;
  readonly totalRevenue: number;
  readonly avgRevenuePerTenant: number;
}

interface PlanRevenue {
  readonly count: number;
  readonly mrr: number;
}

interface RevenueByPlan {
  readonly starter: PlanRevenue;
  readonly growth: PlanRevenue;
  readonly enterprise: PlanRevenue;
}

interface TrialConversionFunnel {
  readonly signups: number;
  readonly emailVerified: number;
  readonly tenantCreated: number;
  readonly trialStarted: number;
  readonly converted: number;
  readonly conversionRate: number;
}

// --- Service ---

export class MetricsService {
  private readonly logger: pino.Logger;

  constructor(
    private readonly redis: Redis,
    logger: pino.Logger
  ) {
    this.logger = logger.child({ service: 'MetricsService' });
  }

  async getMrrMetrics(): Promise<MrrMetrics> {
    return this.cachedFetch<MrrMetrics>('metrics:mrr', async () => {
      const response = await axios.get(`${config.services.billing}/api/v1/analytics/mrr`, {
        timeout: 5000,
      });
      const { currentMrr = 0, previousMrr = 0 } = response.data?.data ?? {};
      const mrrGrowth = previousMrr > 0
        ? ((currentMrr - previousMrr) / previousMrr) * 100
        : 0;

      return {
        currentMrr,
        previousMrr,
        mrrGrowth: Math.round(mrrGrowth * 100) / 100,
        projectedArr: currentMrr * 12,
      };
    });
  }

  async getChurnMetrics(period: string = '30d'): Promise<ChurnMetrics> {
    return this.cachedFetch<ChurnMetrics>(`metrics:churn:${period}`, async () => {
      const response = await axios.get(`${config.services.billing}/api/v1/analytics/churn`, {
        params: { period },
        timeout: 5000,
      });
      const { churnedTenants = 0, totalTenants = 0, revenueRetained = 0, revenuePrevious = 0 } = response.data?.data ?? {};
      const retainedTenants = totalTenants - churnedTenants;
      const churnRate = totalTenants > 0
        ? (churnedTenants / totalTenants) * 100
        : 0;
      const netRevenueRetention = revenuePrevious > 0
        ? (revenueRetained / revenuePrevious) * 100
        : 100;

      return {
        churnRate: Math.round(churnRate * 100) / 100,
        churnedTenants,
        retainedTenants,
        netRevenueRetention: Math.round(netRevenueRetention * 100) / 100,
      };
    });
  }

  async getTenantHealthScores(): Promise<ReadonlyArray<TenantHealth>> {
    return this.cachedFetch<ReadonlyArray<TenantHealth>>('metrics:tenant-health', async () => {
      const [tenantsRes, usageRes] = await Promise.all([
        axios.get(`${config.services.tenant}/api/v1/tenants`, { timeout: 5000 }),
        axios.get(`${config.services.tenant}/api/v1/tenants/usage-summary`, { timeout: 5000 }),
      ]);

      const tenants: ReadonlyArray<{ id: string; name: string; lastActiveAt: string }> = tenantsRes.data?.data ?? [];
      const usageData: ReadonlyArray<{ tenantId: string; score: number }> = usageRes.data?.data ?? [];
      const usageMap = new Map<string, number>(
        usageData.map((u) => [u.tenantId, u.score])
      );

      return tenants.map((tenant) => {
        const healthScore = usageMap.get(tenant.id) ?? 0;
        return {
          tenantId: tenant.id,
          name: tenant.name,
          healthScore,
          riskLevel: computeRiskLevel(healthScore),
          lastActive: tenant.lastActiveAt,
        };
      });
    });
  }

  async getPlatformOverview(): Promise<PlatformOverview> {
    return this.cachedFetch<PlatformOverview>('metrics:overview', async () => {
      const [tenantsRes, billingRes, ridesRes] = await Promise.all([
        axios.get(`${config.services.tenant}/api/v1/tenants/stats`, { timeout: 5000 }),
        axios.get(`${config.services.billing}/api/v1/analytics/revenue`, { timeout: 5000 }),
        axios.get(`${config.services.ride}/api/v1/rides/stats`, { timeout: 5000 }).catch(() => ({ data: { data: { totalRides: 0 } } })),
      ]);

      const { totalTenants = 0, activeTenants = 0, trialTenants = 0 } = tenantsRes.data?.data ?? {};
      const { totalRevenue = 0 } = billingRes.data?.data ?? {};
      const { totalRides = 0 } = ridesRes.data?.data ?? {};

      return {
        totalTenants,
        activeTenants,
        trialTenants,
        totalRides,
        totalRevenue,
        avgRevenuePerTenant: activeTenants > 0
          ? Math.round((totalRevenue / activeTenants) * 100) / 100
          : 0,
      };
    });
  }

  async getRevenueByPlan(): Promise<RevenueByPlan> {
    return this.cachedFetch<RevenueByPlan>('metrics:revenue-by-plan', async () => {
      const response = await axios.get(`${config.services.billing}/api/v1/analytics/revenue-by-plan`, {
        timeout: 5000,
      });
      return response.data?.data ?? {
        starter: { count: 0, mrr: 0 },
        growth: { count: 0, mrr: 0 },
        enterprise: { count: 0, mrr: 0 },
      };
    });
  }

  async getTrialConversionFunnel(): Promise<TrialConversionFunnel> {
    return this.cachedFetch<TrialConversionFunnel>('metrics:conversion-funnel', async () => {
      const [authRes, tenantRes, billingRes] = await Promise.all([
        axios.get(`${config.services.auth}/api/v1/analytics/signups`, { timeout: 5000 }),
        axios.get(`${config.services.tenant}/api/v1/analytics/funnel`, { timeout: 5000 }),
        axios.get(`${config.services.billing}/api/v1/analytics/conversions`, { timeout: 5000 }),
      ]);

      const { signups = 0, emailVerified = 0 } = authRes.data?.data ?? {};
      const { tenantCreated = 0, trialStarted = 0 } = tenantRes.data?.data ?? {};
      const { converted = 0 } = billingRes.data?.data ?? {};

      return {
        signups,
        emailVerified,
        tenantCreated,
        trialStarted,
        converted,
        conversionRate: signups > 0
          ? Math.round((converted / signups) * 10000) / 100
          : 0,
      };
    });
  }

  // --- Cache helper ---

  private async cachedFetch<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
    try {
      const cached = await this.redis.get(key);
      if (cached) {
        this.logger.debug({ key }, 'Cache hit');
        return JSON.parse(cached) as T;
      }
    } catch (error) {
      this.logger.warn({ key, error }, 'Redis read failed, fetching fresh data');
    }

    let data: T;
    try {
      data = await fetcher();
    } catch (error) {
      this.logger.error({ key, error: error instanceof Error ? error.message : String(error) }, 'Fetcher failed');
      throw error;
    }

    try {
      await this.redis.setex(key, config.cache.metricsTtlSeconds, JSON.stringify(data));
    } catch (error) {
      this.logger.warn({ key, error }, 'Redis write failed');
    }

    return data;
  }
}

// --- Helpers ---

function computeRiskLevel(score: number): 'low' | 'medium' | 'high' | 'critical' {
  if (score >= 80) return 'low';
  if (score >= 60) return 'medium';
  if (score >= 30) return 'high';
  return 'critical';
}
