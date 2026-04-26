import { Redis } from 'ioredis';
import pino from 'pino';
import axios from 'axios';
import { FraudAlert, FraudDetectionResult, FraudCase, CaseNote } from '../types';

const logger = pino({ name: 'alert-manager' });

export class AlertManager {
  private redis: Redis;
  private notificationServiceUrl: string;

  // Escalation thresholds
  private readonly ESCALATION_LEVELS = {
    LOW: { notifyAfter: 3600000, escalateAfter: 86400000 }, // 1 hour, 24 hours
    MEDIUM: { notifyAfter: 1800000, escalateAfter: 43200000 }, // 30 min, 12 hours
    HIGH: { notifyAfter: 300000, escalateAfter: 3600000 }, // 5 min, 1 hour
    CRITICAL: { notifyAfter: 0, escalateAfter: 600000 }, // immediate, 10 min
  };

  constructor(redis: Redis, notificationServiceUrl: string) {
    this.redis = redis;
    this.notificationServiceUrl = notificationServiceUrl;
  }

  async createAlert(
    detectionResult: FraudDetectionResult,
    entityId: string,
    type: 'PAYMENT' | 'TRIP' | 'ACCOUNT' | 'PROMO',
    userId?: string,
    driverId?: string
  ): Promise<FraudAlert> {
    const alertId = `alert:${Date.now()}:${Math.random().toString(36).substr(2, 9)}`;

    const alert: FraudAlert = {
      alertId,
      severity: detectionResult.riskLevel,
      type,
      entityId,
      userId,
      driverId,
      riskScore: detectionResult.riskScore,
      detectedPatterns: detectionResult.detectedPatterns,
      evidence: {
        detectorResults: detectionResult.detectorResults,
        metadata: detectionResult.metadata,
      },
      status: 'NEW',
      createdAt: new Date(),
      updatedAt: new Date(),
      notes: [],
    };

    // Store alert
    await this.redis.setex(
      `alert:${alertId}`,
      86400 * 30, // 30 days
      JSON.stringify(alert)
    );

    // Add to alert queue
    await this.redis.zadd(
      'alerts:active',
      detectionResult.riskScore,
      alertId
    );

    // Send immediate notification for high-severity alerts
    if (alert.severity === 'HIGH' || alert.severity === 'CRITICAL') {
      await this.sendNotification(alert);
    }

    // Schedule escalation check
    await this.scheduleEscalation(alert);

    logger.info({
      event: 'alert-created',
      alertId,
      severity: alert.severity,
      type: alert.type,
      riskScore: alert.riskScore,
    });

    return alert;
  }

  async getAlert(alertId: string): Promise<FraudAlert | null> {
    const data = await this.redis.get(`alert:${alertId}`);
    return data ? JSON.parse(data) : null;
  }

  async updateAlertStatus(
    alertId: string,
    status: FraudAlert['status'],
    assignedTo?: string,
    note?: string
  ): Promise<void> {
    const alert = await this.getAlert(alertId);
    if (!alert) {
      throw new Error(`Alert not found: ${alertId}`);
    }

    alert.status = status;
    alert.updatedAt = new Date();

    if (assignedTo) {
      alert.assignedTo = assignedTo;
    }

    if (note) {
      alert.notes = alert.notes || [];
      alert.notes.push({
        noteId: `note:${Date.now()}`,
        authorId: assignedTo || 'system',
        content: note,
        timestamp: new Date(),
      });
    }

    if (status === 'RESOLVED') {
      alert.resolvedAt = new Date();
      // Remove from active queue
      await this.redis.zrem('alerts:active', alertId);
    }

    await this.redis.setex(
      `alert:${alertId}`,
      86400 * 30,
      JSON.stringify(alert)
    );

    logger.info({
      event: 'alert-updated',
      alertId,
      status,
      assignedTo,
    });
  }

  async getActiveAlerts(
    limit: number = 100,
    severity?: FraudAlert['severity']
  ): Promise<FraudAlert[]> {
    const alertIds = await this.redis.zrevrange('alerts:active', 0, limit - 1);
    const alerts: FraudAlert[] = [];

    for (const alertId of alertIds) {
      const alert = await this.getAlert(alertId);
      if (alert && (!severity || alert.severity === severity)) {
        alerts.push(alert);
      }
    }

    return alerts;
  }

