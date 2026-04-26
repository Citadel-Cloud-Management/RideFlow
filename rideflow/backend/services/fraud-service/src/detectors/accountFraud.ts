import { Redis } from 'ioredis';
import pino from 'pino';
import { AccountEvent, DetectorResult } from '../types';

const logger = pino({ name: 'account-fraud-detector' });

// Expanded disposable email domains list
const DISPOSABLE_EMAIL_DOMAINS = [
  'tempmail.com', 'guerrillamail.com', '10minutemail.com', 'throwaway.email',
  'mailinator.com', 'trashmail.com', 'yopmail.com', 'temp-mail.org',
  'fakeinbox.com', 'sharklasers.com', 'getnada.com', 'emailondeck.com',
  'dispostable.com', 'mailnesia.com', 'maildrop.cc', 'anonbox.net',
  'tempail.com', 'jetable.org', 'mohmal.com', 'minutemailbox.com',
];

export interface RatingEvent {
  eventId: string;
  tripId: string;
  raterId: string;
  ratedId: string;
  rating: number;
  raterType: 'rider' | 'driver';
  timestamp: Date;
  metadata: Record<string, any>;
}

export class AccountFraudDetector {
  private redis: Redis;

  // Configuration thresholds
  private readonly SIGNUP_VELOCITY_THRESHOLD = 5; // per hour from same IP
  private readonly LOGIN_ATTEMPT_THRESHOLD = 10;
  private readonly MULTI_ACCOUNT_THRESHOLD = 3;
  private readonly MAX_RATINGS_PER_HOUR = 20;
  private readonly RATING_DEVIATION_THRESHOLD = 2; // standard deviations
  private readonly SUSPICIOUS_RATING_PATTERN_THRESHOLD = 0.9; // 90% same rating

  constructor(redis: Redis) {
    this.redis = redis;
  }

  async detect(event: AccountEvent): Promise<DetectorResult> {
    const patterns: string[] = [];
    const evidence: Record<string, any> = {};
    let score = 0;

    // Check for fake account patterns
    if (event.action === 'SIGNUP') {
      const fakeAccountCheck = await this.checkFakeAccount(event);
      if (fakeAccountCheck.suspicious) {
        patterns.push('FAKE_ACCOUNT');
        evidence.fakeAccount = fakeAccountCheck;
        score += 40;
      }

      // Check signup velocity from same IP
      const signupVelocity = await this.checkSignupVelocity(event.ipAddress);
      if (signupVelocity.suspicious) {
        patterns.push('SIGNUP_VELOCITY');
        evidence.signupVelocity = signupVelocity;
        score += 35;
      }

      // Check for disposable email
      if (event.email && this.isDisposableEmail(event.email)) {
        patterns.push('DISPOSABLE_EMAIL');
        evidence.email = event.email;
        score += 30;
      }
    }

    // Check for multi-accounting
    if (event.deviceId) {
      const multiAccountCheck = await this.checkMultiAccounting(event.deviceId);
      if (multiAccountCheck.suspicious) {
        patterns.push('MULTI_ACCOUNTING');
        evidence.multiAccounting = multiAccountCheck;
        score += 45;
      }
    }

    // Check for credential stuffing
    if (event.action === 'LOGIN') {
      const credentialStuffing = await this.checkCredentialStuffing(event);
      if (credentialStuffing.suspicious) {
        patterns.push('CREDENTIAL_STUFFING');
        evidence.credentialStuffing = credentialStuffing;
        score += 40;
      }
    }

    // Check for account takeover patterns
    const accountTakeover = await this.checkAccountTakeover(event);
    if (accountTakeover.suspicious) {
      patterns.push('ACCOUNT_TAKEOVER');
      evidence.accountTakeover = accountTakeover;
      score += 50;
    }

    // Check for suspicious user agent
    if (event.userAgent && this.isSuspiciousUserAgent(event.userAgent)) {
      patterns.push('SUSPICIOUS_USER_AGENT');
      evidence.userAgent = event.userAgent;
      score += 20;
    }

    // Check for rapid profile updates
    if (event.action === 'PROFILE_UPDATE') {
      const rapidUpdates = await this.checkRapidProfileUpdates(event.userId);
      if (rapidUpdates.suspicious) {
        patterns.push('RAPID_PROFILE_UPDATES');
        evidence.rapidUpdates = rapidUpdates;
        score += 25;
      }
    }

    // Check phone number reuse
    if (event.phone) {
      const phoneReuse = await this.checkPhoneReuse(event.phone);
      if (phoneReuse.suspicious) {
        patterns.push('PHONE_REUSE');
        evidence.phoneReuse = phoneReuse;
        score += 30;
      }
    }

    const triggered = score > 50;

    if (triggered) {
      logger.warn({
        event: 'account-fraud-detected',
        userId: event.userId,
        action: event.action,
        score,
        patterns,
      });
    }

    return {
      detectorName: 'AccountFraudDetector',
      score,
      triggered,
      patterns,
      evidence,
    };
  }

