import Redis from 'ioredis';
import { config } from '../config/index';
import { logger } from '../config/logger';
import {
  LoyaltyAccount,
  LoyaltyTier,
  UserType,
  PointsTransaction,
  Challenge,
  UserChallenge,
  Reward,
  UserReward,
  Referral,
} from '../types/index';

// ===========================================
// REDIS CLIENT
// ===========================================

export const redis = new Redis({
  host: config.redis.host,
  port: config.redis.port,
  password: config.redis.password,
  retryStrategy: (times) => {
    const delay = Math.min(times * 50, 2000);
    return delay;
  },
});

redis.on('connect', () => {
  logger.info('Connected to Redis');
});

redis.on('error', (error) => {
  logger.error({ error }, 'Redis connection error');
});

// ===========================================
// KEY PATTERNS
// ===========================================

const KEYS = {
  account: (id: string) => `loyalty:account:${id}`,
  userAccount: (userId: string) => `loyalty:user_account:${userId}`,
  transaction: (id: string) => `loyalty:transaction:${id}`,
  userTransactions: (userId: string) => `loyalty:user_transactions:${userId}`,
  challenge: (id: string) => `loyalty:challenge:${id}`,
  activeChallenges: 'loyalty:active_challenges',
  userChallenge: (id: string) => `loyalty:user_challenge:${id}`,
  userChallenges: (userId: string) => `loyalty:user_challenges:${userId}`,
  reward: (id: string) => `loyalty:reward:${id}`,
  availableRewards: 'loyalty:available_rewards',
  userReward: (id: string) => `loyalty:user_reward:${id}`,
  userRewards: (userId: string) => `loyalty:user_rewards:${userId}`,
  referral: (id: string) => `loyalty:referral:${id}`,
  referralCode: (code: string) => `loyalty:referral_code:${code}`,
  userReferrals: (userId: string) => `loyalty:user_referrals:${userId}`,
  leaderboard: (period: string) => `loyalty:leaderboard:${period}`,
};

// ===========================================
// ACCOUNT STORE
// ===========================================

export const accountStore = {
  async save(account: LoyaltyAccount): Promise<void> {
    const key = KEYS.account(account.id);
    const data = {
      ...account,
      tierExpiresAt: account.tierExpiresAt.toISOString(),
      lastRideDate: account.lastRideDate?.toISOString(),
      createdAt: account.createdAt.toISOString(),
      updatedAt: account.updatedAt.toISOString(),
    };

    const pipeline = redis.pipeline();
    pipeline.hset(key, data as any);
    pipeline.set(KEYS.userAccount(account.userId), account.id);
    await pipeline.exec();
  },

  async getById(id: string): Promise<LoyaltyAccount | null> {
    const data = await redis.hgetall(KEYS.account(id));
    if (!data || Object.keys(data).length === 0) return null;
    return parseAccount(data);
  },

  async getByUserId(userId: string): Promise<LoyaltyAccount | null> {
    const accountId = await redis.get(KEYS.userAccount(userId));
    if (!accountId) return null;
    return this.getById(accountId);
  },

  async updatePoints(
    accountId: string,
    pointsDelta: number,
    lifetimeDelta: number
  ): Promise<void> {
    const pipeline = redis.pipeline();
    pipeline.hincrbyfloat(KEYS.account(accountId), 'currentPoints', pointsDelta);
    pipeline.hincrbyfloat(KEYS.account(accountId), 'lifetimePoints', lifetimeDelta);
    pipeline.hincrbyfloat(KEYS.account(accountId), 'tierPoints', lifetimeDelta > 0 ? lifetimeDelta : 0);
    pipeline.hset(KEYS.account(accountId), 'updatedAt', new Date().toISOString());
    await pipeline.exec();
  },

  async updateTier(accountId: string, tier: LoyaltyTier, expiresAt: Date): Promise<void> {
    await redis.hset(KEYS.account(accountId), {
      tier,
      tierExpiresAt: expiresAt.toISOString(),
      updatedAt: new Date().toISOString(),
    });
  },

  async updateStreak(accountId: string, streak: number, lastRideDate: Date): Promise<void> {
    const account = await this.getById(accountId);
    const longestStreak = account ? Math.max(account.longestStreak, streak) : streak;

    await redis.hset(KEYS.account(accountId), {
      currentStreak: streak,
      longestStreak,
      lastRideDate: lastRideDate.toISOString(),
      updatedAt: new Date().toISOString(),
    });
  },

  async incrementRides(accountId: string, spending: number): Promise<void> {
    const pipeline = redis.pipeline();
    pipeline.hincrby(KEYS.account(accountId), 'totalRides', 1);
    pipeline.hincrbyfloat(KEYS.account(accountId), 'totalSpending', spending);
    pipeline.hset(KEYS.account(accountId), 'updatedAt', new Date().toISOString());
    await pipeline.exec();
  },

  async getByReferralCode(code: string): Promise<LoyaltyAccount | null> {
    const accountId = await redis.get(KEYS.referralCode(code));
    if (!accountId) return null;
    return this.getById(accountId);
  },
};

