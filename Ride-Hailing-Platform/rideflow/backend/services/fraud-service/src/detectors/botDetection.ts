import { Redis } from 'ioredis';
import pino from 'pino';
import { DetectorResult } from '../types';

const logger = pino({ name: 'bot-detection' });

// Known bot/automation user agents
const BOT_USER_AGENTS = [
  /bot/i,
  /crawler/i,
  /spider/i,
  /scraper/i,
  /curl/i,
  /wget/i,
  /python-requests/i,
  /node-fetch/i,
  /axios/i,
  /postman/i,
  /insomnia/i,
  /httpie/i,
  /phantom/i,
  /selenium/i,
  /puppeteer/i,
  /playwright/i,
  /headless/i,
];

// Known datacenter/VPN ASNs (sample list - use IP intelligence service in production)
const DATACENTER_ASNS = [
  'AS14061', // DigitalOcean
  'AS16276', // OVH
  'AS14618', // Amazon
  'AS16509', // Amazon
  'AS15169', // Google
  'AS8075',  // Microsoft
  'AS13335', // Cloudflare
  'AS20473', // Vultr
  'AS63949', // Linode
];

export interface BotDetectionEvent {
  eventId: string;
  userId?: string;
  ipAddress: string;
  userAgent?: string;
  deviceId?: string;
  endpoint: string;
  method: string;
  timestamp: Date;
  metadata: Record<string, any>;
}

export interface BehavioralSignals {
  mouseMovements?: number;
  keystrokes?: number;
  scrollEvents?: number;
  touchEvents?: number;
  sessionDuration?: number; // milliseconds
  pageViews?: number;
  clickPattern?: string;
  formFillTime?: number; // milliseconds
}

export class BotDetector {
  private redis: Redis;

  // Rate limiting thresholds
  private readonly REQUESTS_PER_SECOND = 10;
  private readonly REQUESTS_PER_MINUTE = 100;
  private readonly REQUESTS_PER_HOUR = 1000;
  private readonly REQUESTS_PER_DAY = 10000;

  // Behavioral thresholds
  private readonly MIN_SESSION_DURATION_MS = 1000; // 1 second minimum
  private readonly MIN_FORM_FILL_TIME_MS = 2000; // 2 seconds minimum for forms
  private readonly SUSPICIOUS_CLICK_INTERVAL_MS = 50; // clicks faster than 50ms apart

  constructor(redis: Redis) {
    this.redis = redis;
  }

  async detect(event: BotDetectionEvent, behavioralSignals?: BehavioralSignals): Promise<DetectorResult> {
    const patterns: string[] = [];
    const evidence: Record<string, any> = {};
    let score = 0;

    // Rate limiting check
    const rateLimitCheck = await this.checkRateLimit(event);
    if (rateLimitCheck.exceeded) {
      patterns.push('RATE_LIMIT_EXCEEDED');
      evidence.rateLimit = rateLimitCheck;
      score += rateLimitCheck.severity === 'critical' ? 50 : 30;
    }

    // User agent analysis
    if (event.userAgent) {
      const userAgentCheck = this.analyzeUserAgent(event.userAgent);
      if (userAgentCheck.suspicious) {
        patterns.push('SUSPICIOUS_USER_AGENT');
        evidence.userAgent = userAgentCheck;
        score += userAgentCheck.isBot ? 40 : 20;
      }
    }

    // Behavioral analysis
    if (behavioralSignals) {
      const behaviorCheck = this.analyzeBehavior(behavioralSignals);
      if (behaviorCheck.suspicious) {
        patterns.push('BOT_BEHAVIOR');
        evidence.behavior = behaviorCheck;
        score += behaviorCheck.severity === 'high' ? 45 : 25;
      }
    }

    // Request pattern analysis
    const patternCheck = await this.analyzeRequestPattern(event);
    if (patternCheck.suspicious) {
      patterns.push('SUSPICIOUS_PATTERN');
      evidence.requestPattern = patternCheck;
      score += 30;
    }

    // IP reputation check
    const ipCheck = await this.checkIPReputation(event.ipAddress);
    if (ipCheck.suspicious) {
      patterns.push('SUSPICIOUS_IP');
      evidence.ipReputation = ipCheck;
      score += ipCheck.isDatacenter ? 25 : 15;
    }

    // Device fingerprint analysis
    if (event.deviceId) {
      const deviceCheck = await this.analyzeDeviceFingerprint(event);
      if (deviceCheck.suspicious) {
        patterns.push('SUSPICIOUS_DEVICE');
        evidence.device = deviceCheck;
        score += 25;
      }
    }

    // Session anomaly check
    const sessionCheck = await this.checkSessionAnomaly(event);
    if (sessionCheck.suspicious) {
      patterns.push('SESSION_ANOMALY');
      evidence.session = sessionCheck;
      score += 20;
    }

    // Endpoint abuse detection
    const endpointCheck = await this.checkEndpointAbuse(event);
    if (endpointCheck.suspicious) {
      patterns.push('ENDPOINT_ABUSE');
      evidence.endpoint = endpointCheck;
      score += 35;
    }

    const triggered = score > 50;

    if (triggered) {
      logger.warn({
        event: 'bot-detected',
        eventId: event.eventId,
        userId: event.userId,
        ipAddress: event.ipAddress,
        score,
        patterns,
      });

      // Store detection for analysis
      await this.storeDetection(event, score, patterns);
    }

    return {
      detectorName: 'BotDetector',
      score,
      triggered,
      patterns,
      evidence,
    };
  }

