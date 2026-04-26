import { Redis } from 'ioredis';
import pino from 'pino';
import {
  PaymentEvent,
  DetectorResult,
  TimeWindowAggregation,
  GeoLocation,
} from '../types';

const logger = pino({ name: 'payment-fraud-detector' });

// High-risk BIN ranges (first 6 digits of card numbers)
const HIGH_RISK_BIN_PREFIXES = [
  '400000', // Test cards
  '411111', // Test cards
  '555555', // Known fraud patterns
];

// High-risk countries for payment fraud (ISO country codes)
const HIGH_RISK_COUNTRIES = ['NG', 'GH', 'KE', 'VE', 'PH', 'ID', 'RU', 'UA', 'BY'];

// Proxy/VPN detection IP ranges (sample - in production use IP intelligence service)
const KNOWN_VPN_ASN = ['AS174', 'AS209', 'AS2914', 'AS3356'];

export class PaymentFraudDetector {
  private redis: Redis;

  // Configurable thresholds
  private readonly VELOCITY_WINDOW = 3600; // 1 hour in seconds
  private readonly DAILY_VELOCITY_WINDOW = 86400; // 24 hours in seconds
  private readonly SUSPICIOUS_AMOUNT_THRESHOLD = 500;
  private readonly MAX_ATTEMPTS_PER_HOUR = 10;
  private readonly MAX_ATTEMPTS_PER_DAY = 30;
  private readonly MAX_FAILED_ATTEMPTS = 3;
  private readonly MAX_AMOUNT_PER_HOUR = 2000;
  private readonly MAX_AMOUNT_PER_DAY = 10000;
  private readonly MAX_UNIQUE_CARDS_PER_HOUR = 3;
  private readonly MAX_DEVICES_PER_USER = 5;
  private readonly GEOGRAPHIC_VELOCITY_THRESHOLD_KM = 500; // Max km/hr for location changes

  constructor(redis: Redis) {
    this.redis = redis;
  }