// ===========================================
// TRANSACTION STORE
// ===========================================

export const transactionStore = {
  async save(transaction: PointsTransaction): Promise<void> {
    const key = KEYS.transaction(transaction.id);
    const data = {
      ...transaction,
      expiresAt: transaction.expiresAt?.toISOString(),
      createdAt: transaction.createdAt.toISOString(),
    };

    const pipeline = redis.pipeline();
    pipeline.hset(key, data as any);
    pipeline.lpush(KEYS.userTransactions(transaction.userId), transaction.id);
    pipeline.ltrim(KEYS.userTransactions(transaction.userId), 0, 99); // Keep last 100

    // Set expiry if applicable
    if (transaction.expiresAt) {
      const ttl = Math.floor((transaction.expiresAt.getTime() - Date.now()) / 1000);
      if (ttl > 0) {
        pipeline.expire(key, ttl);
      }
    }

    await pipeline.exec();
  },

  async getById(id: string): Promise<PointsTransaction | null> {
    const data = await redis.hgetall(KEYS.transaction(id));
    if (!data || Object.keys(data).length === 0) return null;
    return parseTransaction(data);
  },

  async getByUser(userId: string, limit = 20): Promise<PointsTransaction[]> {
    const ids = await redis.lrange(KEYS.userTransactions(userId), 0, limit - 1);
    const transactions: PointsTransaction[] = [];

    for (const id of ids) {
      const tx = await this.getById(id);
      if (tx) transactions.push(tx);
    }

    return transactions;
  },
};

// ===========================================
// CHALLENGE STORE
// ===========================================

export const challengeStore = {
  async save(challenge: Challenge): Promise<void> {
    const key = KEYS.challenge(challenge.id);
    const data = {
      ...challenge,
      reward: JSON.stringify(challenge.reward),
      startDate: challenge.startDate.toISOString(),
      endDate: challenge.endDate.toISOString(),
    };

    const pipeline = redis.pipeline();
    pipeline.hset(key, data as any);

    if (challenge.isActive) {
      pipeline.sadd(KEYS.activeChallenges, challenge.id);
    } else {
      pipeline.srem(KEYS.activeChallenges, challenge.id);
    }

    await pipeline.exec();
  },

  async getById(id: string): Promise<Challenge | null> {
    const data = await redis.hgetall(KEYS.challenge(id));
    if (!data || Object.keys(data).length === 0) return null;
    return parseChallenge(data);
  },

  async getActiveChallenges(): Promise<Challenge[]> {
    const ids = await redis.smembers(KEYS.activeChallenges);
    const challenges: Challenge[] = [];

    for (const id of ids) {
      const challenge = await this.getById(id);
      if (challenge) challenges.push(challenge);
    }

    return challenges;
  },
};

export const userChallengeStore = {
  async save(userChallenge: UserChallenge): Promise<void> {
    const key = KEYS.userChallenge(userChallenge.id);
    const data = {
      ...userChallenge,
      challenge: JSON.stringify(userChallenge.challenge),
      completedAt: userChallenge.completedAt?.toISOString(),
      claimedAt: userChallenge.claimedAt?.toISOString(),
      createdAt: userChallenge.createdAt.toISOString(),
    };

    const pipeline = redis.pipeline();
    pipeline.hset(key, data as any);
    pipeline.sadd(KEYS.userChallenges(userChallenge.userId), userChallenge.id);
    await pipeline.exec();
  },

  async getById(id: string): Promise<UserChallenge | null> {
    const data = await redis.hgetall(KEYS.userChallenge(id));
    if (!data || Object.keys(data).length === 0) return null;
    return parseUserChallenge(data);
  },

  async getByUser(userId: string): Promise<UserChallenge[]> {
    const ids = await redis.smembers(KEYS.userChallenges(userId));
    const challenges: UserChallenge[] = [];

    for (const id of ids) {
      const uc = await this.getById(id);
      if (uc) challenges.push(uc);
    }

    return challenges;
  },

  async updateProgress(id: string, currentValue: number): Promise<void> {
    await redis.hset(KEYS.userChallenge(id), 'currentValue', currentValue);
  },
};