  private async checkRateLimit(event: BotDetectionEvent): Promise<any> {
    const identifier = event.userId || event.ipAddress;
    const now = Date.now();
    const violations: string[] = [];
    let severity: 'low' | 'medium' | 'high' | 'critical' = 'low';

    // Check per-second rate
    const secondKey = `ratelimit:second:${identifier}`;
    const secondCount = await this.redis.incr(secondKey);
    if (secondCount === 1) {
      await this.redis.expire(secondKey, 1);
    }
    if (secondCount > this.REQUESTS_PER_SECOND) {
      violations.push('per_second_exceeded');
      severity = 'critical';
    }

    // Check per-minute rate
    const minuteKey = `ratelimit:minute:${identifier}`;
    const minuteCount = await this.redis.incr(minuteKey);
    if (minuteCount === 1) {
      await this.redis.expire(minuteKey, 60);
    }
    if (minuteCount > this.REQUESTS_PER_MINUTE) {
      violations.push('per_minute_exceeded');
      severity = severity === 'critical' ? 'critical' : 'high';
    }

    // Check per-hour rate
    const hourKey = `ratelimit:hour:${identifier}`;
    const hourCount = await this.redis.incr(hourKey);
    if (hourCount === 1) {
      await this.redis.expire(hourKey, 3600);
    }
    if (hourCount > this.REQUESTS_PER_HOUR) {
      violations.push('per_hour_exceeded');
      severity = severity === 'low' ? 'medium' : severity;
    }

    // Check per-day rate
    const dayKey = `ratelimit:day:${identifier}`;
    const dayCount = await this.redis.incr(dayKey);
    if (dayCount === 1) {
      await this.redis.expire(dayKey, 86400);
    }
    if (dayCount > this.REQUESTS_PER_DAY) {
      violations.push('per_day_exceeded');
    }

    const exceeded = violations.length > 0;

    return {
      exceeded,
      severity,
      violations,
      counts: {
        second: secondCount,
        minute: minuteCount,
        hour: hourCount,
        day: dayCount,
      },
      limits: {
        second: this.REQUESTS_PER_SECOND,
        minute: this.REQUESTS_PER_MINUTE,
        hour: this.REQUESTS_PER_HOUR,
        day: this.REQUESTS_PER_DAY,
      },
    };
  }

  private analyzeUserAgent(userAgent: string): any {
    const indicators: string[] = [];

    // Check for known bot patterns
    for (const pattern of BOT_USER_AGENTS) {
      if (pattern.test(userAgent)) {
        indicators.push(`matches_pattern:${pattern.source}`);
      }
    }

    // Check for missing or empty user agent
    if (!userAgent || userAgent.trim().length === 0) {
      indicators.push('empty_user_agent');
    }

    // Check for very short user agents (suspicious)
    if (userAgent.length < 20) {
      indicators.push('very_short_user_agent');
    }

    // Check for very long user agents (could be stuffed)
    if (userAgent.length > 500) {
      indicators.push('very_long_user_agent');
    }

    // Check for missing common browser identifiers
    const hasCommonBrowser = /Chrome|Firefox|Safari|Edge|Opera|MSIE|Trident/i.test(userAgent);
    if (!hasCommonBrowser && !indicators.includes('empty_user_agent')) {
      indicators.push('no_common_browser');
    }

    // Check for inconsistent platform info
    const hasWindows = /Windows/i.test(userAgent);
    const hasMac = /Mac OS/i.test(userAgent);
    const hasLinux = /Linux/i.test(userAgent);
    const hasAndroid = /Android/i.test(userAgent);
    const hasiOS = /iPhone|iPad/i.test(userAgent);

    const platformCount = [hasWindows, hasMac, hasLinux, hasAndroid, hasiOS].filter(Boolean).length;
    if (platformCount > 1) {
      indicators.push('multiple_platforms');
    }

    const suspicious = indicators.length > 0;
    const isBot = indicators.some(i => i.startsWith('matches_pattern'));

    return {
      suspicious,
      isBot,
      indicators,
      userAgent,
    };
  }