  private async checkFakeAccount(event: AccountEvent): Promise<any> {
    const indicators: string[] = [];
    let suspicionLevel = 0;

    // Check if email and phone match typical patterns
    if (event.email) {
      // Check for sequential numbers in email
      if (/\d{4,}/.test(event.email)) {
        indicators.push('sequential_numbers_in_email');
        suspicionLevel += 20;
      }

      // Check for random character patterns
      if (/[a-z]{10,}/.test(event.email.split('@')[0])) {
        indicators.push('random_email_pattern');
        suspicionLevel += 15;
      }
    }

    if (event.phone) {
      // Check for sequential phone numbers
      if (/(\d)\1{4,}/.test(event.phone)) {
        indicators.push('sequential_phone_pattern');
        suspicionLevel += 25;
      }
    }

    const suspicious = suspicionLevel > 30;

    return {
      suspicious,
      indicators,
      suspicionLevel,
    };
  }

  private async checkSignupVelocity(ipAddress: string): Promise<any> {
    const key = `signup:velocity:${ipAddress}`;
    const now = Date.now();
    const windowStart = now - 3600000; // 1 hour

    await this.redis.zadd(key, now, `${now}`);
    await this.redis.expire(key, 3600);

    const count = await this.redis.zcount(key, windowStart, now);
    const suspicious = count > this.SIGNUP_VELOCITY_THRESHOLD;

    return {
      suspicious,
      count,
      threshold: this.SIGNUP_VELOCITY_THRESHOLD,
    };
  }

  private isDisposableEmail(email: string): boolean {
    const domain = email.split('@')[1]?.toLowerCase();
    if (!domain) return false;

    // Check against known disposable domains
    if (DISPOSABLE_EMAIL_DOMAINS.includes(domain)) {
      return true;
    }

    // Check for common disposable email patterns
    const disposablePatterns = [
      /^temp/i,
      /^throwaway/i,
      /^trash/i,
      /^fake/i,
      /^junk/i,
      /^spam/i,
      /^disposable/i,
      /mail.*temp/i,
      /temp.*mail/i,
    ];

    return disposablePatterns.some(pattern => pattern.test(domain));
  }

  private async checkMultiAccounting(deviceId: string): Promise<any> {
    const key = `device:accounts:${deviceId}`;
    const accountCount = await this.redis.scard(key);
    const suspicious = accountCount > this.MULTI_ACCOUNT_THRESHOLD;

    return {
      suspicious,
      accountCount,
      threshold: this.MULTI_ACCOUNT_THRESHOLD,
    };
  }

  private async checkCredentialStuffing(event: AccountEvent): Promise<any> {
    const key = `login:attempts:${event.userId}`;
    const now = Date.now();
    const windowStart = now - 600000; // 10 minutes

    await this.redis.zadd(key, now, `${now}`);
    await this.redis.expire(key, 600);

    const attempts = await this.redis.zcount(key, windowStart, now);
    const suspicious = attempts > this.LOGIN_ATTEMPT_THRESHOLD;

    return {
      suspicious,
      attempts,
      threshold: this.LOGIN_ATTEMPT_THRESHOLD,
    };
  }