  async detect(event: PaymentEvent): Promise<DetectorResult> {
    const patterns: string[] = [];
    const evidence: Record<string, any> = {};
    let score = 0;

    // Store payment data for future velocity checks
    await this.storePaymentData(event);

    // Check velocity patterns (enhanced with daily limits)
    const velocityCheck = await this.checkVelocity(event);
    if (velocityCheck.suspicious) {
      patterns.push('HIGH_VELOCITY');
      evidence.velocity = velocityCheck;
      score += velocityCheck.severity === 'critical' ? 45 : 30;
    }

    // Check for suspicious amounts
    const amountCheck = this.checkSuspiciousAmount(event.amount);
    if (amountCheck.suspicious) {
      patterns.push('SUSPICIOUS_AMOUNT');
      evidence.amount = amountCheck;
      score += amountCheck.severity === 'high' ? 25 : 15;
    }

    // Check for amount anomaly (compared to user history)
    const amountAnomalyCheck = await this.checkAmountAnomaly(event);
    if (amountAnomalyCheck.suspicious) {
      patterns.push('AMOUNT_ANOMALY');
      evidence.amountAnomaly = amountAnomalyCheck;
      score += 30;
    }

    // Check for card testing patterns
    const cardTestingCheck = await this.checkCardTesting(event);
    if (cardTestingCheck.suspicious) {
      patterns.push('CARD_TESTING');
      evidence.cardTesting = cardTestingCheck;
      score += 40;
    }

    // Check for BIN attacks
    if (event.cardBin) {
      const binCheck = await this.checkBinAttack(event.cardBin);
      if (binCheck.suspicious) {
        patterns.push('BIN_ATTACK');
        evidence.binAttack = binCheck;
        score += 35;
      }

      // Check for high-risk BIN
      const highRiskBinCheck = this.checkHighRiskBin(event.cardBin);
      if (highRiskBinCheck.suspicious) {
        patterns.push('HIGH_RISK_BIN');
        evidence.highRiskBin = highRiskBinCheck;
        score += 20;
      }
    }

    // Check for multiple payment methods from same user
    const multiPaymentCheck = await this.checkMultiplePaymentMethods(event.userId);
    if (multiPaymentCheck.suspicious) {
      patterns.push('MULTIPLE_PAYMENT_METHODS');
      evidence.multiplePaymentMethods = multiPaymentCheck;
      score += 25;
    }

    // Check for unusual IP patterns
    const ipCheck = await this.checkSuspiciousIP(event.ipAddress);
    if (ipCheck.suspicious) {
      patterns.push('SUSPICIOUS_IP');
      evidence.ipCheck = ipCheck;
      score += ipCheck.blacklisted ? 40 : 15;
    }

    // Geographic anomaly detection
    const geoCheck = await this.checkGeographicAnomaly(event);
    if (geoCheck.suspicious) {
      patterns.push('GEOGRAPHIC_ANOMALY');
      evidence.geographicAnomaly = geoCheck;
      score += geoCheck.impossibleTravel ? 50 : 25;
    }

    // Device fingerprinting validation
    if (event.deviceId) {
      const deviceCheck = await this.checkDeviceFingerprint(event);
      if (deviceCheck.suspicious) {
        patterns.push('DEVICE_FINGERPRINT_ANOMALY');
        evidence.deviceFingerprint = deviceCheck;
        score += deviceCheck.severity === 'high' ? 35 : 20;
      }
    }

    // Check for round amount fraud
    if (this.isRoundAmount(event.amount)) {
      patterns.push('ROUND_AMOUNT');
      evidence.roundAmount = { amount: event.amount };
      score += 10;
    }

    // Check payment method changes
    const paymentMethodChange = await this.checkPaymentMethodChange(event);
    if (paymentMethodChange.suspicious) {
      patterns.push('PAYMENT_METHOD_CHANGE');
      evidence.paymentMethodChange = paymentMethodChange;
      score += 15;
    }

    // Check for time-based anomalies (unusual hours)
    const timeCheck = this.checkTimeAnomaly(event);
    if (timeCheck.suspicious) {
      patterns.push('UNUSUAL_TIME');
      evidence.timeAnomaly = timeCheck;
      score += 10;
    }

    // Check for cross-border transactions
    const crossBorderCheck = await this.checkCrossBorderTransaction(event);
    if (crossBorderCheck.suspicious) {
      patterns.push('CROSS_BORDER_TRANSACTION');
      evidence.crossBorder = crossBorderCheck;
      score += crossBorderCheck.highRiskCountry ? 30 : 15;
    }

    const triggered = score > 50;

    if (triggered) {
      logger.warn({
        event: 'payment-fraud-detected',
        paymentId: event.paymentId,
        userId: event.userId,
        score,
        patterns,
      });

      // Store fraud signal for user risk profile
      await this.storeFraudSignal(event.userId, score, patterns);
    }

    return {
      detectorName: 'PaymentFraudDetector',
      score,
      triggered,
      patterns,
      evidence,
    };
  }