  private analyzeBehavior(signals: BehavioralSignals): any {
    const indicators: string[] = [];
    let severity: 'low' | 'medium' | 'high' = 'low';

    // Check for no human interaction signals
    const hasInteraction = (signals.mouseMovements || 0) > 0 ||
                          (signals.keystrokes || 0) > 0 ||
                          (signals.scrollEvents || 0) > 0 ||
                          (signals.touchEvents || 0) > 0;

    if (!hasInteraction) {
      indicators.push('no_human_interaction');
      severity = 'high';
    }

    // Check for impossibly fast form filling
    if (signals.formFillTime && signals.formFillTime < this.MIN_FORM_FILL_TIME_MS) {
      indicators.push('form_filled_too_fast');
      severity = 'high';
    }

    // Check for suspiciously short session
    if (signals.sessionDuration && signals.sessionDuration < this.MIN_SESSION_DURATION_MS) {
      indicators.push('session_too_short');
      severity = severity === 'high' ? 'high' : 'medium';
    }

    // Check for suspicious click patterns (too regular = bot)
    if (signals.clickPattern) {
      const intervals = signals.clickPattern.split(',').map(Number);
      if (intervals.length > 3) {
        const avgInterval = intervals.reduce((a, b) => a + b, 0) / intervals.length;
        const variance = intervals.reduce((sum, i) => sum + Math.pow(i - avgInterval, 2), 0) / intervals.length;
        const stdDev = Math.sqrt(variance);

        // Very low variance suggests automated clicking
        if (stdDev < 10 && avgInterval < 200) {
          indicators.push('robotic_click_pattern');
          severity = 'high';
        }

        // Clicks faster than humanly possible
        if (intervals.some(i => i < this.SUSPICIOUS_CLICK_INTERVAL_MS)) {
          indicators.push('superhuman_click_speed');
          severity = 'high';
        }
      }
    }

    // Check for unusual ratio of events
    if (signals.pageViews && signals.mouseMovements) {
      const ratio = signals.mouseMovements / signals.pageViews;
      if (ratio < 10) {
        indicators.push('low_mouse_to_pageview_ratio');
      }
    }

    const suspicious = indicators.length > 0;

    return {
      suspicious,
      severity,
      indicators,
      signals,
    };
  }