  private async checkAccountTakeover(event: AccountEvent): Promise<any> {
    const indicators: string[] = [];
    let score = 0;

    // Check for password change followed by profile update
    if (event.action === 'PASSWORD_CHANGE') {
      const recentProfileUpdate = await this.redis.get(
        `user:recent-update:${event.userId}`
      );
      if (recentProfileUpdate) {
        indicators.push('password_change_after_profile_update');
        score += 30;
      }
    }

    // Check for new device
    const knownDevices = await this.redis.smembers(`user:devices:${event.userId}`);
    if (event.deviceId && !knownDevices.includes(event.deviceId)) {
      indicators.push('new_device');
      score += 20;
    }

    // Check for new IP
    const knownIPs = await this.redis.smembers(`user:ips:${event.userId}`);
    if (!knownIPs.includes(event.ipAddress)) {
      indicators.push('new_ip');
      score += 15;
    }

    // Check for rapid action changes
    const lastAction = await this.redis.get(`user:last-action:${event.userId}`);
    if (lastAction) {
      const lastActionData = JSON.parse(lastAction);
      const timeDiff = Date.now() - new Date(lastActionData.timestamp).getTime();

      if (timeDiff < 60000 && event.action !== lastActionData.action) {
        indicators.push('rapid_action_changes');
        score += 25;
      }
    }

    const suspicious = score > 40;

    // Store current action
    await this.redis.setex(
      `user:last-action:${event.userId}`,
      3600,
      JSON.stringify({ action: event.action, timestamp: event.timestamp })
    );

    return {
      suspicious,
      indicators,
      score,
    };
  }

  private isSuspiciousUserAgent(userAgent: string): boolean {
    const suspiciousPatterns = [
      /bot/i,
      /crawler/i,
      /spider/i,
      /scraper/i,
      /curl/i,
      /wget/i,
      /python/i,
    ];

    return suspiciousPatterns.some(pattern => pattern.test(userAgent));
  }

  private async checkRapidProfileUpdates(userId: string): Promise<any> {
    const key = `profile:updates:${userId}`;
    const now = Date.now();
    const windowStart = now - 3600000; // 1 hour

    await this.redis.zadd(key, now, `${now}`);
    await this.redis.expire(key, 3600);

    const count = await this.redis.zcount(key, windowStart, now);
    const suspicious = count > 5; // More than 5 updates per hour

    return {
      suspicious,
      count,
      threshold: 5,
    };
  }

  private async checkPhoneReuse(phone: string): Promise<any> {
    const key = `phone:users:${phone}`;
    const userCount = await this.redis.scard(key);
    const suspicious = userCount > 3; // Same phone used by more than 3 users

    return {
      suspicious,
      userCount,
      threshold: 3,
    };
  }

  // =====================================
  // RATING MANIPULATION DETECTION
  // =====================================

