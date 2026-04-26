import { Redis } from 'ioredis';
import pino from 'pino';
import { RuleConfig, RuleCondition, RuleAction } from '../types';

const logger = pino({ name: 'rule-engine' });

export class RuleEngine {
  private redis: Redis;
  private rules: Map<string, RuleConfig> = new Map();

  constructor(redis: Redis) {
    this.redis = redis;
  }

  async initialize(): Promise<void> {
    // Load rules from Redis or database
    await this.loadRules();
    logger.info(`Rule engine initialized with ${this.rules.size} rules`);
  }

  async loadRules(): Promise<void> {
    // Load default rules
    const defaultRules = this.getDefaultRules();
    defaultRules.forEach(rule => {
      this.rules.set(rule.ruleId, rule);
    });

    // Load custom rules from Redis
    const customRulesKeys = await this.redis.keys('rule:custom:*');
    for (const key of customRulesKeys) {
      const ruleData = await this.redis.get(key);
      if (ruleData) {
        const rule: RuleConfig = JSON.parse(ruleData);
        this.rules.set(rule.ruleId, rule);
      }
    }
  }

  async evaluate(event: any, eventType: string): Promise<{
    triggered: RuleConfig[];
    actions: RuleAction[];
  }> {
    const triggeredRules: RuleConfig[] = [];
    const actions: RuleAction[] = [];

    // Get rules sorted by priority
    const sortedRules = Array.from(this.rules.values())
      .filter(rule => rule.enabled)
      .sort((a, b) => b.priority - a.priority);

    for (const rule of sortedRules) {
      const matches = await this.evaluateRule(rule, event);

      if (matches) {
        triggeredRules.push(rule);
        actions.push(...rule.actions);

        logger.info({
          event: 'rule-triggered',
          ruleId: rule.ruleId,
          ruleName: rule.name,
          severity: rule.severity,
          eventType,
        });

        // Execute actions
        for (const action of rule.actions) {
          await this.executeAction(action, event, rule);
        }
      }
    }

    return { triggered: triggeredRules, actions };
  }

  private async evaluateRule(rule: RuleConfig, event: any): Promise<boolean> {
    // All conditions must be met (AND logic)
    for (const condition of rule.conditions) {
      const conditionMet = await this.evaluateCondition(condition, event);
      if (!conditionMet) {
        return false;
      }
    }
    return true;
  }

  private async evaluateCondition(condition: RuleCondition, event: any): Promise<boolean> {
    const fieldValue = this.getFieldValue(event, condition.field);

    switch (condition.operator) {
      case 'eq':
        return fieldValue === condition.value;

      case 'ne':
        return fieldValue !== condition.value;

      case 'gt':
        return fieldValue > condition.value;

      case 'gte':
        return fieldValue >= condition.value;

      case 'lt':
        return fieldValue < condition.value;

      case 'lte':
        return fieldValue <= condition.value;

      case 'in':
        return Array.isArray(condition.value) && condition.value.includes(fieldValue);

      case 'nin':
        return Array.isArray(condition.value) && !condition.value.includes(fieldValue);

      case 'contains':
        return typeof fieldValue === 'string' && fieldValue.includes(condition.value);

      case 'regex':
        const regex = new RegExp(condition.value);
        return typeof fieldValue === 'string' && regex.test(fieldValue);

      default:
        logger.warn(`Unknown operator: ${condition.operator}`);
        return false;
    }
  }

  private getFieldValue(event: any, field: string): any {
    const parts = field.split('.');
    let value = event;

    for (const part of parts) {
      if (value === null || value === undefined) {
        return undefined;
      }
      value = value[part];
    }

    return value;
  }

  private async executeAction(action: RuleAction, event: any, rule: RuleConfig): Promise<void> {
    switch (action.type) {
      case 'ALERT':
        await this.createAlert(event, rule, action.config);
        break;

      case 'BLOCK':
        await this.blockEntity(event, action.config);
        break;

      case 'REVIEW':
        await this.flagForReview(event, rule, action.config);
        break;

      case 'LOG':
        await this.logEvent(event, rule, action.config);
        break;

      case 'NOTIFY':
        await this.sendNotification(event, rule, action.config);
        break;

      default:
        logger.warn(`Unknown action type: ${action.type}`);
    }
  }

  private async createAlert(event: any, rule: RuleConfig, config: any): Promise<void> {
    const alertKey = `alert:${Date.now()}:${rule.ruleId}`;
    await this.redis.setex(
      alertKey,
      86400 * 7, // 7 days
      JSON.stringify({
        ruleId: rule.ruleId,
        severity: rule.severity,
        event,
        timestamp: new Date().toISOString(),
        config,
      })
    );
  }

  private async blockEntity(event: any, config: any): Promise<void> {
    const entityType = config.entityType || 'user';
    const entityId = event.userId || event.driverId || event.ipAddress;

    await this.redis.sadd(`blocked:${entityType}`, entityId);
    logger.warn({
      event: 'entity-blocked',
      entityType,
      entityId,
    });
  }

