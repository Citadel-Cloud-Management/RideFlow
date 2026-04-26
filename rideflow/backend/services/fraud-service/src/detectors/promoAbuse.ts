import { Redis } from 'ioredis';
import pino from 'pino';
import { PromoEvent, DetectorResult } from '../types';

const logger = pino({ name: 'promo-abuse-detector' });

export class PromoAbuseDetector {
  private redis: Redis;
  private readonly MAX_PROMO_USAGE_PER_DAY = 3;
  private readonly MAX_PROMO_USAGE_PER_DEVICE = 5;
  private readonly PROMO_VELOCITY_THRESHOLD = 10; // per hour

  constructor(redis: Redis) {
    this.redis = redis;
  }

  async detect(event: PromoEvent): Promise<DetectorResult> {
    const patterns: string[] = [];
    const evidence: Record<string, any> = {};
    let score = 0;

    // Check for promo code farming
    const promoFarming = await this.checkPromoFarming(event);
    if (promoFarming.suspicious) {
      patterns.push('PROMO_FARMING');
      evidence.promoFarming = promoFarming;
      score += 45;
    }

    // Check for referral fraud
    const referralFraud = await this.checkReferralFraud(event);
    if (referralFraud.suspicious) {
      patterns.push('REFERRAL_FRAUD');
      evidence.referralFraud = referralFraud;
      score += 50;
    }

    // Check for promo stacking
    const promoStacking = await this.checkPromoStacking(event);
    if (promoStacking.suspicious) {
      patterns.push('PROMO_STACKING');
      evidence.promoStacking = promoStacking;
      score += 35;
    }

    // Check for automated promo usage
    const automatedUsage = await this.checkAutomatedUsage(event);
    if (automatedUsage.suspicious) {
      patterns.push('AUTOMATED_USAGE');
      evidence.automatedUsage = automatedUsage;
      score += 40;
    }

    // Check for promo sharing networks
    const sharingNetwork = await this.checkSharingNetwork(event);
    if (sharingNetwork.suspicious) {
      patterns.push('SHARING_NETWORK');
      evidence.sharingNetwork = sharingNetwork;
      score += 45;
    }

    // Check for single-use promo reuse
    const promoReuse = await this.checkPromoReuse(event);
    if (promoReuse.suspicious) {
      patterns.push('PROMO_REUSE');
      evidence.promoReuse = promoReuse;
      score += 55;
    }

    // Check for promo velocity
    const promoVelocity = await this.checkPromoVelocity(event);
    if (promoVelocity.suspicious) {
      patterns.push('PROMO_VELOCITY');
      evidence.promoVelocity = promoVelocity;
      score += 30;
    }

    // Check for first-time user promo abuse
    const firstTimeAbuse = await this.checkFirstTimeUserAbuse(event);
    if (firstTimeAbuse.suspicious) {
      patterns.push('FIRST_TIME_ABUSE');
      evidence.firstTimeAbuse = firstTimeAbuse;
      score += 40;
    }

    const triggered = score > 50;

    if (triggered) {
      logger.warn({
        event: 'promo-abuse-detected',
        userId: event.userId,
        promoCode: event.promoCode,
        score,
        patterns,
      });
    }

    return {
      detectorName: 'PromoAbuseDetector',
      score,
      triggered,
      patterns,
      evidence,
    };
  }

  private async checkPromoFarming(event: PromoEvent): Promise<any> {
    const indicators: string[] = [];
    let score = 0;

    // Check how many times user has used promo codes
    const userPromoKey = `user:promo-usage:${event.userId}`;
    const promoUsageCount = await this.redis.incr(userPromoKey);
    await this.redis.expire(userPromoKey, 86400); // 24 hours

    if (promoUsageCount > this.MAX_PROMO_USAGE_PER_DAY) {
      indicators.push('excessive_daily_usage');
      score += 30;
    }

    // Check if user has minimal real activity
    const userTripsKey = `user:trips:count:${event.userId}`;
    const tripCount = parseInt(await this.redis.get(userTripsKey) || '0', 10);

    if (tripCount < 3 && promoUsageCount > 2) {
      indicators.push('promo_usage_exceeds_activity');
      score += 35;
    }

    // Check if user only uses account for promos
    const lastRealPurchaseKey = `user:last-real-purchase:${event.userId}`;
    const lastRealPurchase = await this.redis.get(lastRealPurchaseKey);

    if (!lastRealPurchase && promoUsageCount > 1) {
      indicators.push('only_promo_transactions');
      score += 40;
    }

    const suspicious = score > 40;

    return {
      suspicious,
      indicators,
      score,
      promoUsageCount,
    };
  }

