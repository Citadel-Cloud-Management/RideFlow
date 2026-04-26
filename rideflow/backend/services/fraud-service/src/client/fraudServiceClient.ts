import axios, { AxiosInstance, AxiosError } from 'axios';
import pino from 'pino';

const logger = pino({ name: 'fraud-service-client' });

export interface FraudCheckRequest {
  eventType: 'PAYMENT' | 'TRIP' | 'ACCOUNT' | 'PROMO';
  userId: string;
  amount?: number;
  currency?: string;
  paymentMethod?: string;
  cardBin?: string;
  cardLastFour?: string;
  ipAddress: string;
  deviceId?: string;
  userAgent?: string;
  metadata?: Record<string, any>;
}

export interface FraudCheckResponse {
  success: boolean;
  data?: {
    allowed: boolean;
    riskScore: number;
    riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    recommendation: 'ALLOW' | 'REVIEW' | 'BLOCK' | 'CHALLENGE';
    patterns: string[];
    requiresChallenge: boolean;
    challengeType?: 'OTP' | '3DS' | 'CAPTCHA' | 'IDENTITY';
    blockReason?: string;
  };
  error?: string;
}

export interface RateLimitStatus {
  limited: boolean;
  remaining: {
    second: number;
    minute: number;
    hour: number;
  };
  resetIn: {
    second: number;
    minute: number;
    hour: number;
  };
}

export interface FraudServiceConfig {
  baseUrl: string;
  apiKey?: string;
  timeout?: number;
  retries?: number;
}

/**
 * Client for integrating with the Fraud Detection Service
 * Use this client in other services (payment-service, trip-service, etc.)
 * to validate transactions before processing
 */
export class FraudServiceClient {
  private client: AxiosInstance;
  private retries: number;
  private circuitBreaker: {
    failures: number;
    lastFailure: number;
    isOpen: boolean;
  };

  constructor(config: FraudServiceConfig) {
    this.retries = config.retries || 3;
    this.circuitBreaker = {
      failures: 0,
      lastFailure: 0,
      isOpen: false,
    };

    this.client = axios.create({
      baseURL: config.baseUrl,
      timeout: config.timeout || 5000,
      headers: {
        'Content-Type': 'application/json',
        ...(config.apiKey && { 'X-API-Key': config.apiKey }),
      },
    });

    // Response interceptor for logging
    this.client.interceptors.response.use(
      (response) => {
        this.resetCircuitBreaker();
        return response;
      },
      (error) => {
        this.recordFailure();
        return Promise.reject(error);
      }
    );
  }

  /**
   * Check a payment transaction for fraud before processing
   */
  async checkPayment(params: {
    userId: string;
    paymentId: string;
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
  }): Promise<FraudCheckResponse> {
    const request: FraudCheckRequest = {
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
    };

    return this.checkFraud(request);
  }

  /**
   * Check a trip request for fraud
   */
  async checkTrip(params: {
    userId: string;
    tripId: string;
    driverId?: string;
    fare: number;
    distance: number;
    pickupLocation: { latitude: number; longitude: number };
    dropoffLocation: { latitude: number; longitude: number };
    ipAddress: string;
    deviceId?: string;
    metadata?: Record<string, any>;
  }): Promise<FraudCheckResponse> {
    const request: FraudCheckRequest = {
      eventType: 'TRIP',
      userId: params.userId,
      amount: params.fare,
      ipAddress: params.ipAddress,
      deviceId: params.deviceId,
      metadata: {
        tripId: params.tripId,
        driverId: params.driverId,
        distance: params.distance,
        pickupLocation: params.pickupLocation,
        dropoffLocation: params.dropoffLocation,
        ...params.metadata,
      },
    };

    return this.checkFraud(request);
  }

  /**
   * Check an account action for fraud (signup, login, etc.)
   */
  async checkAccount(params: {
    userId: string;
    action: 'SIGNUP' | 'LOGIN' | 'PROFILE_UPDATE' | 'PASSWORD_CHANGE';
    email?: string;
    phone?: string;
    ipAddress: string;
    deviceId?: string;
    userAgent?: string;
    metadata?: Record<string, any>;
  }): Promise<FraudCheckResponse> {
    const request: FraudCheckRequest = {
      eventType: 'ACCOUNT',
      userId: params.userId,
      ipAddress: params.ipAddress,
      deviceId: params.deviceId,
      userAgent: params.userAgent,
      metadata: {
        action: params.action,
        email: params.email,
        phone: params.phone,
        ...params.metadata,
      },
    };

    return this.checkFraud(request);
  }

