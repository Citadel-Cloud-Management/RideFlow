import { Redis } from 'ioredis';
import pino from 'pino';
import {
  FraudDetectionResult,
  DetectorResult,
  UserBehaviorProfile,
  AnomalyDetectionOutput,
} from '../types';

const logger = pino({ name: 'risk-scoring' });

// Real-time behavioral signals interface
interface BehavioralSignals {
  velocityScore: number;      // Transaction/action velocity risk
  consistencyScore: number;   // Behavioral consistency with history
  deviceTrustScore: number;   // Device trustworthiness
  locationTrustScore: number; // Location consistency
  timeOfDayScore: number;     // Time-of-day risk
  networkRiskScore: number;   // Network/relationship risk
}

// Time decay configuration
const TIME_DECAY_HALF_LIFE_DAYS = 30;

export class RiskScoringEngine {
  private redis: Redis;

  // Enhanced weights for different detection methods
  private readonly WEIGHTS = {
    paymentFraud: 0.22,
    accountFraud: 0.18,
    tripFraud: 0.22,
    promoAbuse: 0.12,
    botDetection: 0.08,
    mlAnomaly: 0.08,
    rules: 0.05,
    behavioral: 0.05,  // New behavioral signals weight
  };

  // Velocity thresholds for real-time checks
  private readonly VELOCITY_CONFIG = {
    transaction: {
      perMinute: { max: 3, score: 30 },
      perHour: { max: 15, score: 20 },
      perDay: { max: 50, score: 15 },
    },
    amount: {
      perHour: { max: 2000, score: 25 },
      perDay: { max: 10000, score: 20 },
    },
    device: {
      maxDevicesPerHour: { max: 3, score: 35 },
      maxUsersPerDevice: { max: 5, score: 40 },
    },
    location: {
      maxDistancePerHour: { max: 500, score: 45 }, // km
    },
  };

  constructor(redis: Redis) {
    this.redis = redis;
  }

  async calculateRiskScore(
    detectorResults: DetectorResult[],
    mlResult?: AnomalyDetectionOutput,
    rulesScore?: number,
    userProfile?: UserBehaviorProfile,
    metadata?: Record<string, any>
  ): Promise<FraudDetectionResult> {
    // Calculate weighted score from detectors
    let totalScore = 0;
    const detectedPatterns: string[] = [];

    for (const result of detectorResults) {
      const weight = this.getDetectorWeight(result.detectorName);
      totalScore += result.score * weight;

      if (result.triggered) {
        detectedPatterns.push(...result.patterns);
      }
    }

    // Add ML anomaly score
    if (mlResult) {
      totalScore += mlResult.normalizedScore * 100 * this.WEIGHTS.mlAnomaly;
      if (mlResult.isAnomaly) {
        detectedPatterns.push('ML_ANOMALY');
      }
    }

    // Add rules-based score
    if (rulesScore !== undefined) {
      totalScore += rulesScore * this.WEIGHTS.rules;
    }

    // Calculate and add real-time behavioral signals
    if (metadata?.userId) {
      const behavioralSignals = await this.calculateBehavioralSignals(
        metadata.userId,
        metadata
      );
      const behavioralScore = this.aggregateBehavioralScore(behavioralSignals);
      totalScore += behavioralScore * this.WEIGHTS.behavioral;

      // Add behavioral patterns if significant
      if (behavioralSignals.velocityScore > 50) {
        detectedPatterns.push('HIGH_VELOCITY_BEHAVIOR');
      }
      if (behavioralSignals.consistencyScore < 30) {
        detectedPatterns.push('INCONSISTENT_BEHAVIOR');
      }
      if (behavioralSignals.deviceTrustScore < 30) {
        detectedPatterns.push('UNTRUSTED_DEVICE');
      }
      if (behavioralSignals.locationTrustScore < 30) {
        detectedPatterns.push('SUSPICIOUS_LOCATION');
      }
      if (behavioralSignals.timeOfDayScore > 50) {
        detectedPatterns.push('UNUSUAL_TIME');
      }
      if (behavioralSignals.networkRiskScore > 50) {
        detectedPatterns.push('NETWORK_RISK');
      }
    }

    // Apply user behavior adjustments
    if (userProfile) {
      totalScore = this.adjustScoreByUserProfile(totalScore, userProfile);
    }

    // Apply time-decay to historical fraud signals
    if (metadata?.userId) {
      const historicalAdjustment = await this.getHistoricalRiskAdjustment(metadata.userId);
      totalScore += historicalAdjustment;
    }

    // Normalize score to 0-100
    const normalizedScore = Math.min(Math.max(totalScore, 0), 100);

    // Determine risk level
    const riskLevel = this.getRiskLevel(normalizedScore);

    // Determine recommendation
    const recommendation = this.getRecommendation(normalizedScore, riskLevel, detectedPatterns);

    // Calculate confidence with behavioral signals
    const confidence = this.calculateConfidence(detectorResults, mlResult, metadata);

    const isFraudulent = normalizedScore > 60;

    const result: FraudDetectionResult = {
      isFraudulent,
      riskScore: normalizedScore,
      riskLevel,
      detectedPatterns: [...new Set(detectedPatterns)], // Remove duplicates
      recommendation,
      confidence,
      detectorResults,
      metadata: metadata || {},
      timestamp: new Date(),
    };

    // Store result for analytics
    await this.storeResult(result);

    // Update user's risk history
    if (metadata?.userId) {
      await this.updateUserRiskHistory(metadata.userId, normalizedScore, detectedPatterns);
    }

    return result;
  }