  private async checkVelocity(event: PaymentEvent): Promise<any> {
    const hourlyKey = `payment:velocity:hour:${event.userId}`;
    const dailyKey = `payment:velocity:day:${event.userId}`;
    const now = Date.now();
    const hourWindowStart = now - this.VELOCITY_WINDOW * 1000;
    const dayWindowStart = now - this.DAILY_VELOCITY_WINDOW * 1000;

    // Add current transaction to both windows
    await this.redis.zadd(hourlyKey, now, event.paymentId);
    await this.redis.zadd(dailyKey, now, event.paymentId);
    await this.redis.expire(hourlyKey, this.VELOCITY_WINDOW);
    await this.redis.expire(dailyKey, this.DAILY_VELOCITY_WINDOW);

    // Count transactions in windows
    const hourlyCount = await this.redis.zcount(hourlyKey, hourWindowStart, now);
    const dailyCount = await this.redis.zcount(dailyKey, dayWindowStart, now);

    // Get amount aggregations from stored data
    const hourlyAmountKey = `payment:amount:hour:${event.userId}`;
    const dailyAmountKey = `payment:amount:day:${event.userId}`;

    const hourlyAmount = parseFloat(await this.redis.get(hourlyAmountKey) || '0') + event.amount;
    const dailyAmount = parseFloat(await this.redis.get(dailyAmountKey) || '0') + event.amount;

    // Update amount tracking
    await this.redis.setex(hourlyAmountKey, this.VELOCITY_WINDOW, hourlyAmount.toString());
    await this.redis.setex(dailyAmountKey, this.DAILY_VELOCITY_WINDOW, dailyAmount.toString());

    // Check unique cards used
    const cardKey = `payment:cards:hour:${event.userId}`;
    if (event.cardBin && event.cardLastFour) {
      await this.redis.sadd(cardKey, `${event.cardBin}:${event.cardLastFour}`);
      await this.redis.expire(cardKey, this.VELOCITY_WINDOW);
    }
    const uniqueCardsCount = await this.redis.scard(cardKey);

    // Determine severity based on violations
    let severity: 'normal' | 'medium' | 'critical' = 'normal';
    const violations: string[] = [];

    if (hourlyCount > this.MAX_ATTEMPTS_PER_HOUR) {
      violations.push('hourly_count_exceeded');
      severity = 'medium';
    }
    if (dailyCount > this.MAX_ATTEMPTS_PER_DAY) {
      violations.push('daily_count_exceeded');
      severity = 'critical';
    }
    if (hourlyAmount > this.MAX_AMOUNT_PER_HOUR) {
      violations.push('hourly_amount_exceeded');
      severity = 'medium';
    }
    if (dailyAmount > this.MAX_AMOUNT_PER_DAY) {
      violations.push('daily_amount_exceeded');
      severity = 'critical';
    }
    if (uniqueCardsCount > this.MAX_UNIQUE_CARDS_PER_HOUR) {
      violations.push('too_many_cards');
      severity = severity === 'critical' ? 'critical' : 'medium';
    }

    const suspicious = violations.length > 0;

    return {
      suspicious,
      severity,
      violations,
      hourlyCount,
      dailyCount,
      hourlyAmount,
      dailyAmount,
      uniqueCardsCount,
      thresholds: {
        maxAttemptsPerHour: this.MAX_ATTEMPTS_PER_HOUR,
        maxAttemptsPerDay: this.MAX_ATTEMPTS_PER_DAY,
        maxAmountPerHour: this.MAX_AMOUNT_PER_HOUR,
        maxAmountPerDay: this.MAX_AMOUNT_PER_DAY,
      },
    };
  }

  private checkSuspiciousAmount(amount: number): any {
    // Check for amounts just below common fraud detection thresholds
    const suspiciousThresholds = [
      { threshold: 499, reason: 'just_below_500' },
      { threshold: 999, reason: 'just_below_1000' },
      { threshold: 1999, reason: 'just_below_2000' },
      { threshold: 2499, reason: 'just_below_2500' },
      { threshold: 4999, reason: 'just_below_5000' },
      { threshold: 9999, reason: 'just_below_10000' },
    ];

    for (const { threshold, reason } of suspiciousThresholds) {
      if (Math.abs(amount - threshold) < 5) {
        return {
          suspicious: true,
          severity: threshold >= 2000 ? 'high' : 'medium',
          reason,
          amount,
          nearestThreshold: threshold,
        };
      }
    }

    // Check for very high amounts
    if (amount > 5000) {
      return {
        suspicious: true,
        severity: 'high',
        reason: 'very_high_amount',
        amount,
      };
    }

    return { suspicious: false };
  }

