import { create } from 'zustand';
import { api } from '../services/api';

export interface LoyaltyTier {
  name: string;
  minPoints: number;
  multiplier: number;
  color: string;
  benefits: string[];
}

export interface LoyaltyAccount {
  id: string;
  userId: string;
  tier: string;
  currentPoints: number;
  tierPoints: number;
  lifetimePoints: number;
  referralCode: string;
  referralCount: number;
  referralEarnings: number;
}

export interface TierProgress {
  currentTier: string;
  nextTier: string | null;
  currentPoints: number;
  pointsToNextTier: number;
  progressPercentage: number;
}

export interface PointsTransaction {
  id: string;
  type: string;
  points: number;
  description: string;
  createdAt: string;
}

export interface Reward {
  id: string;
  name: string;
  description: string;
  pointsCost: number;
  type: string;
  value: number;
  expiresAt?: string;
  imageUrl?: string;
}

export interface Challenge {
  id: string;
  name: string;
  description: string;
  type: string;
  targetValue: number;
  currentProgress: number;
  rewardPoints: number;
  startDate: string;
  endDate: string;
  status: 'active' | 'completed' | 'expired';
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  tier: string;
  isCurrentUser?: boolean;
}

interface LoyaltyState {
  account: LoyaltyAccount | null;
  tierProgress: TierProgress | null;
  tiers: LoyaltyTier[];
  benefits: string[];
  transactions: PointsTransaction[];
  rewards: Reward[];
  challenges: Challenge[];
  leaderboard: LeaderboardEntry[];
  userRank: number | null;
  isLoading: boolean;
  error: string | null;

  // Actions
  fetchLoyaltyStatus: () => Promise<void>;
  fetchTiers: () => Promise<void>;
  fetchBenefits: () => Promise<void>;
  fetchPointsHistory: () => Promise<void>;
  fetchRewards: () => Promise<void>;
  redeemReward: (rewardId: string) => Promise<void>;
  fetchChallenges: () => Promise<void>;
  joinChallenge: (challengeId: string) => Promise<void>;
  claimChallengeReward: (userChallengeId: string) => Promise<void>;
  fetchReferralInfo: () => Promise<void>;
  applyReferralCode: (code: string) => Promise<void>;
  fetchLeaderboard: (period?: string) => Promise<void>;
  fetchUserRank: (period?: string) => Promise<void>;
  clearError: () => void;
}

export const useLoyaltyStore = create<LoyaltyState>((set, get) => ({
  account: null,
  tierProgress: null,
  tiers: [],
  benefits: [],
  transactions: [],
  rewards: [],
  challenges: [],
  leaderboard: [],
  userRank: null,
  isLoading: false,
  error: null,

  fetchLoyaltyStatus: async () => {
    try {
      set({ isLoading: true, error: null });
      const response = await api.get('/loyalty/status');
      const { data } = response.data;

      set({
        account: data.account,
        tierProgress: data.tierProgress,
        transactions: data.recentTransactions || [],
        rewards: data.availableRewards || [],
        challenges: data.activeChallenges || [],
        isLoading: false,
      });
    } catch (error: any) {
      set({
        error: error.response?.data?.error || 'Failed to fetch loyalty status',
        isLoading: false,
      });
    }
  },

  fetchTiers: async () => {
    try {
      const response = await api.get('/loyalty/tiers');
      set({ tiers: response.data.data.tiers });
    } catch (error: any) {
      set({ error: error.response?.data?.error || 'Failed to fetch tiers' });
    }
  },

  fetchBenefits: async () => {
    try {
      const response = await api.get('/loyalty/benefits');
      set({ benefits: response.data.data.benefits });
    } catch (error: any) {
      set({ error: error.response?.data?.error || 'Failed to fetch benefits' });
    }
  },

  fetchPointsHistory: async () => {
    try {
      set({ isLoading: true });
      const response = await api.get('/loyalty/points/history');
      set({
        transactions: response.data.data.transactions,
        isLoading: false,
      });
    } catch (error: any) {
      set({
        error: error.response?.data?.error || 'Failed to fetch points history',
        isLoading: false,
      });
    }
  },

  fetchRewards: async () => {
    try {
      set({ isLoading: true });
      const response = await api.get('/loyalty/rewards');
      set({
        rewards: response.data.data.userRewards,
        isLoading: false,
      });
    } catch (error: any) {
      set({
        error: error.response?.data?.error || 'Failed to fetch rewards',
        isLoading: false,
      });
    }
  },

  redeemReward: async (rewardId: string) => {
    try {
      set({ isLoading: true, error: null });
      await api.post(`/loyalty/rewards/${rewardId}/redeem`);
      // Refresh status after redemption
      await get().fetchLoyaltyStatus();
    } catch (error: any) {
      set({
        error: error.response?.data?.error || 'Failed to redeem reward',
        isLoading: false,
      });
      throw error;
    }
  },

  fetchChallenges: async () => {
    try {
      set({ isLoading: true });
      const response = await api.get('/loyalty/challenges');
      set({
        challenges: response.data.data.activeChallenges,
        isLoading: false,
      });
    } catch (error: any) {
      set({
        error: error.response?.data?.error || 'Failed to fetch challenges',
        isLoading: false,
      });
    }
  },

  joinChallenge: async (challengeId: string) => {
    try {
      set({ isLoading: true, error: null });
      await api.post(`/loyalty/challenges/${challengeId}/join`);
      await get().fetchChallenges();
    } catch (error: any) {
      set({
        error: error.response?.data?.error || 'Failed to join challenge',
        isLoading: false,
      });
      throw error;
    }
  },

  claimChallengeReward: async (userChallengeId: string) => {
    try {
      set({ isLoading: true, error: null });
      await api.post(`/loyalty/challenges/${userChallengeId}/claim`);
      await get().fetchLoyaltyStatus();
    } catch (error: any) {
      set({
        error: error.response?.data?.error || 'Failed to claim reward',
        isLoading: false,
      });
      throw error;
    }
  },

  fetchReferralInfo: async () => {
    try {
      const response = await api.get('/loyalty/referral');
      const { referralCode, referralCount, referralEarnings } = response.data.data;

      set((state) => ({
        account: state.account ? {
          ...state.account,
          referralCode,
          referralCount,
          referralEarnings,
        } : null,
      }));
    } catch (error: any) {
      set({ error: error.response?.data?.error || 'Failed to fetch referral info' });
    }
  },

  applyReferralCode: async (code: string) => {
    try {
      set({ isLoading: true, error: null });
      await api.post('/loyalty/referral/apply', { referralCode: code });
      await get().fetchLoyaltyStatus();
    } catch (error: any) {
      set({
        error: error.response?.data?.error || 'Invalid referral code',
        isLoading: false,
      });
      throw error;
    }
  },

  fetchLeaderboard: async (period?: string) => {
    try {
      set({ isLoading: true });
      const response = await api.get('/loyalty/leaderboard', {
        params: { period, limit: 20 },
      });
      set({
        leaderboard: response.data.data.leaderboard,
        isLoading: false,
      });
    } catch (error: any) {
      set({
        error: error.response?.data?.error || 'Failed to fetch leaderboard',
        isLoading: false,
      });
    }
  },

  fetchUserRank: async (period?: string) => {
    try {
      const response = await api.get('/loyalty/leaderboard/me', {
        params: { period },
      });
      set({ userRank: response.data.data.rank });
    } catch (error: any) {
      set({ error: error.response?.data?.error || 'Failed to fetch rank' });
    }
  },

  clearError: () => set({ error: null }),
}));