  /**
   * Calculate real-time behavioral signals for the user
   */
  private async calculateBehavioralSignals(
    userId: string,
    metadata: Record<string, any>
  ): Promise<BehavioralSignals> {
    const [
      velocityScore,
      consistencyScore,
      deviceTrustScore,
      locationTrustScore,
      timeOfDayScore,
      networkRiskScore,
    ] = await Promise.all([
      this.calculateVelocityScore(userId, metadata),
      this.calculateConsistencyScore(userId, metadata),
      this.calculateDeviceTrustScore(userId, metadata.deviceId),
      this.calculateLocationTrustScore(userId, metadata),
      this.calculateTimeOfDayScore(metadata.timestamp || new Date()),
      this.calculateNetworkRiskScore(userId, metadata),
    ]);

    return {
      velocityScore,
      consistencyScore,
      deviceTrustScore,
      locationTrustScore,
      timeOfDayScore,
      networkRiskScore,
    };
  }

  /**
   * Calculate velocity-based risk score
   */
  private async calculateVelocityScore(
    userId: string,
    metadata: Record<string, any>
  ): Promise<number> {
    let score = 0;
    const now = Date.now();

    // Transaction velocity checks
    const minuteKey = `velocity:tx:minute:${userId}`;
    const hourKey = `velocity:tx:hour:${userId}`;
    const dayKey = `velocity:tx:day:${userId}`;

    const [minuteCount, hourCount, dayCount] = await Promise.all([
      this.redis.zcount(minuteKey, now - 60000, now),
      this.redis.zcount(hourKey, now - 3600000, now),
      this.redis.zcount(dayKey, now - 86400000, now),
    ]);

    if (minuteCount > this.VELOCITY_CONFIG.transaction.perMinute.max) {
      score += this.VELOCITY_CONFIG.transaction.perMinute.score;
    }
    if (hourCount > this.VELOCITY_CONFIG.transaction.perHour.max) {
      score += this.VELOCITY_CONFIG.transaction.perHour.score;
    }
    if (dayCount > this.VELOCITY_CONFIG.transaction.perDay.max) {
      score += this.VELOCITY_CONFIG.transaction.perDay.score;
    }

    // Amount velocity checks
    if (metadata.amount) {
      const hourAmountKey = `velocity:amount:hour:${userId}`;
      const dayAmountKey = `velocity:amount:day:${userId}`;

      const [hourAmount, dayAmount] = await Promise.all([
        this.redis.get(hourAmountKey),
        this.redis.get(dayAmountKey),
      ]);

      if (parseFloat(hourAmount || '0') > this.VELOCITY_CONFIG.amount.perHour.max) {
        score += this.VELOCITY_CONFIG.amount.perHour.score;
      }
      if (parseFloat(dayAmount || '0') > this.VELOCITY_CONFIG.amount.perDay.max) {
        score += this.VELOCITY_CONFIG.amount.perDay.score;
      }
    }

    // Track current transaction for future velocity checks
    const txId = `${now}:${Math.random().toString(36).substr(2, 9)}`;
    await Promise.all([
      this.redis.zadd(minuteKey, now, txId),
      this.redis.zadd(hourKey, now, txId),
      this.redis.zadd(dayKey, now, txId),
      this.redis.expire(minuteKey, 120),
      this.redis.expire(hourKey, 3700),
      this.redis.expire(dayKey, 86500),
    ]);

    return Math.min(score, 100);
  }