  async getAlertsByEntity(
    entityId: string,
    limit: number = 50
  ): Promise<FraudAlert[]> {
    const pattern = `alert:*`;
    const keys = await this.redis.keys(pattern);
    const alerts: FraudAlert[] = [];

    for (const key of keys.slice(0, limit)) {
      const data = await this.redis.get(key);
      if (data) {
        const alert: FraudAlert = JSON.parse(data);
        if (alert.entityId === entityId || alert.userId === entityId || alert.driverId === entityId) {
          alerts.push(alert);
        }
      }
    }

    return alerts.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  private async sendNotification(alert: FraudAlert): Promise<void> {
    try {
      const message = this.buildNotificationMessage(alert);

      // Send to notification service
      await axios.post(`${this.notificationServiceUrl}/api/notifications/send`, {
        type: 'fraud_alert',
        severity: alert.severity,
        recipients: await this.getNotificationRecipients(alert.severity),
        message,
        metadata: {
          alertId: alert.alertId,
          type: alert.type,
          entityId: alert.entityId,
        },
      });

      logger.info({
        event: 'notification-sent',
        alertId: alert.alertId,
        severity: alert.severity,
      });
    } catch (error) {
      logger.error({
        event: 'notification-failed',
        alertId: alert.alertId,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  private buildNotificationMessage(alert: FraudAlert): string {
    return `
🚨 Fraud Alert - ${alert.severity}

Type: ${alert.type}
Risk Score: ${alert.riskScore.toFixed(2)}
Entity ID: ${alert.entityId}

Detected Patterns:
${alert.detectedPatterns.map(p => `- ${p}`).join('\n')}

Alert ID: ${alert.alertId}
Created: ${alert.createdAt.toISOString()}

Action Required: ${alert.severity === 'CRITICAL' ? 'IMMEDIATE' : 'Review and investigate'}
    `.trim();
  }

  private async getNotificationRecipients(severity: string): Promise<string[]> {
    // Get recipients from configuration
    const key = `notification:recipients:${severity}`;
    const recipients = await this.redis.smembers(key);

    if (recipients.length === 0) {
      // Default recipients
      return ['fraud-team@rideflow.com'];
    }

    return recipients;
  }

  private async scheduleEscalation(alert: FraudAlert): Promise<void> {
    const escalationConfig = this.ESCALATION_LEVELS[alert.severity];
    const escalationTime = Date.now() + escalationConfig.escalateAfter;

    await this.redis.zadd(
      'alerts:escalation-queue',
      escalationTime,
      alert.alertId
    );
  }

  async processEscalations(): Promise<void> {
    const now = Date.now();
    const alertIds = await this.redis.zrangebyscore(
      'alerts:escalation-queue',
      0,
      now
    );

    for (const alertId of alertIds) {
      const alert = await this.getAlert(alertId);
      if (!alert || alert.status === 'RESOLVED') {
        await this.redis.zrem('alerts:escalation-queue', alertId);
        continue;
      }

      // Escalate if still unresolved
      if (alert.status === 'NEW') {
        await this.escalateAlert(alert);
        await this.redis.zrem('alerts:escalation-queue', alertId);
      }
    }
  }

  private async escalateAlert(alert: FraudAlert): Promise<void> {
    logger.warn({
      event: 'alert-escalated',
      alertId: alert.alertId,
      severity: alert.severity,
      age: Date.now() - new Date(alert.createdAt).getTime(),
    });

    // Notify senior team
    await axios.post(`${this.notificationServiceUrl}/api/notifications/send`, {
      type: 'fraud_alert_escalation',
      severity: 'CRITICAL',
      recipients: ['fraud-senior-team@rideflow.com'],
      message: `Alert ${alert.alertId} has been escalated due to lack of response.`,
      metadata: {
        alertId: alert.alertId,
        originalSeverity: alert.severity,
      },
    });

    // Update alert
    alert.notes = alert.notes || [];
    alert.notes.push({
      noteId: `note:${Date.now()}`,
      authorId: 'system',
      content: 'Alert escalated to senior team',
      timestamp: new Date(),
    });

    await this.redis.setex(
      `alert:${alert.alertId}`,
      86400 * 30,
      JSON.stringify(alert)
    );
  }

  async createCase(
    alerts: string[],
    type: FraudCase['type'],
    userId?: string,
    driverId?: string
  ): Promise<FraudCase> {
    const caseId = `case:${Date.now()}:${Math.random().toString(36).substr(2, 9)}`;

    // Calculate total estimated loss from alerts
    let estimatedLoss = 0;
    let maxSeverity: FraudAlert['severity'] = 'LOW';

    for (const alertId of alerts) {
      const alert = await this.getAlert(alertId);
      if (alert) {
        // Update alert to link to case
        alert.notes = alert.notes || [];
        alert.notes.push({
          noteId: `note:${Date.now()}`,
          authorId: 'system',
          content: `Linked to case ${caseId}`,
          timestamp: new Date(),
        });
        await this.redis.setex(`alert:${alertId}`, 86400 * 30, JSON.stringify(alert));

        // Calculate severity
        const severityLevels = { LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 4 };
        if (severityLevels[alert.severity] > severityLevels[maxSeverity]) {
          maxSeverity = alert.severity;
        }

        // Estimate loss (simplified)
        if (alert.evidence.metadata?.amount) {
          estimatedLoss += alert.evidence.metadata.amount;
        }
      }
    }

    const fraudCase: FraudCase = {
      caseId,
      userId,
      driverId,
      type,
      alerts,
      status: 'OPEN',
      severity: maxSeverity,
      estimatedLoss,
      createdAt: new Date(),
      updatedAt: new Date(),
      notes: [],
    };

    await this.redis.setex(
      `case:${caseId}`,
      86400 * 90, // 90 days
      JSON.stringify(fraudCase)
    );

    await this.redis.zadd('cases:active', Date.now(), caseId);

    logger.info({
      event: 'case-created',
      caseId,
      type,
      alertCount: alerts.length,
      estimatedLoss,
    });

    return fraudCase;
  }

  async getCase(caseId: string): Promise<FraudCase | null> {
    const data = await this.redis.get(`case:${caseId}`);
    return data ? JSON.parse(data) : null;
  }

  async updateCase(
    caseId: string,
    updates: Partial<FraudCase>
  ): Promise<void> {
    const fraudCase = await this.getCase(caseId);
    if (!fraudCase) {
      throw new Error(`Case not found: ${caseId}`);
    }

    Object.assign(fraudCase, updates);
    fraudCase.updatedAt = new Date();

    if (updates.status === 'CLOSED') {
      fraudCase.closedAt = new Date();
      await this.redis.zrem('cases:active', caseId);
    }

    await this.redis.setex(
      `case:${caseId}`,
      86400 * 90,
      JSON.stringify(fraudCase)
    );

    logger.info({
      event: 'case-updated',
      caseId,
      updates,
    });
  }

  async getActiveCases(limit: number = 100): Promise<FraudCase[]> {
    const caseIds = await this.redis.zrevrange('cases:active', 0, limit - 1);
    const cases: FraudCase[] = [];

    for (const caseId of caseIds) {
      const fraudCase = await this.getCase(caseId);
      if (fraudCase) {
        cases.push(fraudCase);
      }
    }

    return cases;
  }

  async getAlertStatistics(timeframe: number = 86400000): Promise<any> {
    const now = Date.now();
    const alertIds = await this.redis.zrange('alerts:active', 0, -1);

    const stats = {
      total: 0,
      bySeverity: { LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 },
      byType: { PAYMENT: 0, TRIP: 0, ACCOUNT: 0, PROMO: 0 },
      byStatus: { NEW: 0, INVESTIGATING: 0, CONFIRMED: 0, FALSE_POSITIVE: 0, RESOLVED: 0 },
      avgRiskScore: 0,
    };

    let totalRiskScore = 0;

    for (const alertId of alertIds) {
      const alert = await this.getAlert(alertId);
      if (alert && now - new Date(alert.createdAt).getTime() <= timeframe) {
        stats.total++;
        stats.bySeverity[alert.severity]++;
        stats.byType[alert.type]++;
        stats.byStatus[alert.status]++;
        totalRiskScore += alert.riskScore;
      }
    }

    stats.avgRiskScore = stats.total > 0 ? totalRiskScore / stats.total : 0;

    return stats;
  }
}