  private async checkAmountAnomaly(event: PaymentEvent): Promise<any> {
    const userAmountsKey = `user:payment:amounts:${event.userId}`;

    // Get user's historical payment amounts
    const historicalAmounts = await this.redis.lrange(userAmountsKey, 0, 99);

    if (historicalAmounts.length < 5) {
      // Not enough history to determine anomaly
      return { suspicious: false, reason: 'insufficient_history' };
    }

    const amounts = historicalAmounts.map(a => parseFloat(a));
    const mean = amounts.reduce((a, b) => a + b, 0) / amounts.length;
    const stdDev = Math.sqrt(
      amounts.reduce((sum, a) => sum + Math.pow(a - mean, 2), 0) / amounts.length
    );

    // Z-score calculation
    const zScore = stdDev > 0 ? (event.amount - mean) / stdDev : 0;

    // If z-score > 3, it's an anomaly (amount is more than 3 std deviations from mean)
    const suspicious = Math.abs(zScore) > 3;

    return {
      suspicious,
      zScore,
      userMeanAmount: mean,
      userStdDev: stdDev,
      currentAmount: event.amount,
      historicalCount: amounts.length,
    };
  }

  private async checkCardTesting(event: PaymentEvent): Promise<any> {
    const key = `card:testing:${event.cardBin}:${event.cardLastFour}`;
    const now = Date.now();
    const windowStart = now - 300000; // 5 minutes

    await this.redis.zadd(key, now, event.paymentId);
    await this.redis.expire(key, 300);

    const attempts = await this.redis.zcount(key, windowStart, now);
    const suspicious = attempts > this.MAX_FAILED_ATTEMPTS;

    return {
      suspicious,
      attempts,
      threshold: this.MAX_FAILED_ATTEMPTS,
    };
  }

  private async checkBinAttack(bin: string): Promise<any> {
    const key = `bin:attack:${bin}`;
    const now = Date.now();
    const windowStart = now - 600000; // 10 minutes

    await this.redis.zadd(key, now, `${now}`);
    await this.redis.expire(key, 600);

    const count = await this.redis.zcount(key, windowStart, now);
    const suspicious = count > 20; // More than 20 attempts with same BIN

    return {
      suspicious,
      count,
      threshold: 20,
    };
  }

  private async checkMultiplePaymentMethods(userId: string): Promise<any> {
    const key = `user:payment-methods:${userId}`;
    const now = Date.now();
    const windowStart = now - 86400000; // 24 hours

    const count = await this.redis.zcount(key, windowStart, now);
    const suspicious = count > 5; // More than 5 different payment methods

    return {
      suspicious,
      count,
      threshold: 5,
    };
  }

  private async checkSuspiciousIP(ipAddress: string): Promise<any> {
    // Check if IP is in blacklist
    const blacklisted = await this.redis.sismember('ip:blacklist', ipAddress);

    // Check IP velocity
    const key = `ip:velocity:${ipAddress}`;
    const now = Date.now();
    const windowStart = now - 3600000; // 1 hour

    const count = await this.redis.zcount(key, windowStart, now);

    const suspicious = blacklisted === 1 || count > 50;

    return {
      suspicious,
      blacklisted: blacklisted === 1,
      count,
    };
  }

  private isRoundAmount(amount: number): boolean {
    // Check if amount is a round number (e.g., 100, 200, 500)
    return amount % 100 === 0 && amount >= 100;
  }

  private async checkPaymentMethodChange(event: PaymentEvent): Promise<any> {
    const key = `user:last-payment:${event.userId}`;
    const lastPayment = await this.redis.get(key);

    if (!lastPayment) {
      await this.redis.setex(key, 86400, event.paymentMethod);
      return { suspicious: false };
    }

    const suspicious = lastPayment !== event.paymentMethod;
    await this.redis.setex(key, 86400, event.paymentMethod);

    return {
      suspicious,
      previousMethod: lastPayment,
      currentMethod: event.paymentMethod,
    };
  }

  // =====================================
  // NEW ENHANCED DETECTION METHODS
  // =====================================