  /**
   * Calculate behavioral consistency score (lower = more suspicious)
   */
  private async calculateConsistencyScore(
    userId: string,
    metadata: Record<string, any>
  ): Promise<number> {
    // Higher score = more consistent (less risky)
    let consistencyScore = 100;

    // Check if current behavior matches historical patterns
    const userPatternKey = `user:patterns:${userId}`;
    const patterns = await this.redis.hgetall(userPatternKey);

    if (Object.keys(patterns).length === 0) {
      // New user - return neutral score
      return 50;
    }

    // Check typical transaction amount
    if (metadata.amount && patterns.avgAmount) {
      const avgAmount = parseFloat(patterns.avgAmount);
      const stdDev = parseFloat(patterns.amountStdDev || '100');
      const zScore = Math.abs(metadata.amount - avgAmount) / Math.max(stdDev, 1);

      if (zScore > 3) {
        consistencyScore -= 30;
      } else if (zScore > 2) {
        consistencyScore -= 15;
      }
    }

    // Check typical time of activity
    if (patterns.typicalHours) {
      const currentHour = new Date().getUTCHours();
      const typicalHours = JSON.parse(patterns.typicalHours);
      if (!typicalHours.includes(currentHour)) {
        consistencyScore -= 15;
      }
    }

    // Check typical location
    if (metadata.latitude && metadata.longitude && patterns.typicalLocation) {
      const typicalLoc = JSON.parse(patterns.typicalLocation);
      const distance = this.calculateDistance(
        typicalLoc.lat, typicalLoc.lng,
        metadata.latitude, metadata.longitude
      );

      if (distance > 100) { // More than 100km from typical location
        consistencyScore -= 25;
      } else if (distance > 50) {
        consistencyScore -= 10;
      }
    }

    return Math.max(consistencyScore, 0);
  }

  /**
   * Calculate device trust score
   */
  private async calculateDeviceTrustScore(
    userId: string,
    deviceId?: string
  ): Promise<number> {
    if (!deviceId) {
      return 30; // Unknown device = suspicious
    }

    let trustScore = 100;

    // Check if device is known for this user
    const userDevicesKey = `user:devices:${userId}`;
    const isKnownDevice = await this.redis.sismember(userDevicesKey, deviceId);

    if (!isKnownDevice) {
      trustScore -= 30; // New device
    }

    // Check if device is associated with multiple users
    const deviceUsersKey = `device:users:${deviceId}`;
    const userCount = await this.redis.scard(deviceUsersKey);

    if (userCount > this.VELOCITY_CONFIG.device.maxUsersPerDevice.max) {
      trustScore -= 40;
    } else if (userCount > 3) {
      trustScore -= 20;
    }

    // Check device reputation
    const deviceRepKey = `device:reputation:${deviceId}`;
    const reputation = await this.redis.get(deviceRepKey);
    if (reputation) {
      const repScore = parseFloat(reputation);
      if (repScore < 0.3) {
        trustScore -= 30;
      } else if (repScore < 0.5) {
        trustScore -= 15;
      }
    }

    // Check if device is blacklisted
    const isBlacklisted = await this.redis.sismember('device:blacklist', deviceId);
    if (isBlacklisted) {
      trustScore = 0;
    }

    return Math.max(trustScore, 0);
  }