  private async checkReferralFraud(event: PromoEvent): Promise<any> {
    if (!event.promoCode.toLowerCase().includes('referral')) {
      return { suspicious: false };
    }

    const indicators: string[] = [];
    let score = 0;

    // Extract referrer ID from promo code
    const referrerId = event.promoCode.split('_')[1];
    if (!referrerId) {
      return { suspicious: false };
    }

    // Check if referrer and referee share device
    const referrerDevice = await this.redis.get(`user:device:${referrerId}`);
    const refereeDevice = await this.redis.get(`user:device:${event.userId}`);

    if (referrerDevice === refereeDevice) {
      indicators.push('shared_device');
      score += 50;
    }

    // Check if referrer and referee share IP
    const referrerIP = await this.redis.get(`user:ip:${referrerId}`);
    const refereeIP = await this.redis.get(`user:ip:${event.userId}`);

    if (referrerIP === refereeIP) {
      indicators.push('shared_ip');
      score += 45;
    }

    // Check referral velocity from same referrer
    const referralKey = `referrer:velocity:${referrerId}`;
    const now = Date.now();
    await this.redis.zadd(referralKey, now, event.userId);
    await this.redis.expire(referralKey, 86400);

    const windowStart = now - 3600000; // 1 hour
    const referralCount = await this.redis.zcount(referralKey, windowStart, now);

    if (referralCount > 10) {
      indicators.push('excessive_referral_velocity');
      score += 35;
    }

    const suspicious = score > 50;

    return {
      suspicious,
      indicators,
      score,
      referralCount,
    };
  }

  private async checkPromoStacking(event: PromoEvent): Promise<any> {
    const key = `order:promos:${event.orderId || event.tripId}`;
    const promoCount = await this.redis.incr(key);
    await this.redis.expire(key, 3600);

    const suspicious = promoCount > 1; // Multiple promos on same order

    return {
      suspicious,
      promoCount,
      threshold: 1,
    };
  }

  private async checkAutomatedUsage(event: PromoEvent): Promise<any> {
    const indicators: string[] = [];
    let score = 0;

    // Check for rapid sequential promo usage
    const userPromoTimestampKey = `user:promo-timestamps:${event.userId}`;
    const now = Date.now();
    await this.redis.zadd(userPromoTimestampKey, now, `${now}`);
    await this.redis.expire(userPromoTimestampKey, 3600);

    const recentUsages = await this.redis.zrange(userPromoTimestampKey, -5, -1);

    if (recentUsages.length >= 3) {
      const timestamps = recentUsages.map(t => parseInt(t, 10));
      const intervals: number[] = [];

      for (let i = 1; i < timestamps.length; i++) {
        intervals.push(timestamps[i] - timestamps[i - 1]);
      }

      // Check if intervals are suspiciously consistent (bot behavior)
      const avgInterval = intervals.reduce((a, b) => a + b, 0) / intervals.length;
      const variance = intervals.reduce((sum, interval) =>
        sum + Math.pow(interval - avgInterval, 2), 0) / intervals.length;
      const stdDev = Math.sqrt(variance);

      if (stdDev < 1000) { // Less than 1 second variance
        indicators.push('consistent_intervals');
        score += 40;
      }

      // Check if all usages are too fast (< 5 seconds apart)
      if (intervals.every(interval => interval < 5000)) {
        indicators.push('rapid_sequential_usage');
        score += 35;
      }
    }

    const suspicious = score > 40;

    return {
      suspicious,
      indicators,
      score,
    };
  }