  /**
   * Check a promo code usage for fraud/abuse
   */
  async checkPromo(params: {
    userId: string;
    promoCode: string;
    promoId: string;
    discountAmount: number;
    orderId?: string;
    tripId?: string;
    ipAddress: string;
    deviceId?: string;
    metadata?: Record<string, any>;
  }): Promise<FraudCheckResponse> {
    const request: FraudCheckRequest = {
      eventType: 'PROMO',
      userId: params.userId,
      amount: params.discountAmount,
      ipAddress: params.ipAddress,
      deviceId: params.deviceId,
      metadata: {
        promoCode: params.promoCode,
        promoId: params.promoId,
        orderId: params.orderId,
        tripId: params.tripId,
        ...params.metadata,
      },
    };

    return this.checkFraud(request);
  }

  /**
   * Get rate limit status for a user or IP
   */
  async getRateLimitStatus(identifier: string): Promise<RateLimitStatus | null> {
    if (this.isCircuitBreakerOpen()) {
      return null;
    }

    try {
      const response = await this.client.get(`/api/rate-limit/${identifier}`);
      return response.data.data;
    } catch (error) {
      logger.warn({ error, identifier }, 'Failed to get rate limit status');
      return null;
    }
  }

  /**
   * Check if an entity (user, IP, device) is blocked
   */
  async isBlocked(entityType: 'user' | 'ip' | 'device', entityId: string): Promise<boolean> {
    if (this.isCircuitBreakerOpen()) {
      // Fail open - allow transaction when fraud service is down
      return false;
    }

    try {
      const response = await this.client.get(`/api/blocked/${entityType}/${entityId}`);
      return response.data.data?.isBlocked || false;
    } catch (error) {
      logger.warn({ error, entityType, entityId }, 'Failed to check blocked status');
      return false;
    }
  }

  /**
   * Get user risk profile
   */
  async getUserRiskProfile(userId: string): Promise<{
    riskScore: number;
    trustScore: number;
    riskFactors: string[];
    accountAge: number;
    totalTrips: number;
  } | null> {
    if (this.isCircuitBreakerOpen()) {
      return null;
    }

    try {
      const response = await this.client.get(`/api/risk/user/${userId}`);
      return response.data.data;
    } catch (error) {
      logger.warn({ error, userId }, 'Failed to get user risk profile');
      return null;
    }
  }

  /**
   * Report a confirmed fraud case (for learning)
   */
  async reportFraud(params: {
    entityType: 'PAYMENT' | 'TRIP' | 'ACCOUNT' | 'PROMO';
    entityId: string;
    userId?: string;
    fraudType: string;
    evidence?: Record<string, any>;
  }): Promise<boolean> {
    try {
      await this.client.post('/api/fraud/report', params);
      return true;
    } catch (error) {
      logger.error({ error, params }, 'Failed to report fraud');
      return false;
    }
  }

  /**
   * Main fraud check method
   */
  private async checkFraud(request: FraudCheckRequest): Promise<FraudCheckResponse> {
    // Check circuit breaker
    if (this.isCircuitBreakerOpen()) {
      logger.warn({ request }, 'Fraud service circuit breaker is open, allowing transaction');
      return this.getFailOpenResponse();
    }

    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= this.retries; attempt++) {
      try {
        const startTime = Date.now();

        const response = await this.client.post('/api/fraud/check', request);

        const duration = Date.now() - startTime;
        logger.info({
          userId: request.userId,
          eventType: request.eventType,
          duration,
          riskScore: response.data.data?.riskScore,
        }, 'Fraud check completed');

        return {
          success: true,
          data: {
            allowed: response.data.data.recommendation !== 'BLOCK',
            riskScore: response.data.data.riskScore,
            riskLevel: response.data.data.riskLevel,
            recommendation: response.data.data.recommendation,
            patterns: response.data.data.patterns || [],
            requiresChallenge: response.data.data.recommendation === 'CHALLENGE',
            challengeType: this.determineChallengeType(response.data.data),
            blockReason: response.data.data.recommendation === 'BLOCK'
              ? this.getBlockReason(response.data.data.patterns)
              : undefined,
          },
        };
      } catch (error) {
        lastError = error as Error;
        const axiosError = error as AxiosError;

        if (axiosError.response?.status === 429) {
          // Rate limited - return block response
          return {
            success: false,
            data: {
              allowed: false,
              riskScore: 100,
              riskLevel: 'CRITICAL',
              recommendation: 'BLOCK',
              patterns: ['RATE_LIMITED'],
              requiresChallenge: false,
              blockReason: 'Too many requests',
            },
          };
        }

        logger.warn({
          attempt,
          userId: request.userId,
          error: axiosError.message,
        }, 'Fraud check attempt failed');

        if (attempt < this.retries) {
          await this.delay(100 * attempt);
        }
      }
    }