  private async analyzeRequestPattern(event: BotDetectionEvent): Promise<any> {
    const identifier = event.userId || event.ipAddress;
    const patternKey = `request:pattern:${identifier}`;
    const now = Date.now();

    // Store request timestamp
    await this.redis.zadd(patternKey, now, `${now}:${event.endpoint}`);
    await this.redis.expire(patternKey, 3600);

    // Get recent requests
    const windowStart = now - 60000; // Last minute
    const recentRequests = await this.redis.zrangebyscore(patternKey, windowStart, now);

    if (recentRequests.length < 10) {
      return { suspicious: false, reason: 'insufficient_data' };
    }

    const indicators: string[] = [];

    // Check for exactly repeated timestamps (bot signature)
    const timestamps = recentRequests.map(r => parseInt(r.split(':')[0]));
    const intervals: number[] = [];
    for (let i = 1; i < timestamps.length; i++) {
      intervals.push(timestamps[i] - timestamps[i - 1]);
    }

    // Check for too-regular intervals
    if (intervals.length > 5) {
      const avgInterval = intervals.reduce((a, b) => a + b, 0) / intervals.length;
      const variance = intervals.reduce((sum, i) => sum + Math.pow(i - avgInterval, 2), 0) / intervals.length;
      const stdDev = Math.sqrt(variance);

      if (stdDev < 50) {
        indicators.push('regular_request_intervals');
      }
    }

    // Check for endpoint hammering
    const endpoints = recentRequests.map(r => r.split(':')[1]);
    const endpointCounts: Record<string, number> = {};
    for (const ep of endpoints) {
      endpointCounts[ep] = (endpointCounts[ep] || 0) + 1;
    }

    const maxEndpointHits = Math.max(...Object.values(endpointCounts));
    if (maxEndpointHits / recentRequests.length > 0.8) {
      indicators.push('endpoint_hammering');
    }

    // Check for sequential endpoint access (scraping pattern)
    const uniqueEndpoints = [...new Set(endpoints)];
    if (uniqueEndpoints.length > 20 && uniqueEndpoints.length === endpoints.length) {
      indicators.push('sequential_endpoint_access');
    }

    const suspicious = indicators.length > 0;

    return {
      suspicious,
      indicators,
      requestCount: recentRequests.length,
      uniqueEndpoints: uniqueEndpoints.length,
      intervalStdDev: intervals.length > 0 ? Math.sqrt(
        intervals.reduce((sum, i) => sum + Math.pow(i - intervals.reduce((a, b) => a + b, 0) / intervals.length, 2), 0) / intervals.length
      ) : 0,
    };
  }

  private async checkIPReputation(ipAddress: string): Promise<any> {
    const indicators: string[] = [];

    // Check if IP is blacklisted
    const isBlacklisted = await this.redis.sismember('ip:blacklist', ipAddress);
    if (isBlacklisted) {
      indicators.push('blacklisted_ip');
    }

    // Check if IP is in datacenter ranges (from metadata if available)
    const ipMetaKey = `ip:meta:${ipAddress}`;
    const ipMeta = await this.redis.hgetall(ipMetaKey);

    const isDatacenter = ipMeta.asn && DATACENTER_ASNS.includes(ipMeta.asn);
    if (isDatacenter) {
      indicators.push('datacenter_ip');
    }

    // Check if IP is proxy/VPN
    if (ipMeta.isProxy === 'true' || ipMeta.isVpn === 'true') {
      indicators.push(ipMeta.isProxy === 'true' ? 'proxy_ip' : 'vpn_ip');
    }

    // Check for IP velocity (many users from same IP)
    const ipUsersKey = `ip:users:${ipAddress}`;
    const userCount = await this.redis.scard(ipUsersKey);
    if (userCount > 10) {
      indicators.push('high_user_count_from_ip');
    }

    // Check IP's historical fraud score
    const ipFraudScoreKey = `ip:fraud:score:${ipAddress}`;
    const fraudScore = parseFloat(await this.redis.get(ipFraudScoreKey) || '0');
    if (fraudScore > 50) {
      indicators.push('high_historical_fraud_score');
    }

    const suspicious = indicators.length > 0;

    return {
      suspicious,
      isDatacenter,
      indicators,
      userCount,
      fraudScore,
    };
  }

  private async analyzeDeviceFingerprint(event: BotDetectionEvent): Promise<any> {
    const indicators: string[] = [];

    // Check if device is blacklisted
    const isBlacklisted = await this.redis.sismember('device:blacklist', event.deviceId!);
    if (isBlacklisted) {
      indicators.push('blacklisted_device');
    }

    // Check for device switching frequency
    if (event.userId) {
      const userDevicesKey = `user:devices:recent:${event.userId}`;
      await this.redis.zadd(userDevicesKey, Date.now(), event.deviceId!);
      await this.redis.expire(userDevicesKey, 3600);

      const recentDevices = await this.redis.zrange(userDevicesKey, 0, -1);
      const uniqueDevices = new Set(recentDevices).size;

      if (uniqueDevices > 5) {
        indicators.push('frequent_device_switching');
      }
    }

    // Check if device has suspicious characteristics from metadata
    if (event.metadata?.deviceInfo) {
      const deviceInfo = event.metadata.deviceInfo;

      // Check for headless browser indicators
      if (deviceInfo.webdriver === true) {
        indicators.push('webdriver_detected');
      }

      // Check for automation tools
      if (deviceInfo.phantom || deviceInfo.selenium || deviceInfo.puppeteer) {
        indicators.push('automation_tool_detected');
      }

      // Check for missing expected properties
      if (!deviceInfo.plugins || deviceInfo.plugins.length === 0) {
        indicators.push('no_browser_plugins');
      }

      // Check for inconsistent properties
      if (deviceInfo.platform && deviceInfo.userAgent) {
        const platformFromUA = deviceInfo.userAgent.includes('Windows') ? 'Win32' :
                              deviceInfo.userAgent.includes('Mac') ? 'MacIntel' :
                              deviceInfo.userAgent.includes('Linux') ? 'Linux' : null;
        if (platformFromUA && deviceInfo.platform !== platformFromUA) {
          indicators.push('platform_mismatch');
        }
      }
    }

    const suspicious = indicators.length > 0;

    return {
      suspicious,
      indicators,
      deviceId: event.deviceId,
    };
  }

