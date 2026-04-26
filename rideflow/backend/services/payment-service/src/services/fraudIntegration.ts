import axios, { AxiosInstance, AxiosError } from 'axios';
import { logger } from '../config/logger';
import { config } from '../config/index';

export interface FraudCheckResult {
  allowed: boolean;
  riskScore: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  recommendation: 'ALLOW' | 'REVIEW' | 'BLOCK' | 'CHALLENGE';
  patterns: string[];
  requiresChallenge: boolean;
  challengeType?: 'OTP' | '3DS' | 'CAPTCHA' | 'IDENTITY';
  blockReason?: string;
}

export interface PaymentFraudCheckParams {
  userId: string;
  paymentId?: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  cardBin?: string;
  cardLastFour?: string;
  ipAddress: string;
  deviceId?: string;
  userAgent?: string;
  latitude?: number;
  longitude?: number;
  country?: string;
  metadata?: Record<string, any>;
}

/**
 * Fraud Integration Service for Payment Service
 * Integrates with the centralized Fraud Detection Service
 */
class FraudIntegrationService {
  private client: AxiosInstance;
  private isEnabled: boolean;
  private circuitBreaker: {
    failures: number;
    lastFailure: number;
    isOpen: boolean;
  };

  constructor() {
    // Get fraud service URL from config or environment
    const fraudServiceUrl = process.env.FRAUD_SERVICE_URL || config.fraudServiceUrl || 'http://localhost:3006';
    const fraudServiceApiKey = process.env.FRAUD_SERVICE_API_KEY || config.fraudServiceApiKey;

    this.isEnabled = process.env.FRAUD_CHECK_ENABLED !== 'false';

    this.client = axios.create({
      baseURL: fraudServiceUrl,
      timeout: 5000,
      headers: {
        'Content-Type': 'application/json',
        ...(fraudServiceApiKey && { 'X-API-Key': fraudServiceApiKey }),
      },
    });

    this.circuitBreaker = {
      failures: 0,
      lastFailure: 0,
      isOpen: false,
    };

    logger.info({ fraudServiceUrl, enabled: this.isEnabled }, 'Fraud integration service initialized');
  }

  /**
   * Check a payment transaction for fraud before processing
   * Returns a result indicating whether to proceed with the payment
   */
  async checkPayment(params: PaymentFraudCheckParams): Promise<FraudCheckResult> {
    // If fraud check is disabled, allow all transactions
    if (!this.isEnabled) {
      logger.debug({ userId: params.userId }, 'Fraud check disabled, allowing transaction');
      return this.getAllowResult();
    }

    // Check circuit breaker
    if (this.isCircuitBreakerOpen()) {
      logger.warn({ userId: params.userId }, 'Fraud service circuit breaker open, failing open');
      return this.getAllowResult();
    }

    try {
      const startTime = Date.now();

      const response = await this.client.post('/api/fraud/check', {
        eventType: 'PAYMENT',
        userId: params.userId,
        amount: params.amount,
        currency: params.currency,
        paymentMethod: params.paymentMethod,
        cardBin: params.cardBin,
        cardLastFour: params.cardLastFour,
        ipAddress: params.ipAddress,
        deviceId: params.deviceId,
        userAgent: params.userAgent,
        metadata: {
          paymentId: params.paymentId,
          latitude: params.latitude,
          longitude: params.longitude,
          country: params.country,
          ...params.metadata,
        },
      });

      const duration = Date.now() - startTime;

      // Reset circuit breaker on success
      this.resetCircuitBreaker();

      const data = response.data.data;

      logger.info({
        userId: params.userId,
        paymentId: params.paymentId,
        amount: params.amount,
        riskScore: data.riskScore,
        recommendation: data.recommendation,
        duration,
      }, 'Fraud check completed');

      return {
        allowed: data.recommendation !== 'BLOCK',
        riskScore: data.riskScore,
        riskLevel: data.riskLevel,
        recommendation: data.recommendation,
        patterns: data.patterns || [],
        requiresChallenge: data.recommendation === 'CHALLENGE',
        challengeType: this.determineChallengeType(data),
        blockReason: data.recommendation === 'BLOCK'
          ? this.getBlockReason(data.patterns)
          : undefined,
      };
    } catch (error) {
      const axiosError = error as AxiosError;

      // Handle rate limiting from fraud service
      if (axiosError.response?.status === 429) {
        logger.warn({ userId: params.userId }, 'Rate limited by fraud service');
        return {
          allowed: false,
          riskScore: 100,
          riskLevel: 'CRITICAL',
          recommendation: 'BLOCK',
          patterns: ['RATE_LIMITED'],
          requiresChallenge: false,
          blockReason: 'Too many payment attempts',
        };
      }

      // Record failure and potentially open circuit breaker
      this.recordFailure();

      logger.error({
        userId: params.userId,
        error: axiosError.message,
        status: axiosError.response?.status,
      }, 'Fraud check failed, failing open');

      // Fail open - allow transaction when fraud service is unavailable
      return this.getAllowResult();
    }
  }

  /**
   * Check if an entity is blocked
   */
  async isBlocked(entityType: 'user' | 'ip' | 'device', entityId: string): Promise<boolean> {
    if (!this.isEnabled || this.isCircuitBreakerOpen()) {
      return false;
    }

    try {
      const response = await this.client.get(`/api/blocked/${entityType}/${entityId}`);
      return response.data.data?.isBlocked || false;
    } catch (error) {
      logger.warn({ entityType, entityId, error }, 'Failed to check blocked status');
      return false;
    }
  }