  private async storePaymentData(event: PaymentEvent): Promise<void> {
    // Store payment for velocity checks
    const paymentKey = `payment:${event.paymentId}`;
    await this.redis.setex(paymentKey, this.DAILY_VELOCITY_WINDOW, JSON.stringify({
      amount: event.amount,
      timestamp: event.timestamp,
      ipAddress: event.ipAddress,
      deviceId: event.deviceId,
    }));

    // Store amount for historical analysis
    const amountHistoryKey = `user:payment:amounts:${event.userId}`;
    await this.redis.lpush(amountHistoryKey, event.amount.toString());
    await this.redis.ltrim(amountHistoryKey, 0, 99); // Keep last 100
    await this.redis.expire(amountHistoryKey, 86400 * 90); // 90 days

    // Store location data
    if (event.metadata?.latitude && event.metadata?.longitude) {
      const locationKey = `user:payment:locations:${event.userId}`;
      await this.redis.zadd(locationKey, Date.now(), JSON.stringify({
        lat: event.metadata.latitude,
        lng: event.metadata.longitude,
        ip: event.ipAddress,
        timestamp: Date.now(),
      }));
      await this.redis.expire(locationKey, 86400 * 7); // 7 days
    }
  }

  private checkHighRiskBin(bin: string): any {
    const isHighRisk = HIGH_RISK_BIN_PREFIXES.some(prefix => bin.startsWith(prefix));

    return {
      suspicious: isHighRisk,
      bin,
      reason: isHighRisk ? 'known_high_risk_bin' : null,
    };
  }

  private async checkGeographicAnomaly(event: PaymentEvent): Promise<any> {
    const locationKey = `user:payment:locations:${event.userId}`;
    const recentLocations = await this.redis.zrange(locationKey, -5, -1);

    if (recentLocations.length === 0 || !event.metadata?.latitude) {
      return { suspicious: false, reason: 'no_location_history' };
    }

    const currentLocation = {
      lat: event.metadata.latitude,
      lng: event.metadata.longitude,
      timestamp: Date.now(),
    };

    // Check for impossible travel
    for (const locStr of recentLocations) {
      const prevLocation = JSON.parse(locStr);
      const distance = this.calculateDistance(
        prevLocation.lat, prevLocation.lng,
        currentLocation.lat, currentLocation.lng
      );
      const timeDiffHours = (currentLocation.timestamp - prevLocation.timestamp) / (1000 * 60 * 60);

      if (timeDiffHours > 0) {
        const speed = distance / timeDiffHours; // km/hr

        if (speed > this.GEOGRAPHIC_VELOCITY_THRESHOLD_KM) {
          return {
            suspicious: true,
            impossibleTravel: true,
            speed,
            distance,
            timeDiffHours,
            threshold: this.GEOGRAPHIC_VELOCITY_THRESHOLD_KM,
            previousLocation: prevLocation,
            currentLocation,
          };
        }
      }
    }

    // Check for country change
    const countryKey = `user:country:${event.userId}`;
    const lastCountry = await this.redis.get(countryKey);
    const currentCountry = event.metadata?.country;

    if (lastCountry && currentCountry && lastCountry !== currentCountry) {
      return {
        suspicious: true,
        impossibleTravel: false,
        countryChange: true,
        previousCountry: lastCountry,
        currentCountry,
      };
    }

    if (currentCountry) {
      await this.redis.setex(countryKey, 86400 * 30, currentCountry);
    }

    return { suspicious: false };
  }