  private async checkSessionAnomaly(event: BotDetectionEvent): Promise<any> {
    const indicators: string[] = [];
    const identifier = event.userId || event.ipAddress;

    // Get session data
    const sessionKey = `session:${identifier}`;
    const sessionData = await this.redis.hgetall(sessionKey);

    if (!sessionData.startTime) {
      // New session
      await this.redis.hset(sessionKey, {
        startTime: Date.now().toString(),
        requestCount: '1',
        lastRequest: Date.now().toString(),
        endpoints: event.endpoint,
      });
      await this.redis.expire(sessionKey, 3600);
      return { suspicious: false, reason: 'new_session' };
    }

    // Update session
    const requestCount = parseInt(sessionData.requestCount || '0') + 1;
    const lastRequest = parseInt(sessionData.lastRequest || '0');
    const timeSinceLastRequest = Date.now() - lastRequest;

    await this.redis.hset(sessionKey, {
      requestCount: requestCount.toString(),
      lastRequest: Date.now().toString(),
    });

    // Check for session anomalies
    const sessionDuration = Date.now() - parseInt(sessionData.startTime);

    // Impossibly high request rate for session duration
    if (sessionDuration > 0) {
      const requestsPerMinute = (requestCount / sessionDuration) * 60000;
      if (requestsPerMinute > 120) {
        indicators.push('high_session_request_rate');
      }
    }

    // Request immediately after long gap (session hijacking indicator)
    if (timeSinceLastRequest > 1800000 && timeSinceLastRequest < 3600000) {
      // 30-60 minute gap - check if user/device changed
      if (event.deviceId !== sessionData.lastDeviceId) {
        indicators.push('device_change_after_gap');
      }
    }

    // Store device for next check
    if (event.deviceId) {
      await this.redis.hset(sessionKey, 'lastDeviceId', event.deviceId);
    }

    const suspicious = indicators.length > 0;

    return {
      suspicious,
      indicators,
      sessionDuration,
      requestCount,
      timeSinceLastRequest,
    };
  }

  private async checkEndpointAbuse(event: BotDetectionEvent): Promise<any> {
    const indicators: string[] = [];
    const identifier = event.userId || event.ipAddress;

    // Sensitive endpoints that require stricter monitoring
    const sensitiveEndpoints = [
      '/api/auth/login',
      '/api/auth/register',
      '/api/auth/forgot-password',
      '/api/payments',
      '/api/promo/redeem',
      '/api/wallet/topup',
    ];

    const isSensitive = sensitiveEndpoints.some(ep => event.endpoint.startsWith(ep));

    if (isSensitive) {
      // Check abuse rate for sensitive endpoints
      const endpointKey = `endpoint:abuse:${identifier}:${event.endpoint}`;
      const count = await this.redis.incr(endpointKey);
      if (count === 1) {
        await this.redis.expire(endpointKey, 3600);
      }

      // Lower thresholds for sensitive endpoints
      const thresholds: Record<string, number> = {
        '/api/auth/login': 10,
        '/api/auth/register': 3,
        '/api/auth/forgot-password': 5,
        '/api/payments': 20,
        '/api/promo/redeem': 10,
        '/api/wallet/topup': 10,
      };

      for (const [ep, threshold] of Object.entries(thresholds)) {
        if (event.endpoint.startsWith(ep) && count > threshold) {
          indicators.push(`${ep.replace(/\//g, '_')}_abuse`);
        }
      }
    }

    // Check for enumeration attempts (sequential IDs in endpoints)
    const idPattern = /\/(\d+)(?:\/|$)/;
    const match = event.endpoint.match(idPattern);
    if (match) {
      const currentId = parseInt(match[1]);
      const enumKey = `enum:${identifier}:${event.endpoint.replace(idPattern, '/:id')}`;

      // Store recent IDs accessed
      await this.redis.zadd(enumKey, Date.now(), currentId.toString());
      await this.redis.expire(enumKey, 300);

      const recentIds = (await this.redis.zrange(enumKey, 0, -1)).map(Number);
      if (recentIds.length >= 10) {
        // Check if IDs are sequential
        const sorted = [...recentIds].sort((a, b) => a - b);
        let sequentialCount = 0;
        for (let i = 1; i < sorted.length; i++) {
          if (sorted[i] - sorted[i - 1] === 1) {
            sequentialCount++;
          }
        }
        if (sequentialCount / (sorted.length - 1) > 0.8) {
          indicators.push('enumeration_detected');
        }
      }
    }

    const suspicious = indicators.length > 0;

    return {
      suspicious,
      indicators,
      endpoint: event.endpoint,
      isSensitive,
    };
  }