  private async checkSharingNetwork(event: PromoEvent): Promise<any> {
    const promoUsersKey = `promo:users:${event.promoCode}`;
    await this.redis.sadd(promoUsersKey, event.userId);
    await this.redis.expire(promoUsersKey, 86400 * 7); // 7 days

    const userCount = await this.redis.scard(promoUsersKey);

    // Check if users share devices
    const users = await this.redis.smembers(promoUsersKey);
    const deviceMap: Record<string, string[]> = {};

    for (const userId of users) {
      const device = await this.redis.get(`user:device:${userId}`);
      if (device) {
        if (!deviceMap[device]) {
          deviceMap[device] = [];
        }
        deviceMap[device].push(userId);
      }
    }

    const sharedDevices = Object.values(deviceMap).filter(userList => userList.length > 1);
    const suspicious = sharedDevices.length > 0 || userCount > 100;

    return {
      suspicious,
      userCount,
      sharedDevices: sharedDevices.length,
      threshold: 100,
    };
  }

  private async checkPromoReuse(event: PromoEvent): Promise<any> {
    // Check if this is marked as single-use promo
    const promoMetaKey = `promo:meta:${event.promoId}`;
    const promoMeta = await this.redis.hgetall(promoMetaKey);

    if (promoMeta.singleUse !== 'true') {
      return { suspicious: false };
    }

    // Check if user has already used this promo
    const userPromoKey = `user:${event.userId}:promo:${event.promoId}`;
    const alreadyUsed = await this.redis.exists(userPromoKey);

    if (alreadyUsed) {
      await this.redis.setex(userPromoKey, 86400 * 30, '1'); // 30 days
    }

    return {
      suspicious: alreadyUsed === 1,
      alreadyUsed: alreadyUsed === 1,
    };
  }

  private async checkPromoVelocity(event: PromoEvent): Promise<any> {
    const key = `promo:velocity:${event.promoCode}`;
    const now = Date.now();
    const windowStart = now - 3600000; // 1 hour

    await this.redis.zadd(key, now, `${event.userId}:${now}`);
    await this.redis.expire(key, 3600);

    const count = await this.redis.zcount(key, windowStart, now);
    const suspicious = count > this.PROMO_VELOCITY_THRESHOLD;

    return {
      suspicious,
      count,
      threshold: this.PROMO_VELOCITY_THRESHOLD,
    };
  }

  private async checkFirstTimeUserAbuse(event: PromoEvent): Promise<any> {
    // Check if promo is for first-time users only
    const promoMetaKey = `promo:meta:${event.promoId}`;
    const promoMeta = await this.redis.hgetall(promoMetaKey);

    if (promoMeta.firstTimeOnly !== 'true') {
      return { suspicious: false };
    }

    const indicators: string[] = [];
    let score = 0;

    // Check if user account is brand new
    const accountAgeKey = `user:created:${event.userId}`;
    const accountCreated = await this.redis.get(accountAgeKey);

    if (accountCreated) {
      const accountAge = Date.now() - parseInt(accountCreated, 10);
      const hoursSinceCreation = accountAge / (1000 * 60 * 60);

      if (hoursSinceCreation < 1) {
        indicators.push('very_new_account');
        score += 25;

        // Check if device has been used for other first-time promos
        const deviceId = await this.redis.get(`user:device:${event.userId}`);
        if (deviceId) {
          const deviceFirstTimeKey = `device:first-time-promos:${deviceId}`;
          const firstTimePromoCount = await this.redis.incr(deviceFirstTimeKey);
          await this.redis.expire(deviceFirstTimeKey, 86400 * 30);

          if (firstTimePromoCount > 3) {
            indicators.push('device_multiple_first_time_promos');
            score += 40;
          }
        }
      }
    }

    // Check for IP reuse with first-time promos
    const ipAddress = await this.redis.get(`user:ip:${event.userId}`);
    if (ipAddress) {
      const ipFirstTimeKey = `ip:first-time-promos:${ipAddress}`;
      const ipFirstTimeCount = await this.redis.incr(ipFirstTimeKey);
      await this.redis.expire(ipFirstTimeKey, 86400 * 7);

      if (ipFirstTimeCount > 5) {
        indicators.push('ip_multiple_first_time_promos');
        score += 35;
      }
    }

    const suspicious = score > 40;

    return {
      suspicious,
      indicators,
      score,
    };
  }
}
