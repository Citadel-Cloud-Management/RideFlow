import { v4 as uuidv4 } from 'uuid';
import { addDays, differenceInHours, startOfMonth, format } from 'date-fns';
import { logger } from '../config/logger';
import { config } from '../config/index';
import { TIERS, getTierByPoints, getNextTier, getPointsToNextTier } from '../config/tiers';
import {
  LoyaltyAccount,
  LoyaltyTier,
  UserType,
  PointsTransaction,
  PointsTransactionType,
  Challenge,
  UserChallenge,
  ChallengeStatus,
  ChallengeType,
  Reward,
  UserReward,
  Referral,
  EarnPointsRequest,
  GetLoyaltyStatusResponse,
} from '../types/index';
import {
  accountStore,
  transactionStore,
  challengeStore,
  userChallengeStore,
  rewardStore,
  userRewardStore,
  referralStore,
  leaderboardStore,
} from '../database/redis';
import { notificationClient } from './clients/notificationClient';
import { eventPublisher } from '../events/publisher';

// ===========================================
// LOYALTY SERVICE
// ===========================================

export class LoyaltyService {
  /**
   * Get or create loyalty account for user
   */
  async getOrCreateAccount(userId: string, userType: UserType): Promise<LoyaltyAccount> {
    let account = await accountStore.getByUserId(userId);

    if (!account) {
      account = await this.createAccount(userId, userType);
    }

    return account;
  }