  private async storeDetection(
    event: BotDetectionEvent,
    score: number,
    patterns: string[]
  ): Promise<void> {
    const detectionKey = `bot:detections:${Date.now()}`;
    await this.redis.setex(detectionKey, 86400 * 30, JSON.stringify({
      eventId: event.eventId,
      userId: event.userId,
      ipAddress: event.ipAddress,
      score,
      patterns,
      timestamp: Date.now(),
    }));

    // Update IP reputation
    const ipFraudScoreKey = `ip:fraud:score:${event.ipAddress}`;
    const currentScore = parseFloat(await this.redis.get(ipFraudScoreKey) || '0');
    const newScore = Math.min(100, currentScore + (score * 0.2));
    await this.redis.setex(ipFraudScoreKey, 86400 * 30, newScore.toString());

    // If score is very high, add to temporary blacklist
    if (score >= 80) {
      await this.redis.sadd('ip:blacklist:temp', event.ipAddress);
      await this.redis.expire('ip:blacklist:temp', 3600); // 1 hour temporary ban

      logger.warn({
        event: 'ip-temporarily-blocked',
        ipAddress: event.ipAddress,
        score,
        patterns,
      });
    }
  }

  // Public method to check if an IP/user is rate limited
  async isRateLimited(identifier: string): Promise<boolean> {
    const secondCount = parseInt(await this.redis.get(`ratelimit:second:${identifier}`) || '0');
    const minuteCount = parseInt(await this.redis.get(`ratelimit:minute:${identifier}`) || '0');

    return secondCount > this.REQUESTS_PER_SECOND * 2 ||
           minuteCount > this.REQUESTS_PER_MINUTE * 2;
  }

  // Public method to get rate limit status
  async getRateLimitStatus(identifier: string): Promise<{
    limited: boolean;
    remaining: { second: number; minute: number; hour: number; day: number };
    resetIn: { second: number; minute: number; hour: number; day: number };
  }> {
    const secondCount = parseInt(await this.redis.get(`ratelimit:second:${identifier}`) || '0');
    const minuteCount = parseInt(await this.redis.get(`ratelimit:minute:${identifier}`) || '0');
    const hourCount = parseInt(await this.redis.get(`ratelimit:hour:${identifier}`) || '0');
    const dayCount = parseInt(await this.redis.get(`ratelimit:day:${identifier}`) || '0');

    const secondTTL = await this.redis.ttl(`ratelimit:second:${identifier}`);
    const minuteTTL = await this.redis.ttl(`ratelimit:minute:${identifier}`);
    const hourTTL = await this.redis.ttl(`ratelimit:hour:${identifier}`);
    const dayTTL = await this.redis.ttl(`ratelimit:day:${identifier}`);

    return {
      limited: secondCount > this.REQUESTS_PER_SECOND || minuteCount > this.REQUESTS_PER_MINUTE,
      remaining: {
        second: Math.max(0, this.REQUESTS_PER_SECOND - secondCount),
        minute: Math.max(0, this.REQUESTS_PER_MINUTE - minuteCount),
        hour: Math.max(0, this.REQUESTS_PER_HOUR - hourCount),
        day: Math.max(0, this.REQUESTS_PER_DAY - dayCount),
      },
      resetIn: {
        second: Math.max(0, secondTTL),
        minute: Math.max(0, minuteTTL),
        hour: Math.max(0, hourTTL),
        day: Math.max(0, dayTTL),
      },
    };
  }
}