// ===========================================
// REWARD STORE
// ===========================================

export const rewardStore = {
  async save(reward: Reward): Promise<void> {
    const key = KEYS.reward(reward.id);

    const pipeline = redis.pipeline();
    pipeline.hset(key, reward as any);

    if (reward.isActive) {
      pipeline.sadd(KEYS.availableRewards, reward.id);
    } else {
      pipeline.srem(KEYS.availableRewards, reward.id);
    }

    await pipeline.exec();
  },

  async getById(id: string): Promise<Reward | null> {
    const data = await redis.hgetall(KEYS.reward(id));
    if (!data || Object.keys(data).length === 0) return null;
    return parseReward(data);
  },

  async getAvailableRewards(): Promise<Reward[]> {
    const ids = await redis.smembers(KEYS.availableRewards);
    const rewards: Reward[] = [];

    for (const id of ids) {
      const reward = await this.getById(id);
      if (reward) rewards.push(reward);
    }

    return rewards;
  },
};

export const userRewardStore = {
  async save(userReward: UserReward): Promise<void> {
    const key = KEYS.userReward(userReward.id);
    const data = {
      ...userReward,
      reward: JSON.stringify(userReward.reward),
      usedAt: userReward.usedAt?.toISOString(),
      expiresAt: userReward.expiresAt.toISOString(),
      createdAt: userReward.createdAt.toISOString(),
    };

    const pipeline = redis.pipeline();
    pipeline.hset(key, data as any);
    pipeline.sadd(KEYS.userRewards(userReward.userId), userReward.id);
    await pipeline.exec();
  },

  async getById(id: string): Promise<UserReward | null> {
    const data = await redis.hgetall(KEYS.userReward(id));
    if (!data || Object.keys(data).length === 0) return null;
    return parseUserReward(data);
  },

  async getByUser(userId: string): Promise<UserReward[]> {
    const ids = await redis.smembers(KEYS.userRewards(userId));
    const rewards: UserReward[] = [];

    for (const id of ids) {
      const ur = await this.getById(id);
      if (ur) rewards.push(ur);
    }

    return rewards;
  },

  async getByCode(code: string): Promise<UserReward | null> {
    // This would need a code index - simplified for now
    return null;
  },
};

// ===========================================
// REFERRAL STORE
// ===========================================

export const referralStore = {
  async save(referral: Referral): Promise<void> {
    const key = KEYS.referral(referral.id);
    const data = {
      ...referral,
      completedAt: referral.completedAt?.toISOString(),
      rewardedAt: referral.rewardedAt?.toISOString(),
      createdAt: referral.createdAt.toISOString(),
    };

    const pipeline = redis.pipeline();
    pipeline.hset(key, data as any);
    pipeline.sadd(KEYS.userReferrals(referral.referrerId), referral.id);
    await pipeline.exec();
  },

  async getById(id: string): Promise<Referral | null> {
    const data = await redis.hgetall(KEYS.referral(id));
    if (!data || Object.keys(data).length === 0) return null;
    return parseReferral(data);
  },

  async getByReferrer(userId: string): Promise<Referral[]> {
    const ids = await redis.smembers(KEYS.userReferrals(userId));
    const referrals: Referral[] = [];

    for (const id of ids) {
      const ref = await this.getById(id);
      if (ref) referrals.push(ref);
    }

    return referrals;
  },
};

// ===========================================
// LEADERBOARD
// ===========================================

export const leaderboardStore = {
  async updateScore(userId: string, points: number, period: string): Promise<void> {
    await redis.zincrby(KEYS.leaderboard(period), points, userId);
  },

  async getTopUsers(period: string, limit = 10): Promise<Array<{ userId: string; points: number }>> {
    const results = await redis.zrevrange(KEYS.leaderboard(period), 0, limit - 1, 'WITHSCORES');

    const leaderboard: Array<{ userId: string; points: number }> = [];
    for (let i = 0; i < results.length; i += 2) {
      leaderboard.push({
        userId: results[i],
        points: parseInt(results[i + 1], 10),
      });
    }

    return leaderboard;
  },

  async getUserRank(userId: string, period: string): Promise<number | null> {
    const rank = await redis.zrevrank(KEYS.leaderboard(period), userId);
    return rank !== null ? rank + 1 : null;
  },
};