  async detectRatingManipulation(event: RatingEvent): Promise<DetectorResult> {
    const patterns: string[] = [];
    const evidence: Record<string, any> = {};
    let score = 0;

    // Store rating for analysis
    await this.storeRating(event);

    // Check for rating velocity (too many ratings in short time)
    const velocityCheck = await this.checkRatingVelocity(event.raterId);
    if (velocityCheck.suspicious) {
      patterns.push('RATING_VELOCITY');
      evidence.velocity = velocityCheck;
      score += 30;
    }

    // Check for rating ring detection (users rating each other)
    const ringCheck = await this.checkRatingRing(event);
    if (ringCheck.suspicious) {
      patterns.push('RATING_RING');
      evidence.ratingRing = ringCheck;
      score += 50;
    }

    // Check for extreme rating pattern (always 5 stars or always 1 star)
    const patternCheck = await this.checkRatingPattern(event.raterId);
    if (patternCheck.suspicious) {
      patterns.push('SUSPICIOUS_RATING_PATTERN');
      evidence.ratingPattern = patternCheck;
      score += 35;
    }

    // Check for rating deviation from norm
    const deviationCheck = await this.checkRatingDeviation(event);
    if (deviationCheck.suspicious) {
      patterns.push('RATING_DEVIATION');
      evidence.deviation = deviationCheck;
      score += 25;
    }

    // Check for self-rating (via linked accounts)
    const selfRatingCheck = await this.checkSelfRating(event);
    if (selfRatingCheck.suspicious) {
      patterns.push('SELF_RATING');
      evidence.selfRating = selfRatingCheck;
      score += 60;
    }

    // Check for coordinated rating attacks
    const coordinatedCheck = await this.checkCoordinatedRating(event);
    if (coordinatedCheck.suspicious) {
      patterns.push('COORDINATED_RATING');
      evidence.coordinated = coordinatedCheck;
      score += 45;
    }

    // Check timing anomalies (ratings at unusual times)
    const timingCheck = this.checkRatingTiming(event);
    if (timingCheck.suspicious) {
      patterns.push('SUSPICIOUS_RATING_TIME');
      evidence.timing = timingCheck;
      score += 15;
    }

    // Check for review bombing (sudden spike in negative ratings)
    const bombingCheck = await this.checkReviewBombing(event.ratedId);
    if (bombingCheck.suspicious) {
      patterns.push('REVIEW_BOMBING');
      evidence.bombing = bombingCheck;
      score += 40;
    }

    const triggered = score > 50;

    if (triggered) {
      logger.warn({
        event: 'rating-manipulation-detected',
        tripId: event.tripId,
        raterId: event.raterId,
        ratedId: event.ratedId,
        score,
        patterns,
      });
    }

    return {
      detectorName: 'RatingManipulationDetector',
      score,
      triggered,
      patterns,
      evidence,
    };
  }

  private async storeRating(event: RatingEvent): Promise<void> {
    const now = Date.now();

    // Store in rater's history
    const raterKey = `ratings:given:${event.raterId}`;
    await this.redis.zadd(raterKey, now, JSON.stringify({
      tripId: event.tripId,
      ratedId: event.ratedId,
      rating: event.rating,
      timestamp: now,
    }));
    await this.redis.expire(raterKey, 86400 * 90); // 90 days

    // Store in rated user's history
    const ratedKey = `ratings:received:${event.ratedId}`;
    await this.redis.zadd(ratedKey, now, JSON.stringify({
      tripId: event.tripId,
      raterId: event.raterId,
      rating: event.rating,
      timestamp: now,
    }));
    await this.redis.expire(ratedKey, 86400 * 90);

    // Track rating pairs
    const pairKey = `rating:pairs:${event.raterId}:${event.ratedId}`;
    await this.redis.incr(pairKey);
    await this.redis.expire(pairKey, 86400 * 30);
  }

  private async checkRatingVelocity(raterId: string): Promise<any> {
    const key = `ratings:given:${raterId}`;
    const now = Date.now();
    const hourAgo = now - 3600000;

    const recentRatings = await this.redis.zcount(key, hourAgo, now);
    const suspicious = recentRatings > this.MAX_RATINGS_PER_HOUR;

    return {
      suspicious,
      count: recentRatings,
      threshold: this.MAX_RATINGS_PER_HOUR,
    };
  }

  private async checkRatingRing(event: RatingEvent): Promise<any> {
    // Check if the rated user has also rated the rater
    const reversePairKey = `rating:pairs:${event.ratedId}:${event.raterId}`;
    const reverseCount = parseInt(await this.redis.get(reversePairKey) || '0');

    if (reverseCount === 0) {
      return { suspicious: false };
    }

    // Check mutual rating frequency
    const pairKey = `rating:pairs:${event.raterId}:${event.ratedId}`;
    const forwardCount = parseInt(await this.redis.get(pairKey) || '0');

    // If both have rated each other multiple times, it's suspicious
    const suspicious = reverseCount >= 2 && forwardCount >= 2;

    // Check for common network (shared device/IP)
    const raterDevice = await this.redis.get(`user:device:${event.raterId}`);
    const ratedDevice = await this.redis.get(`user:device:${event.ratedId}`);
    const sharedDevice = raterDevice === ratedDevice && raterDevice !== null;

    const raterIP = await this.redis.get(`user:ip:${event.raterId}`);
    const ratedIP = await this.redis.get(`user:ip:${event.ratedId}`);
    const sharedIP = raterIP === ratedIP && raterIP !== null;

    return {
      suspicious: suspicious || sharedDevice || sharedIP,
      mutualRatings: { forward: forwardCount, reverse: reverseCount },
      sharedDevice,
      sharedIP,
    };
  }