  private async checkDeviceFingerprint(event: PaymentEvent): Promise<any> {
    const indicators: string[] = [];
    let severity: 'low' | 'medium' | 'high' = 'low';

    // Check if device is known for this user
    const userDevicesKey = `user:devices:${event.userId}`;
    const isKnownDevice = await this.redis.sismember(userDevicesKey, event.deviceId!);

    if (!isKnownDevice) {
      // New device - check how many devices user has
      const deviceCount = await this.redis.scard(userDevicesKey);

      if (deviceCount >= this.MAX_DEVICES_PER_USER) {
        indicators.push('too_many_devices');
        severity = 'medium';
      }

      // Add device to user's devices
      await this.redis.sadd(userDevicesKey, event.deviceId!);
      await this.redis.expire(userDevicesKey, 86400 * 30);

      indicators.push('new_device');
    }

    // Check if device is used by multiple users
    const deviceUsersKey = `device:users:${event.deviceId}`;
    await this.redis.sadd(deviceUsersKey, event.userId);
    await this.redis.expire(deviceUsersKey, 86400 * 30);

    const usersOnDevice = await this.redis.scard(deviceUsersKey);
    if (usersOnDevice > 3) {
      indicators.push('device_shared_by_many_users');
      severity = 'high';
    }

    // Check if device is blacklisted
    const isBlacklisted = await this.redis.sismember('device:blacklist', event.deviceId!);
    if (isBlacklisted) {
      indicators.push('blacklisted_device');
      severity = 'high';
    }

    // Check device fingerprint consistency (if provided in metadata)
    if (event.metadata?.deviceFingerprint) {
      const storedFingerprint = await this.redis.get(`device:fingerprint:${event.deviceId}`);
      if (storedFingerprint && storedFingerprint !== event.metadata.deviceFingerprint) {
        indicators.push('fingerprint_mismatch');
        severity = severity === 'high' ? 'high' : 'medium';
      }
      await this.redis.setex(`device:fingerprint:${event.deviceId}`, 86400 * 30, event.metadata.deviceFingerprint);
    }

    const suspicious = indicators.length > 0;

    return {
      suspicious,
      severity,
      indicators,
      isKnownDevice,
      usersOnDevice,
      isBlacklisted,
    };
  }

  private checkTimeAnomaly(event: PaymentEvent): any {
    const date = new Date(event.timestamp);
    const hour = date.getUTCHours();

    // Check if transaction is at unusual hours (midnight to 5 AM local time)
    // Note: In production, use timezone from user profile or IP geolocation
    const isUnusualHour = hour >= 0 && hour < 5;

    if (!isUnusualHour) {
      return { suspicious: false };
    }

    return {
      suspicious: true,
      hour,
      reason: 'unusual_transaction_hour',
      timestamp: event.timestamp,
    };
  }

  private async checkCrossBorderTransaction(event: PaymentEvent): Promise<any> {
    const country = event.metadata?.country || event.metadata?.ipCountry;

    if (!country) {
      return { suspicious: false, reason: 'no_country_data' };
    }

    // Check if country is high-risk
    const highRiskCountry = HIGH_RISK_COUNTRIES.includes(country.toUpperCase());

    // Check if user's registered country differs from transaction country
    const userCountryKey = `user:registered:country:${event.userId}`;
    const registeredCountry = await this.redis.get(userCountryKey);

    const crossBorder = registeredCountry && registeredCountry !== country;

    const suspicious = highRiskCountry || crossBorder;

    return {
      suspicious,
      highRiskCountry,
      crossBorder,
      transactionCountry: country,
      registeredCountry,
    };
  }

  private async storeFraudSignal(userId: string, score: number, patterns: string[]): Promise<void> {
    const signalKey = `user:fraud:signals:${userId}`;
    const now = Date.now();

    await this.redis.zadd(signalKey, now, JSON.stringify({
      score,
      patterns,
      timestamp: now,
    }));

    await this.redis.expire(signalKey, 86400 * 90); // 90 days

    // Update user risk score
    const riskScoreKey = `user:risk:score:${userId}`;
    const currentRisk = parseFloat(await this.redis.get(riskScoreKey) || '0');
    const newRisk = Math.min(100, currentRisk + (score * 0.1));
    await this.redis.setex(riskScoreKey, 86400 * 30, newRisk.toString());
  }

  private calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
    // Haversine formula for calculating distance between two points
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
}