  /**
   * Calculate location trust score
   */
  private async calculateLocationTrustScore(
    userId: string,
    metadata: Record<string, any>
  ): Promise<number> {
    if (!metadata.latitude || !metadata.longitude) {
      return 50; // Unknown location = neutral
    }

    let trustScore = 100;

    // Check for impossible travel
    const lastLocationKey = `user:lastlocation:${userId}`;
    const lastLocation = await this.redis.get(lastLocationKey);

    if (lastLocation) {
      const last = JSON.parse(lastLocation);
      const distance = this.calculateDistance(
        last.lat, last.lng,
        metadata.latitude, metadata.longitude
      );
      const timeDiff = (Date.now() - last.timestamp) / (1000 * 60 * 60); // hours

      if (timeDiff > 0) {
        const speed = distance / timeDiff; // km/hr

        if (speed > this.VELOCITY_CONFIG.location.maxDistancePerHour.max) {
          trustScore -= 50; // Impossible travel
        } else if (speed > 300) {
          trustScore -= 25; // Very fast travel
        }
      }
    }

    // Update last location
    await this.redis.setex(lastLocationKey, 86400, JSON.stringify({
      lat: metadata.latitude,
      lng: metadata.longitude,
      timestamp: Date.now(),
    }));

    // Check if location is in high-risk area
    if (metadata.country) {
      const highRiskCountries = ['NG', 'GH', 'KE', 'VE', 'PH', 'ID', 'RU', 'UA'];
      if (highRiskCountries.includes(metadata.country.toUpperCase())) {
        trustScore -= 20;
      }
    }

    return Math.max(trustScore, 0);
  }

  /**
   * Calculate time-of-day risk score
   */
  private calculateTimeOfDayScore(timestamp: Date): number {
    const hour = timestamp.getUTCHours();

    // High risk hours: 2 AM - 5 AM
    if (hour >= 2 && hour < 5) {
      return 60;
    }

    // Medium risk hours: 1 AM - 2 AM, 5 AM - 6 AM
    if ((hour >= 1 && hour < 2) || (hour >= 5 && hour < 6)) {
      return 30;
    }

    return 0;
  }

  /**
   * Calculate network/relationship risk score
   */
  private async calculateNetworkRiskScore(
    userId: string,
    metadata: Record<string, any>
  ): Promise<number> {
    let riskScore = 0;

    // Check if user is connected to known fraudsters
    const userNetworkKey = `user:network:${userId}`;
    const networkUsers = await this.redis.smembers(userNetworkKey);

    for (const connectedUser of networkUsers) {
      const connectedRisk = await this.redis.get(`user:risk:score:${connectedUser}`);
      if (connectedRisk && parseFloat(connectedRisk) > 70) {
        riskScore += 20;
        break; // One high-risk connection is enough to flag
      }
    }

    // Check if IP is associated with fraud
    if (metadata.ipAddress) {
      const ipFraudScore = await this.redis.get(`ip:fraud:score:${metadata.ipAddress}`);
      if (ipFraudScore) {
        riskScore += Math.min(parseFloat(ipFraudScore) * 0.5, 30);
      }
    }

    return Math.min(riskScore, 100);
  }

  /**
   * Aggregate behavioral signals into a single score
   */
  private aggregateBehavioralScore(signals: BehavioralSignals): number {
    // Weight each signal type
    const weights = {
      velocity: 0.25,
      consistency: 0.20,
      device: 0.20,
      location: 0.15,
      timeOfDay: 0.10,
      network: 0.10,
    };

    // For consistency and device trust, invert (higher = less risky)
    const score =
      signals.velocityScore * weights.velocity +
      (100 - signals.consistencyScore) * weights.consistency +
      (100 - signals.deviceTrustScore) * weights.device +
      (100 - signals.locationTrustScore) * weights.location +
      signals.timeOfDayScore * weights.timeOfDay +
      signals.networkRiskScore * weights.network;

    return score;
  }