  private async checkRatingPattern(raterId: string): Promise<any> {
    const key = `ratings:given:${raterId}`;
    const recentRatings = await this.redis.zrange(key, -50, -1);

    if (recentRatings.length < 10) {
      return { suspicious: false, reason: 'insufficient_data' };
    }

    const ratings = recentRatings.map(r => JSON.parse(r).rating);

    // Count rating distribution
    const distribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const rating of ratings) {
      distribution[rating] = (distribution[rating] || 0) + 1;
    }

    // Check if overwhelmingly one rating
    const maxCount = Math.max(...Object.values(distribution));
    const dominantRatio = maxCount / ratings.length;

    const suspicious = dominantRatio > this.SUSPICIOUS_RATING_PATTERN_THRESHOLD;
    const dominantRating = parseInt(Object.entries(distribution)
      .find(([_, count]) => count === maxCount)?.[0] || '0');

    return {
      suspicious,
      dominantRatio,
      dominantRating,
      distribution,
      ratingCount: ratings.length,
    };
  }

  private async checkRatingDeviation(event: RatingEvent): Promise<any> {
    // Get user's historical average rating
    const key = `ratings:received:${event.ratedId}`;
    const recentRatings = await this.redis.zrange(key, -100, -1);

    if (recentRatings.length < 10) {
      return { suspicious: false, reason: 'insufficient_data' };
    }

    const ratings = recentRatings.map(r => JSON.parse(r).rating);
    const mean = ratings.reduce((a, b) => a + b, 0) / ratings.length;
    const stdDev = Math.sqrt(
      ratings.reduce((sum, r) => sum + Math.pow(r - mean, 2), 0) / ratings.length
    );

    const zScore = stdDev > 0 ? (event.rating - mean) / stdDev : 0;
    const suspicious = Math.abs(zScore) > this.RATING_DEVIATION_THRESHOLD;

    return {
      suspicious,
      zScore,
      userMeanRating: mean,
      userStdDev: stdDev,
      currentRating: event.rating,
    };
  }

  private async checkSelfRating(event: RatingEvent): Promise<any> {
    // Check if rater and rated share the same device
    const raterDevice = await this.redis.get(`user:device:${event.raterId}`);
    const ratedDevice = await this.redis.get(`user:device:${event.ratedId}`);

    if (raterDevice === ratedDevice && raterDevice !== null) {
      return {
        suspicious: true,
        reason: 'shared_device',
        deviceId: raterDevice,
      };
    }

    // Check if rater and rated share the same IP frequently
    const raterIPs = await this.redis.smembers(`user:ips:${event.raterId}`);
    const ratedIPs = await this.redis.smembers(`user:ips:${event.ratedId}`);
    const sharedIPs = raterIPs.filter(ip => ratedIPs.includes(ip));

    if (sharedIPs.length > 0) {
      return {
        suspicious: true,
        reason: 'shared_ip',
        sharedIPs,
      };
    }

    // Check if accounts were created around the same time
    const raterCreated = await this.redis.get(`user:created:${event.raterId}`);
    const ratedCreated = await this.redis.get(`user:created:${event.ratedId}`);

    if (raterCreated && ratedCreated) {
      const timeDiff = Math.abs(parseInt(raterCreated) - parseInt(ratedCreated));
      if (timeDiff < 300000) { // Created within 5 minutes of each other
        return {
          suspicious: true,
          reason: 'accounts_created_together',
          timeDiff,
        };
      }
    }

    return { suspicious: false };
  }

  private async checkCoordinatedRating(event: RatingEvent): Promise<any> {
    // Get recent ratings for the rated user
    const key = `ratings:received:${event.ratedId}`;
    const now = Date.now();
    const hourAgo = now - 3600000;

    const recentRatings = await this.redis.zrangebyscore(key, hourAgo, now);

    if (recentRatings.length < 5) {
      return { suspicious: false, reason: 'insufficient_data' };
    }

    const raters = recentRatings.map(r => JSON.parse(r).raterId);
    const uniqueRaters = new Set(raters);

    // Check if multiple raters share device or IP
    const devices: Record<string, string[]> = {};
    const ips: Record<string, string[]> = {};

    for (const raterId of uniqueRaters) {
      const device = await this.redis.get(`user:device:${raterId}`);
      if (device) {
        if (!devices[device]) devices[device] = [];
        devices[device].push(raterId);
      }

      const ip = await this.redis.get(`user:ip:${raterId}`);
      if (ip) {
        if (!ips[ip]) ips[ip] = [];
        ips[ip].push(raterId);
      }
    }

    const sharedDevices = Object.entries(devices).filter(([_, users]) => users.length > 1);
    const sharedIPs = Object.entries(ips).filter(([_, users]) => users.length > 2);

    const suspicious = sharedDevices.length > 0 || sharedIPs.length > 0;

    return {
      suspicious,
      recentRatingCount: recentRatings.length,
      uniqueRaters: uniqueRaters.size,
      sharedDevices: sharedDevices.length,
      sharedIPs: sharedIPs.length,
    };
  }

  private checkRatingTiming(event: RatingEvent): any {
    const date = new Date(event.timestamp);
    const hour = date.getUTCHours();

    // Ratings at unusual hours (2 AM - 5 AM) might be suspicious
    const isUnusualHour = hour >= 2 && hour < 5;

    // Check if rating happened too quickly after trip (might indicate automation)
    if (event.metadata?.tripEndTime) {
      const tripEndTime = new Date(event.metadata.tripEndTime).getTime();
      const ratingTime = date.getTime();
      const timeDiff = ratingTime - tripEndTime;

      if (timeDiff < 5000) { // Less than 5 seconds after trip end
        return {
          suspicious: true,
          reason: 'rated_too_quickly',
          timeDiff,
        };
      }
    }

    if (isUnusualHour) {
      return {
        suspicious: true,
        reason: 'unusual_hour',
        hour,
      };
    }

    return { suspicious: false };
  }

  private async checkReviewBombing(ratedId: string): Promise<any> {
    const key = `ratings:received:${ratedId}`;
    const now = Date.now();
    const hourAgo = now - 3600000;
    const dayAgo = now - 86400000;

    // Get ratings from last hour and last day
    const hourlyRatings = await this.redis.zrangebyscore(key, hourAgo, now);
    const dailyRatings = await this.redis.zrangebyscore(key, dayAgo, now);

    if (hourlyRatings.length < 5 || dailyRatings.length < 10) {
      return { suspicious: false, reason: 'insufficient_data' };
    }

    // Calculate average ratings
    const hourlyAvg = hourlyRatings
      .map(r => JSON.parse(r).rating)
      .reduce((a, b) => a + b, 0) / hourlyRatings.length;

    const dailyAvg = dailyRatings
      .map(r => JSON.parse(r).rating)
      .reduce((a, b) => a + b, 0) / dailyRatings.length;

    // Check for sudden spike in negative ratings
    const hourlyNegative = hourlyRatings.filter(r => JSON.parse(r).rating <= 2).length;
    const negativeRatio = hourlyNegative / hourlyRatings.length;

    const suspicious = (hourlyAvg < dailyAvg - 1 && negativeRatio > 0.5) ||
                      (hourlyRatings.length > dailyRatings.length / 2);

    return {
      suspicious,
      hourlyAvg,
      dailyAvg,
      hourlyCount: hourlyRatings.length,
      dailyCount: dailyRatings.length,
      negativeRatio,
    };
  }
}