  private async flagForReview(event: any, rule: RuleConfig, config: any): Promise<void> {
    const reviewKey = `review:${Date.now()}`;
    await this.redis.setex(
      reviewKey,
      86400 * 30, // 30 days
      JSON.stringify({
        ruleId: rule.ruleId,
        event,
        timestamp: new Date().toISOString(),
        config,
      })
    );
  }

  private async logEvent(event: any, rule: RuleConfig, config: any): Promise<void> {
    logger.info({
      event: 'rule-action-log',
      ruleId: rule.ruleId,
      ruleName: rule.name,
      eventData: event,
      config,
    });
  }

  private async sendNotification(event: any, rule: RuleConfig, config: any): Promise<void> {
    // Publish notification event to Kafka or notification service
    const notificationKey = `notification:${Date.now()}`;
    await this.redis.lpush('notifications:queue', JSON.stringify({
      ruleId: rule.ruleId,
      severity: rule.severity,
      event,
      config,
      timestamp: new Date().toISOString(),
    }));
  }

  async addRule(rule: RuleConfig): Promise<void> {
    this.rules.set(rule.ruleId, rule);
    await this.redis.setex(
      `rule:custom:${rule.ruleId}`,
      86400 * 365, // 1 year
      JSON.stringify(rule)
    );
    logger.info(`Rule added: ${rule.ruleId}`);
  }

  async removeRule(ruleId: string): Promise<void> {
    this.rules.delete(ruleId);
    await this.redis.del(`rule:custom:${ruleId}`);
    logger.info(`Rule removed: ${ruleId}`);
  }

  async updateRule(rule: RuleConfig): Promise<void> {
    this.rules.set(rule.ruleId, rule);
    await this.redis.setex(
      `rule:custom:${rule.ruleId}`,
      86400 * 365,
      JSON.stringify(rule)
    );
    logger.info(`Rule updated: ${rule.ruleId}`);
  }

  private getDefaultRules(): RuleConfig[] {
    return [
      {
        ruleId: 'RULE_001',
        name: 'High-value payment detection',
        description: 'Detect payments above $1000',
        enabled: true,
        severity: 'HIGH',
        priority: 100,
        conditions: [
          {
            field: 'amount',
            operator: 'gt',
            value: 1000,
          },
        ],
        actions: [
          {
            type: 'ALERT',
            config: { channel: 'fraud-alerts' },
          },
          {
            type: 'REVIEW',
            config: { reviewType: 'manual' },
          },
        ],
      },
      {
        ruleId: 'RULE_002',
        name: 'Multiple failed payments',
        description: 'Detect multiple failed payment attempts',
        enabled: true,
        severity: 'MEDIUM',
        priority: 80,
        conditions: [
          {
            field: 'metadata.failedAttempts',
            operator: 'gte',
            value: 3,
          },
        ],
        actions: [
          {
            type: 'ALERT',
            config: { channel: 'fraud-alerts' },
          },
          {
            type: 'BLOCK',
            config: { entityType: 'user', duration: 3600 },
          },
        ],
      },
      {
        ruleId: 'RULE_003',
        name: 'Suspicious IP detection',
        description: 'Detect access from blacklisted IPs',
        enabled: true,
        severity: 'CRITICAL',
        priority: 150,
        conditions: [
          {
            field: 'ipAddress',
            operator: 'in',
            value: [], // Will be populated from blacklist
          },
        ],
        actions: [
          {
            type: 'BLOCK',
            config: { entityType: 'ip' },
          },
          {
            type: 'ALERT',
            config: { channel: 'security-alerts', priority: 'critical' },
          },
        ],
      },
      {
        ruleId: 'RULE_004',
        name: 'Long distance trip anomaly',
        description: 'Detect unusually long trips',
        enabled: true,
        severity: 'MEDIUM',
        priority: 60,
        conditions: [
          {
            field: 'distance',
            operator: 'gt',
            value: 100, // km
          },
        ],
        actions: [
          {
            type: 'REVIEW',
            config: { reviewType: 'automated' },
          },
          {
            type: 'LOG',
            config: { logLevel: 'warn' },
          },
        ],
      },
      {
        ruleId: 'RULE_005',
        name: 'New account with high activity',
        description: 'Detect new accounts with suspicious activity',
        enabled: true,
        severity: 'HIGH',
        priority: 90,
        conditions: [
          {
            field: 'metadata.accountAgeHours',
            operator: 'lt',
            value: 24,
          },
          {
            field: 'metadata.transactionCount',
            operator: 'gt',
            value: 5,
          },
        ],
        actions: [
          {
            type: 'ALERT',
            config: { channel: 'fraud-alerts' },
          },
          {
            type: 'REVIEW',
            config: { reviewType: 'manual', priority: 'high' },
          },
        ],
      },
    ];
  }
}