    // All retries failed - fail open
    logger.error({
      userId: request.userId,
      eventType: request.eventType,
      error: lastError?.message,
    }, 'All fraud check attempts failed, failing open');

    return this.getFailOpenResponse();
  }

  private getFailOpenResponse(): FraudCheckResponse {
    return {
      success: false,
      data: {
        allowed: true,
        riskScore: 0,
        riskLevel: 'LOW',
        recommendation: 'ALLOW',
        patterns: [],
        requiresChallenge: false,
      },
      error: 'Fraud service unavailable',
    };
  }

  private determineChallengeType(data: any): 'OTP' | '3DS' | 'CAPTCHA' | 'IDENTITY' | undefined {
    if (!data.patterns) return undefined;

    // 3DS for payment-related challenges
    if (data.patterns.some((p: string) => ['HIGH_VELOCITY', 'GEOGRAPHIC_ANOMALY', 'NEW_DEVICE'].includes(p))) {
      return '3DS';
    }

    // OTP for account-related challenges
    if (data.patterns.some((p: string) => ['CREDENTIAL_STUFFING', 'ACCOUNT_TAKEOVER'].includes(p))) {
      return 'OTP';
    }

    // CAPTCHA for bot-like behavior
    if (data.patterns.some((p: string) => ['SUSPICIOUS_USER_AGENT', 'BOT_BEHAVIOR', 'RATE_LIMIT_EXCEEDED'].includes(p))) {
      return 'CAPTCHA';
    }

    // Identity verification for serious concerns
    if (data.patterns.some((p: string) => ['MULTI_ACCOUNTING', 'SELF_RATING', 'COLLUSION'].includes(p))) {
      return 'IDENTITY';
    }

    return undefined;
  }

  private getBlockReason(patterns: string[]): string {
    const reasonMap: Record<string, string> = {
      'RATE_LIMIT_EXCEEDED': 'Too many requests',
      'HIGH_VELOCITY': 'Unusual transaction velocity',
      'CARD_TESTING': 'Suspected card testing',
      'BIN_ATTACK': 'Suspected BIN attack',
      'GPS_SPOOFING': 'Location manipulation detected',
      'ACCOUNT_TAKEOVER': 'Account security concern',
      'CREDENTIAL_STUFFING': 'Suspicious login activity',
      'PROMO_FARMING': 'Promotional abuse detected',
      'COLLUSION': 'Suspected collusion',
      'SELF_RATING': 'Rating manipulation detected',
    };

    for (const pattern of patterns) {
      if (reasonMap[pattern]) {
        return reasonMap[pattern];
      }
    }

    return 'Transaction blocked due to security concerns';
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

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// Factory function for easy instantiation
export function createFraudClient(baseUrl: string, apiKey?: string): FraudServiceClient {
  return new FraudServiceClient({
    baseUrl,
    apiKey,
    timeout: 5000,
    retries: 3,
  });
}

// Export a default instance that can be configured via environment variables
export const defaultFraudClient = new FraudServiceClient({
  baseUrl: process.env.FRAUD_SERVICE_URL || 'http://localhost:3006',
  apiKey: process.env.FRAUD_SERVICE_API_KEY,
  timeout: parseInt(process.env.FRAUD_SERVICE_TIMEOUT || '5000'),
  retries: parseInt(process.env.FRAUD_SERVICE_RETRIES || '3'),
});