  /**
   * Get user's risk profile for adaptive authentication
   */
  async getUserRiskProfile(userId: string): Promise<{
    riskScore: number;
    trustScore: number;
    accountAge: number;
    requiresStepUp: boolean;
  } | null> {
    if (!this.isEnabled || this.isCircuitBreakerOpen()) {
      return null;
    }

    try {
      const response = await this.client.get(`/api/risk/user/${userId}`);
      const data = response.data.data;

      return {
        riskScore: data.riskScore || 0,
        trustScore: data.trustScore || 0.5,
        accountAge: data.accountAge || 0,
        requiresStepUp: data.riskScore > 50 || data.trustScore < 0.3,
      };
    } catch (error) {
      logger.warn({ userId, error }, 'Failed to get user risk profile');
      return null;
    }
  }

  /**
   * Report a confirmed fraud case for model learning
   */
  async reportFraud(params: {
    transactionId: string;
    userId: string;
    fraudType: string;
    amount?: number;
    evidence?: Record<string, any>;
  }): Promise<boolean> {
    try {
      await this.client.post('/api/fraud/report', {
        entityType: 'PAYMENT',
        entityId: params.transactionId,
        userId: params.userId,
        fraudType: params.fraudType,
        evidence: {
          amount: params.amount,
          ...params.evidence,
        },
      });

      logger.info({ transactionId: params.transactionId, fraudType: params.fraudType }, 'Fraud reported');
      return true;
    } catch (error) {
      logger.error({ error, params }, 'Failed to report fraud');
      return false;
    }
  }

  /**
   * Report a chargeback for model learning
   */
  async reportChargeback(params: {
    transactionId: string;
    userId: string;
    amount: number;
    reason: string;
  }): Promise<boolean> {
    return this.reportFraud({
      transactionId: params.transactionId,
      userId: params.userId,
      fraudType: 'CHARGEBACK',
      amount: params.amount,
      evidence: { reason: params.reason },
    });
  }

  private getAllowResult(): FraudCheckResult {
    return {
      allowed: true,
      riskScore: 0,
      riskLevel: 'LOW',
      recommendation: 'ALLOW',
      patterns: [],
      requiresChallenge: false,
    };
  }

  private determineChallengeType(data: any): 'OTP' | '3DS' | 'CAPTCHA' | 'IDENTITY' | undefined {
    if (!data.patterns) return undefined;

    // 3DS for payment-related challenges
    if (data.patterns.some((p: string) =>
      ['HIGH_VELOCITY', 'GEOGRAPHIC_ANOMALY', 'DEVICE_FINGERPRINT_ANOMALY', 'CROSS_BORDER_TRANSACTION'].includes(p)
    )) {
      return '3DS';
    }

    // OTP for suspicious activity
    if (data.patterns.some((p: string) =>
      ['SUSPICIOUS_AMOUNT', 'AMOUNT_ANOMALY', 'UNUSUAL_TIME'].includes(p)
    )) {
      return 'OTP';
    }

    // CAPTCHA for potential bots
    if (data.patterns.some((p: string) =>
      ['SUSPICIOUS_USER_AGENT', 'BOT_BEHAVIOR', 'RATE_LIMIT_EXCEEDED'].includes(p)
    )) {
      return 'CAPTCHA';
    }

    return undefined;
  }

  private getBlockReason(patterns: string[]): string {
    const reasonMap: Record<string, string> = {
      'RATE_LIMITED': 'Too many payment attempts. Please try again later.',
      'HIGH_VELOCITY': 'Unusual payment activity detected. Please contact support.',
      'CARD_TESTING': 'Payment declined for security reasons.',
      'BIN_ATTACK': 'Payment declined for security reasons.',
      'SUSPICIOUS_IP': 'Payment declined due to security concerns.',
      'BLOCKED_USER': 'Your account has been temporarily suspended.',
      'BLOCKED_IP': 'Payment declined. Please contact support.',
      'GEOGRAPHIC_ANOMALY': 'Payment location does not match your profile.',
      'DEVICE_FINGERPRINT_ANOMALY': 'Unrecognized device. Please verify your identity.',
    };

    for (const pattern of patterns) {
      if (reasonMap[pattern]) {
        return reasonMap[pattern];
      }
    }

    return 'Payment declined for security reasons. Please contact support.';
  }

  private isCircuitBreakerOpen(): boolean {
    if (!this.circuitBreaker.isOpen) {
      return false;
    }

    // Check if enough time has passed to try again (30 seconds)
    if (Date.now() - this.circuitBreaker.lastFailure > 30000) {
      this.circuitBreaker.isOpen = false;
      this.circuitBreaker.failures = 0;
      return false;
    }

    return true;
  }

  private recordFailure(): void {
    this.circuitBreaker.failures++;
    this.circuitBreaker.lastFailure = Date.now();

    // Open circuit breaker after 5 consecutive failures
    if (this.circuitBreaker.failures >= 5) {
      this.circuitBreaker.isOpen = true;
      logger.warn('Fraud service circuit breaker opened');
    }
  }

  private resetCircuitBreaker(): void {
    if (this.circuitBreaker.failures > 0) {
      this.circuitBreaker.failures = 0;
      this.circuitBreaker.isOpen = false;
    }
  }
}

// Export singleton instance
export const fraudIntegration = new FraudIntegrationService();

// Export class for testing
export { FraudIntegrationService };