// ===========================================
// PARSE FUNCTIONS
// ===========================================

function parseAccount(data: Record<string, string>): LoyaltyAccount {
  return {
    id: data.id,
    userId: data.userId,
    userType: data.userType as UserType,
    currentPoints: parseFloat(data.currentPoints || '0'),
    lifetimePoints: parseFloat(data.lifetimePoints || '0'),
    pendingPoints: parseFloat(data.pendingPoints || '0'),
    tier: data.tier as LoyaltyTier,
    tierPoints: parseFloat(data.tierPoints || '0'),
    tierExpiresAt: new Date(data.tierExpiresAt),
    currentStreak: parseInt(data.currentStreak || '0', 10),
    longestStreak: parseInt(data.longestStreak || '0', 10),
    lastRideDate: data.lastRideDate ? new Date(data.lastRideDate) : undefined,
    referralCode: data.referralCode,
    referralCount: parseInt(data.referralCount || '0', 10),
    referralEarnings: parseFloat(data.referralEarnings || '0'),
    totalRides: parseInt(data.totalRides || '0', 10),
    totalSpending: parseFloat(data.totalSpending || '0'),
    averageRating: parseFloat(data.averageRating || '0'),
    createdAt: new Date(data.createdAt),
    updatedAt: new Date(data.updatedAt),
  };
}

function parseTransaction(data: Record<string, string>): PointsTransaction {
  return {
    id: data.id,
    accountId: data.accountId,
    userId: data.userId,
    type: data.type as any,
    points: parseFloat(data.points),
    balance: parseFloat(data.balance),
    description: data.description,
    referenceId: data.referenceId,
    referenceType: data.referenceType,
    expiresAt: data.expiresAt ? new Date(data.expiresAt) : undefined,
    createdAt: new Date(data.createdAt),
  };
}

function parseChallenge(data: Record<string, string>): Challenge {
  return {
    id: data.id,
    title: data.title,
    description: data.description,
    type: data.type as any,
    userType: data.userType as UserType,
    targetValue: parseFloat(data.targetValue),
    reward: JSON.parse(data.reward),
    startDate: new Date(data.startDate),
    endDate: new Date(data.endDate),
    isActive: data.isActive === 'true',
    tier: data.tier as LoyaltyTier | undefined,
  };
}

function parseUserChallenge(data: Record<string, string>): UserChallenge {
  return {
    id: data.id,
    userId: data.userId,
    challengeId: data.challengeId,
    challenge: JSON.parse(data.challenge),
    currentValue: parseFloat(data.currentValue || '0'),
    status: data.status as any,
    completedAt: data.completedAt ? new Date(data.completedAt) : undefined,
    claimedAt: data.claimedAt ? new Date(data.claimedAt) : undefined,
    createdAt: new Date(data.createdAt),
  };
}

function parseReward(data: Record<string, string>): Reward {
  return {
    id: data.id,
    name: data.name,
    description: data.description,
    type: data.type as any,
    value: parseFloat(data.value),
    pointsCost: parseInt(data.pointsCost, 10),
    tier: data.tier as LoyaltyTier | undefined,
    userType: data.userType as UserType,
    isActive: data.isActive === 'true',
    expirationDays: parseInt(data.expirationDays, 10),
    maxRedemptions: data.maxRedemptions ? parseInt(data.maxRedemptions, 10) : undefined,
    currentRedemptions: parseInt(data.currentRedemptions || '0', 10),
    imageUrl: data.imageUrl,
  };
}

function parseUserReward(data: Record<string, string>): UserReward {
  return {
    id: data.id,
    userId: data.userId,
    rewardId: data.rewardId,
    reward: JSON.parse(data.reward),
    code: data.code,
    status: data.status as any,
    usedAt: data.usedAt ? new Date(data.usedAt) : undefined,
    expiresAt: new Date(data.expiresAt),
    createdAt: new Date(data.createdAt),
  };
}

function parseReferral(data: Record<string, string>): Referral {
  return {
    id: data.id,
    referrerId: data.referrerId,
    referredUserId: data.referredUserId,
    referralCode: data.referralCode,
    status: data.status as any,
    referrerBonus: parseFloat(data.referrerBonus),
    referredBonus: parseFloat(data.referredBonus),
    completedAt: data.completedAt ? new Date(data.completedAt) : undefined,
    rewardedAt: data.rewardedAt ? new Date(data.rewardedAt) : undefined,
    createdAt: new Date(data.createdAt),
  };
}