  /**
   * Create new loyalty account
   */
  private async createAccount(userId: string, userType: UserType): Promise<LoyaltyAccount> {
    const referralCode = this.generateReferralCode(userId);

    const account: LoyaltyAccount = {
      id: uuidv4(),
      userId,
      userType,
      currentPoints: config.loyalty.signupBonus,
      lifetimePoints: config.loyalty.signupBonus,
      pendingPoints: 0,
      tier: LoyaltyTier.BRONZE,
      tierPoints: config.loyalty.signupBonus,
      tierExpiresAt: addDays(new Date(), config.loyalty.tierPeriodDays),
      currentStreak: 0,
      longestStreak: 0,
      referralCode,
      referralCount: 0,
      referralEarnings: 0,
      totalRides: 0,
      totalSpending: 0,
      averageRating: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    await accountStore.save(account);

    // Record signup bonus transaction
    if (config.loyalty.signupBonus > 0) {
      await this.recordTransaction(account, {
        type: PointsTransactionType.SIGNUP_BONUS,
        points: config.loyalty.signupBonus,
        description: 'Welcome bonus for joining RideFlow!',
      });
    }

    logger.info({ userId, accountId: account.id }, 'Created loyalty account');

    return account;
  }

  /**
   * Get loyalty status with all details
   */
  async getLoyaltyStatus(userId: string): Promise<GetLoyaltyStatusResponse | null> {
    const account = await accountStore.getByUserId(userId);
    if (!account) return null;

    const tierConfig = TIERS[account.tier];
    const nextTier = getNextTier(account.tier);
    const pointsToNextTier = getPointsToNextTier(account.tierPoints, account.tier);

    // Get active challenges
    const userChallenges = await userChallengeStore.getByUser(userId);
    const activeChallenges = userChallenges.filter(
      (c) => c.status === ChallengeStatus.ACTIVE || c.status === ChallengeStatus.COMPLETED
    );

    // Get available rewards
    const userRewards = await userRewardStore.getByUser(userId);
    const availableRewards = userRewards.filter((r) => r.status === 'available');

    // Get recent transactions
    const recentTransactions = await transactionStore.getByUser(userId, 10);

    return {
      account,
      tierConfig,
      nextTier: nextTier || undefined,
      pointsToNextTier: pointsToNextTier || undefined,
      activeChallenges,
      availableRewards,
      recentTransactions,
    };
  }

  /**
   * Earn points
   */
  async earnPoints(request: EarnPointsRequest): Promise<PointsTransaction> {
    const { userId, userType, type, amount, referenceId, referenceType, description } = request;

    const account = await this.getOrCreateAccount(userId, userType);
    const tierConfig = TIERS[account.tier];

    // Apply tier multiplier
    let finalPoints = amount * tierConfig.benefits.pointsMultiplier;

    // Apply streak bonus
    const streakBonus = this.calculateStreakBonus(account.currentStreak);
    finalPoints *= 1 + streakBonus;

    finalPoints = Math.round(finalPoints);

    // Update account
    await accountStore.updatePoints(account.id, finalPoints, finalPoints);

    // Update streak if ride
    if (type === PointsTransactionType.RIDE_COMPLETED) {
      await this.updateStreak(account);
    }

    // Record transaction
    const transaction = await this.recordTransaction(account, {
      type,
      points: finalPoints,
      description: description || this.getTransactionDescription(type, finalPoints),
      referenceId,
      referenceType,
    });

    // Check tier upgrade
    const updatedAccount = await accountStore.getById(account.id);
    if (updatedAccount) {
      await this.checkTierUpgrade(updatedAccount);
    }

    // Update leaderboard
    const period = format(startOfMonth(new Date()), 'yyyy-MM');
    await leaderboardStore.updateScore(userId, finalPoints, period);

    // Update challenge progress
    await this.updateChallengeProgress(userId, type, amount);

    // Publish event
    await eventPublisher.publishPointsEarned({
      userId,
      accountId: account.id,
      points: finalPoints,
      type,
      newBalance: (updatedAccount?.currentPoints || 0),
      referenceId,
    });

    logger.debug({ userId, points: finalPoints, type }, 'Points earned');

    return transaction;
  }

  /**
   * Record ride completion
   */
  async recordRideCompletion(params: {
    userId: string;
    userType: UserType;
    rideId: string;
    fareAmount: number;
    rating?: number;
  }): Promise<PointsTransaction> {
    const { userId, userType, rideId, fareAmount, rating } = params;

    // Base points from fare
    const basePoints = Math.round(fareAmount * config.loyalty.pointsPerDollar);

    // Earn points for ride
    const transaction = await this.earnPoints({
      userId,
      userType,
      type: PointsTransactionType.RIDE_COMPLETED,
      amount: basePoints,
      referenceId: rideId,
      referenceType: 'ride',
    });

    // Update ride stats
    const account = await accountStore.getByUserId(userId);
    if (account) {
      await accountStore.incrementRides(account.id, fareAmount);
    }

    // Bonus for 5-star rating
    if (rating === 5) {
      await this.earnPoints({
        userId,
        userType,
        type: PointsTransactionType.RATING_BONUS,
        amount: 50,
        referenceId: rideId,
        referenceType: 'ride',
        description: 'Bonus for 5-star rating!',
      });
    }

    return transaction;
  }

  /**
   * Redeem reward
   */
  async redeemReward(userId: string, rewardId: string): Promise<UserReward> {
    const account = await accountStore.getByUserId(userId);
    if (!account) {
      throw new Error('Loyalty account not found');
    }

    const reward = await rewardStore.getById(rewardId);
    if (!reward) {
      throw new Error('Reward not found');
    }

    if (!reward.isActive) {
      throw new Error('Reward is no longer available');
    }

    // Check tier requirement
    if (reward.tier) {
      const tierOrder = [LoyaltyTier.BRONZE, LoyaltyTier.SILVER, LoyaltyTier.GOLD, LoyaltyTier.PLATINUM];
      if (tierOrder.indexOf(account.tier) < tierOrder.indexOf(reward.tier)) {
        throw new Error(`This reward requires ${reward.tier} tier or higher`);
      }
    }

    // Check points
    if (account.currentPoints < reward.pointsCost) {
      throw new Error('Insufficient points');
    }

    // Check max redemptions
    if (reward.maxRedemptions && reward.currentRedemptions >= reward.maxRedemptions) {
      throw new Error('Reward is sold out');
    }

    // Deduct points
    await accountStore.updatePoints(account.id, -reward.pointsCost, 0);

    // Create user reward
    const userReward: UserReward = {
      id: uuidv4(),
      userId,
      rewardId,
      reward,
      code: this.generateRewardCode(),
      status: 'available',
      expiresAt: addDays(new Date(), reward.expirationDays),
      createdAt: new Date(),
    };

    await userRewardStore.save(userReward);

    // Record transaction
    await this.recordTransaction(account, {
      type: PointsTransactionType.REDEMPTION,
      points: -reward.pointsCost,
      description: `Redeemed: ${reward.name}`,
      referenceId: userReward.id,
      referenceType: 'reward',
    });

    // Update reward redemption count
    reward.currentRedemptions += 1;
    await rewardStore.save(reward);

    // Notify user
    await notificationClient.notifyRewardRedeemed({
      userId,
      rewardName: reward.name,
      code: userReward.code,
      expiresAt: userReward.expiresAt,
    });

    // Publish event
    await eventPublisher.publishRewardRedeemed({
      userId,
      rewardId,
      rewardName: reward.name,
      pointsSpent: reward.pointsCost,
      rewardCode: userReward.code,
    });

    logger.info({ userId, rewardId, points: reward.pointsCost }, 'Reward redeemed');

    return userReward;
  }

  /**
   * Apply referral code
   */
  async applyReferralCode(userId: string, referralCode: string): Promise<Referral> {
    // Find referrer
    const referrer = await accountStore.getByReferralCode(referralCode);
    if (!referrer) {
      throw new Error('Invalid referral code');
    }

    if (referrer.userId === userId) {
      throw new Error('You cannot use your own referral code');
    }

    // Check if user already used a referral
    const account = await accountStore.getByUserId(userId);
    if (!account) {
      throw new Error('User account not found');
    }

    // Create referral record
    const referral: Referral = {
      id: uuidv4(),
      referrerId: referrer.userId,
      referredUserId: userId,
      referralCode,
      status: 'pending',
      referrerBonus: config.loyalty.referralBonusReferrer,
      referredBonus: config.loyalty.referralBonusReferred,
      createdAt: new Date(),
    };

    await referralStore.save(referral);

    // Give bonus to referred user immediately
    await this.earnPoints({
      userId,
      userType: account.userType,
      type: PointsTransactionType.REFERRAL_BONUS,
      amount: config.loyalty.referralBonusReferred,
      referenceId: referral.id,
      referenceType: 'referral',
      description: 'Welcome bonus for using a referral code!',
    });

    logger.info({ userId, referrerId: referrer.userId }, 'Referral code applied');

    return referral;
  }

  /**
   * Complete referral (after first ride)
   */
  async completeReferral(referredUserId: string): Promise<void> {
    // Find pending referral
    const referrals = await referralStore.getByReferrer(referredUserId);
    const pendingReferral = referrals.find((r) => r.status === 'pending');

    if (!pendingReferral) return;

    // Update referral status
    pendingReferral.status = 'completed';
    pendingReferral.completedAt = new Date();
    await referralStore.save(pendingReferral);

    // Give bonus to referrer
    const referrerAccount = await accountStore.getByUserId(pendingReferral.referrerId);
    if (referrerAccount) {
      await this.earnPoints({
        userId: pendingReferral.referrerId,
        userType: referrerAccount.userType,
        type: PointsTransactionType.REFERRAL_BONUS,
        amount: config.loyalty.referralBonusReferrer,
        referenceId: pendingReferral.id,
        referenceType: 'referral',
        description: 'Referral bonus - your friend completed their first ride!',
      });

      // Update referrer stats
      referrerAccount.referralCount += 1;
      referrerAccount.referralEarnings += config.loyalty.referralBonusReferrer;
      await accountStore.save(referrerAccount);

      // Notify referrer
      await notificationClient.notifyReferralCompleted({
        userId: pendingReferral.referrerId,
        points: config.loyalty.referralBonusReferrer,
      });
    }

    logger.info({ referrerId: pendingReferral.referrerId, referredUserId }, 'Referral completed');
  }

  /**
   * Join challenge
   */
  async joinChallenge(userId: string, challengeId: string): Promise<UserChallenge> {
    const account = await accountStore.getByUserId(userId);
    if (!account) {
      throw new Error('Loyalty account not found');
    }

    const challenge = await challengeStore.getById(challengeId);
    if (!challenge) {
      throw new Error('Challenge not found');
    }

    if (!challenge.isActive) {
      throw new Error('Challenge is no longer active');
    }

    if (challenge.userType !== account.userType) {
      throw new Error('This challenge is not available for your account type');
    }

    // Check if already joined
    const existing = await userChallengeStore.getByUser(userId);
    if (existing.find((c) => c.challengeId === challengeId)) {
      throw new Error('Already joined this challenge');
    }

    const userChallenge: UserChallenge = {
      id: uuidv4(),
      userId,
      challengeId,
      challenge,
      currentValue: 0,
      status: ChallengeStatus.ACTIVE,
      createdAt: new Date(),
    };

    await userChallengeStore.save(userChallenge);

    logger.info({ userId, challengeId }, 'User joined challenge');

    return userChallenge;
  }

  /**
   * Claim challenge reward
   */
  async claimChallengeReward(userId: string, userChallengeId: string): Promise<void> {
    const userChallenge = await userChallengeStore.getById(userChallengeId);
    if (!userChallenge) {
      throw new Error('Challenge not found');
    }

    if (userChallenge.userId !== userId) {
      throw new Error('Not authorized');
    }

    if (userChallenge.status !== ChallengeStatus.COMPLETED) {
      throw new Error('Challenge not completed');
    }

    // Mark as claimed
    userChallenge.status = ChallengeStatus.CLAIMED;
    userChallenge.claimedAt = new Date();
    await userChallengeStore.save(userChallenge);

    // Award points
    const account = await accountStore.getByUserId(userId);
    if (account) {
      await this.earnPoints({
        userId,
        userType: account.userType,
        type: PointsTransactionType.CHALLENGE_COMPLETED,
        amount: userChallenge.challenge.reward.pointsBonus,
        referenceId: userChallengeId,
        referenceType: 'challenge',
        description: `Completed: ${userChallenge.challenge.title}`,
      });
    }

    // Notify user
    await notificationClient.notifyChallengeCompleted({
      userId,
      challengeTitle: userChallenge.challenge.title,
      pointsEarned: userChallenge.challenge.reward.pointsBonus,
    });

    logger.info({ userId, challengeId: userChallenge.challengeId }, 'Challenge reward claimed');
  }

  /**
   * Get leaderboard
   */
  async getLeaderboard(period?: string, limit = 10): Promise<Array<{ userId: string; points: number; rank: number }>> {
    const leaderboardPeriod = period || format(startOfMonth(new Date()), 'yyyy-MM');
    const topUsers = await leaderboardStore.getTopUsers(leaderboardPeriod, limit);

    return topUsers.map((entry, index) => ({
      ...entry,
      rank: index + 1,
    }));
  }

  /**
   * Get user's rank
   */
  async getUserRank(userId: string, period?: string): Promise<number | null> {
    const leaderboardPeriod = period || format(startOfMonth(new Date()), 'yyyy-MM');
    return leaderboardStore.getUserRank(userId, leaderboardPeriod);
  }

  /**
   * Get tier benefits for ride
   */
  async getTierBenefits(userId: string): Promise<{
    discountPercent: number;
    surgeProtection: boolean;
    priorityMatching: boolean;
  }> {
    const account = await accountStore.getByUserId(userId);
    if (!account) {
      return { discountPercent: 0, surgeProtection: false, priorityMatching: false };
    }

    const tierConfig = TIERS[account.tier];
    return {
      discountPercent: tierConfig.benefits.rideDiscountPercent,
      surgeProtection: tierConfig.benefits.surgeProtection,
      priorityMatching: tierConfig.benefits.priorityMatching,
    };
  }

  // ===========================================
  // PRIVATE METHODS
  // ===========================================

  private async recordTransaction(
    account: LoyaltyAccount,
    params: {
      type: PointsTransactionType;
      points: number;
      description: string;
      referenceId?: string;
      referenceType?: string;
    }
  ): Promise<PointsTransaction> {
    const transaction: PointsTransaction = {
      id: uuidv4(),
      accountId: account.id,
      userId: account.userId,
      type: params.type,
      points: params.points,
      balance: account.currentPoints + params.points,
      description: params.description,
      referenceId: params.referenceId,
      referenceType: params.referenceType,
      expiresAt:
        params.points > 0
          ? addDays(new Date(), config.loyalty.pointsExpirationDays)
          : undefined,
      createdAt: new Date(),
    };

    await transactionStore.save(transaction);
    return transaction;
  }

  private async checkTierUpgrade(account: LoyaltyAccount): Promise<void> {
    const newTierConfig = getTierByPoints(account.tierPoints);

    if (newTierConfig.tier !== account.tier) {
      const oldTier = account.tier;
      await accountStore.updateTier(
        account.id,
        newTierConfig.tier,
        addDays(new Date(), config.loyalty.tierPeriodDays)
      );

      // Notify user
      await notificationClient.notifyTierChanged({
        userId: account.userId,
        oldTier,
        newTier: newTierConfig.tier,
        tierName: newTierConfig.name,
      });

      // Publish event
      await eventPublisher.publishTierChanged({
        userId: account.userId,
        accountId: account.id,
        oldTier,
        newTier: newTierConfig.tier,
        lifetimePoints: account.lifetimePoints,
      });

      logger.info(
        { userId: account.userId, oldTier, newTier: newTierConfig.tier },
        'User tier upgraded'
      );
    }
  }

  private async updateStreak(account: LoyaltyAccount): Promise<void> {
    const now = new Date();
    let newStreak = 1;

    if (account.lastRideDate) {
      const hoursSinceLastRide = differenceInHours(now, account.lastRideDate);

      if (hoursSinceLastRide <= config.loyalty.streakResetHours) {
        // Continue streak if within time window
        newStreak = account.currentStreak + 1;
      }
    }

    await accountStore.updateStreak(account.id, newStreak, now);

    // Bonus for streak milestones
    if (newStreak > 0 && newStreak % 7 === 0) {
      await this.earnPoints({
        userId: account.userId,
        userType: account.userType,
        type: PointsTransactionType.STREAK_BONUS,
        amount: 100 * (newStreak / 7),
        description: `${newStreak}-day streak bonus!`,
      });
    }
  }

  private async updateChallengeProgress(
    userId: string,
    type: PointsTransactionType,
    value: number
  ): Promise<void> {
    const userChallenges = await userChallengeStore.getByUser(userId);
    const activeChallenges = userChallenges.filter(
      (c) => c.status === ChallengeStatus.ACTIVE
    );

    for (const uc of activeChallenges) {
      const challenge = uc.challenge;
      let shouldUpdate = false;

      // Check if this activity type matches the challenge
      if (
        challenge.type === ChallengeType.RIDE_COUNT &&
        type === PointsTransactionType.RIDE_COMPLETED
      ) {
        uc.currentValue += 1;
        shouldUpdate = true;
      } else if (
        challenge.type === ChallengeType.SPENDING &&
        type === PointsTransactionType.RIDE_COMPLETED
      ) {
        uc.currentValue += value;
        shouldUpdate = true;
      }

      if (shouldUpdate) {
        await userChallengeStore.updateProgress(uc.id, uc.currentValue);

        // Check completion
        if (uc.currentValue >= challenge.targetValue) {
          uc.status = ChallengeStatus.COMPLETED;
          uc.completedAt = new Date();
          await userChallengeStore.save(uc);

          // Notify user
          await notificationClient.notifyChallengeCompleted({
            userId,
            challengeTitle: challenge.title,
            pointsEarned: challenge.reward.pointsBonus,
          });
        }
      }
    }
  }

  private calculateStreakBonus(streak: number): number {
    const bonus = streak * config.loyalty.streakBonusMultiplier;
    return Math.min(bonus, config.loyalty.maxStreakBonus);
  }

  private generateReferralCode(userId: string): string {
    const random = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `RIDE${random}`;
  }

  private generateRewardCode(): string {
    return `RW${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
  }

  private getTransactionDescription(type: PointsTransactionType, points: number): string {
    switch (type) {
      case PointsTransactionType.RIDE_COMPLETED:
        return `Earned ${points} points for ride`;
      case PointsTransactionType.REFERRAL_BONUS:
        return `Referral bonus: ${points} points`;
      case PointsTransactionType.STREAK_BONUS:
        return `Streak bonus: ${points} points`;
      case PointsTransactionType.CHALLENGE_COMPLETED:
        return `Challenge reward: ${points} points`;
      default:
        return `${points > 0 ? '+' : ''}${points} points`;
    }
  }
}

export const loyaltyService = new LoyaltyService();