  /**
   * Get historical risk adjustment with time decay
   */
  private async getHistoricalRiskAdjustment(userId: string): Promise<number> {
    const historyKey = `user:fraud:history:${userId}`;
    const history = await this.redis.zrange(historyKey, 0, -1, 'WITHSCORES');

    if (history.length === 0) {
      return 0;
    }

    let weightedSum = 0;
    let totalWeight = 0;
    const now = Date.now();

    for (let i = 0; i < history.length; i += 2) {
      const data = JSON.parse(history[i]);
      const timestamp = parseFloat(history[i + 1]);

      // Apply time decay
      const daysSince = (now - timestamp) / (1000 * 60 * 60 * 24);
      const decayFactor = Math.pow(0.5, daysSince / TIME_DECAY_HALF_LIFE_DAYS);

      weightedSum += data.score * decayFactor;
      totalWeight += decayFactor;
    }

    if (totalWeight === 0) {
      return 0;
    }

    // Return weighted average, scaled to have max impact of 20 points
    return (weightedSum / totalWeight) * 0.2;
  }

  /**
   * Update user's risk history for time-decay analysis
   */
  private async updateUserRiskHistory(
    userId: string,
    score: number,
    patterns: string[]
  ): Promise<void> {
    if (score < 30) {
      return; // Don't store low-risk events
    }

    const historyKey = `user:fraud:history:${userId}`;
    const now = Date.now();

    await this.redis.zadd(historyKey, now, JSON.stringify({
      score,
      patterns,
      timestamp: now,
    }));

    // Keep only last 100 events and 90 days
    await this.redis.zremrangebyrank(historyKey, 0, -101);
    const cutoff = now - (90 * 24 * 60 * 60 * 1000);
    await this.redis.zremrangebyscore(historyKey, 0, cutoff);
    await this.redis.expire(historyKey, 86400 * 90);
  }

  /**
   * Haversine formula for distance calculation
   */
  private calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371; // Earth's radius in km
    const dLat = this.toRad(lat2 - lat1);
    const dLon = this.toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(this.toRad(lat1)) * Math.cos(this.toRad(lat2)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  private toRad(deg: number): number {
    return deg * (Math.PI / 180);
  }

  private getDetectorWeight(detectorName: string): number {
    switch (detectorName) {
      case 'PaymentFraudDetector':
        return this.WEIGHTS.paymentFraud;
      case 'AccountFraudDetector':
      case 'RatingManipulationDetector':
        return this.WEIGHTS.accountFraud;
      case 'TripFraudDetector':
        return this.WEIGHTS.tripFraud;
      case 'PromoAbuseDetector':
        return this.WEIGHTS.promoAbuse;
      case 'BotDetector':
        return this.WEIGHTS.botDetection;
      default:
        return 0.05;
    }
  }

  private adjustScoreByUserProfile(score: number, profile: UserBehaviorProfile): number {
    let adjustedScore = score;

    // Adjust based on trust score
    const trustAdjustment = (1 - profile.trustScore) * 10;
    adjustedScore += trustAdjustment;

    // Adjust based on account age
    if (profile.accountAge < 7) {
      // New accounts get higher scores
      adjustedScore += 15 - (profile.accountAge * 2);
    } else if (profile.accountAge > 180) {
      // Old accounts get lower scores
      adjustedScore -= 10;
    }

    // Adjust based on total trips
    if (profile.totalTrips < 5) {
      adjustedScore += 10;
    } else if (profile.totalTrips > 100) {
      adjustedScore -= 15;
    }

    // Adjust based on risk factors
    adjustedScore += profile.riskFactors.length * 5;

    return adjustedScore;
  }

  private getRiskLevel(score: number): 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' {
    if (score >= 80) return 'CRITICAL';
    if (score >= 60) return 'HIGH';
    if (score >= 40) return 'MEDIUM';
    return 'LOW';
  }

  private getRecommendation(
    score: number,
    riskLevel: string,
    patterns: string[]
  ): 'ALLOW' | 'REVIEW' | 'BLOCK' | 'CHALLENGE' {
    // Critical patterns that warrant immediate blocking
    const criticalPatterns = [
      'GPS_SPOOFING',
      'CREDENTIAL_STUFFING',
      'ACCOUNT_TAKEOVER',
      'BIN_ATTACK',
    ];

    if (patterns.some(p => criticalPatterns.includes(p))) {
      return 'BLOCK';
    }

    if (score >= 80) {
      return 'BLOCK';
    }

    if (score >= 60) {
      return 'REVIEW';
    }

    if (score >= 40) {
      return 'CHALLENGE'; // Require additional verification
    }

    return 'ALLOW';
  }

  private calculateConfidence(
    detectorResults: DetectorResult[],
    mlResult?: AnomalyDetectionOutput,
    metadata?: Record<string, any>
  ): number {
    // Confidence is based on agreement between different detectors
    const triggeredDetectors = detectorResults.filter(r => r.triggered).length;
    let totalSignals = detectorResults.length;

    // Add ML as a signal
    if (mlResult) {
      totalSignals += 1;
    }

    // Add behavioral signals as additional confirmation
    if (metadata?.userId) {
      totalSignals += 1; // Behavioral analysis counts as one signal
    }

    if (totalSignals === 0) return 0;

    let confidenceBoosts = 0;
    let baseConfidence = triggeredDetectors / totalSignals;

    // Boost confidence if ML and rule-based systems agree
    if (mlResult?.isAnomaly && triggeredDetectors > 0) {
      confidenceBoosts += 0.15;
    }

    // Boost confidence if multiple different detector types agree
    const uniqueDetectorTypes = new Set(
      detectorResults.filter(r => r.triggered).map(r => r.detectorName)
    );
    if (uniqueDetectorTypes.size >= 2) {
      confidenceBoosts += 0.10;
    }
    if (uniqueDetectorTypes.size >= 3) {
      confidenceBoosts += 0.10;
    }

    // Boost confidence based on evidence quality
    const evidenceCount = detectorResults.reduce((sum, r) => {
      return sum + Object.keys(r.evidence || {}).length;
    }, 0);
    if (evidenceCount > 5) {
      confidenceBoosts += 0.05;
    }

    return Math.min(baseConfidence + confidenceBoosts, 1.0);
  }

  private async storeResult(result: FraudDetectionResult): Promise<void> {
    const key = `fraud:result:${Date.now()}`;
    await this.redis.setex(
      key,
      86400 * 30, // 30 days
      JSON.stringify(result)
    );

    // Store in time-series for analytics
    const scoreKey = `fraud:scores:${new Date().toISOString().split('T')[0]}`;
    await this.redis.zadd(scoreKey, result.riskScore, key);
    await this.redis.expire(scoreKey, 86400 * 90); // 90 days
  }

  async getUserRiskProfile(userId: string): Promise<UserBehaviorProfile> {
    const cacheKey = `user:risk-profile:${userId}`;
    const cached = await this.redis.get(cacheKey);

    if (cached) {
      return JSON.parse(cached);
    }

    // Calculate profile from historical data
    const profile = await this.calculateUserProfile(userId);

    // Cache for 1 hour
    await this.redis.setex(cacheKey, 3600, JSON.stringify(profile));

    return profile;
  }

  private async calculateUserProfile(userId: string): Promise<UserBehaviorProfile> {
    // Get user's historical data from Redis
    const userDataKey = `user:data:${userId}`;
    const userData = await this.redis.hgetall(userDataKey);

    const accountCreated = userData.accountCreated
      ? new Date(userData.accountCreated)
      : new Date();
    const accountAge = Math.floor(
      (Date.now() - accountCreated.getTime()) / (1000 * 60 * 60 * 24)
    );

    // Get trip statistics
    const totalTrips = parseInt(userData.totalTrips || '0', 10);
    const totalSpent = parseFloat(userData.totalSpent || '0');
    const avgTripAmount = totalTrips > 0 ? totalSpent / totalTrips : 0;

    // Calculate trust score based on various factors
    const trustScore = this.calculateTrustScore({
      accountAge,
      totalTrips,
      totalSpent,
      verifiedEmail: userData.verifiedEmail === 'true',
      verifiedPhone: userData.verifiedPhone === 'true',
      completedProfile: userData.completedProfile === 'true',
    });

    return {
      userId,
      avgTripFrequency: totalTrips / Math.max(accountAge, 1),
      avgTripDistance: parseFloat(userData.avgTripDistance || '0'),
      avgTripAmount,
      commonLocations: [], // Would be populated from historical data
      commonPaymentMethods: [], // Would be populated from historical data
      commonDevices: [], // Would be populated from historical data
      accountAge,
      totalTrips,
      totalSpent,
      lastActivity: new Date(userData.lastActivity || Date.now()),
      riskFactors: this.identifyRiskFactors(userData),
      trustScore,
    };
  }

  private calculateTrustScore(factors: {
    accountAge: number;
    totalTrips: number;
    totalSpent: number;
    verifiedEmail: boolean;
    verifiedPhone: boolean;
    completedProfile: boolean;
  }): number {
    let score = 0;

    // Account age contribution (max 0.3)
    score += Math.min(factors.accountAge / 365, 1) * 0.3;

    // Trip history contribution (max 0.3)
    score += Math.min(factors.totalTrips / 50, 1) * 0.3;

    // Spending contribution (max 0.2)
    score += Math.min(factors.totalSpent / 1000, 1) * 0.2;

    // Verification contribution (max 0.2)
    if (factors.verifiedEmail) score += 0.07;
    if (factors.verifiedPhone) score += 0.07;
    if (factors.completedProfile) score += 0.06;

    return Math.min(score, 1);
  }

  private identifyRiskFactors(userData: Record<string, string>): string[] {
    const riskFactors: string[] = [];

    if (userData.hasDisputes === 'true') {
      riskFactors.push('has_disputes');
    }

    if (userData.hasChargebacks === 'true') {
      riskFactors.push('has_chargebacks');
    }

    if (userData.multipleAccounts === 'true') {
      riskFactors.push('multiple_accounts');
    }

    if (userData.verifiedEmail !== 'true') {
      riskFactors.push('unverified_email');
    }

    if (userData.verifiedPhone !== 'true') {
      riskFactors.push('unverified_phone');
    }

    return riskFactors;
  }

  async updateUserRiskFactors(userId: string, riskFactors: string[]): Promise<void> {
    const userDataKey = `user:data:${userId}`;
    await this.redis.hset(userDataKey, 'riskFactors', JSON.stringify(riskFactors));

    // Invalidate cache
    await this.redis.del(`user:risk-profile:${userId}`);
  }

  async getRiskTrend(timeframe: 'hour' | 'day' | 'week' = 'day'): Promise<any> {
    const now = new Date();
    const scores: { timestamp: string; avgScore: number; count: number }[] = [];

    let intervals: Date[] = [];
    if (timeframe === 'hour') {
      // Last 24 hours
      for (let i = 23; i >= 0; i--) {
        const time = new Date(now);
        time.setHours(now.getHours() - i);
        intervals.push(time);
      }
    } else if (timeframe === 'day') {
      // Last 30 days
      for (let i = 29; i >= 0; i--) {
        const time = new Date(now);
        time.setDate(now.getDate() - i);
        intervals.push(time);
      }
    } else {
      // Last 12 weeks
      for (let i = 11; i >= 0; i--) {
        const time = new Date(now);
        time.setDate(now.getDate() - (i * 7));
        intervals.push(time);
      }
    }

    for (const interval of intervals) {
      const key = `fraud:scores:${interval.toISOString().split('T')[0]}`;
      const results = await this.redis.zrange(key, 0, -1, 'WITHSCORES');

      if (results.length > 0) {
        let totalScore = 0;
        for (let i = 1; i < results.length; i += 2) {
          totalScore += parseFloat(results[i]);
        }
        const count = results.length / 2;
        scores.push({
          timestamp: interval.toISOString(),
          avgScore: totalScore / count,
          count,
        });
      } else {
        scores.push({
          timestamp: interval.toISOString(),
          avgScore: 0,
          count: 0,
        });
      }
    }

    return scores;
  }
}
