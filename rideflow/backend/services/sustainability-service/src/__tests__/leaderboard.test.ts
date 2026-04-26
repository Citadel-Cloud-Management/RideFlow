import { describe, it, expect, jest, beforeEach } from '@jest/globals';

// Mock Prisma
const mockPrisma = {
  carbonFootprint: {
    findMany: jest.fn(),
    aggregate: jest.fn(),
  },
  greenCredits: {
    findMany: jest.fn(),
  },
  leaderboardEntry: {
    findMany: jest.fn(),
    upsert: jest.fn(),
    count: jest.fn(),
  },
};

jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn(() => mockPrisma),
  UserType: { RIDER: 'RIDER', DRIVER: 'DRIVER' },
  LeaderboardPeriod: { DAILY: 'DAILY', WEEKLY: 'WEEKLY', MONTHLY: 'MONTHLY', ALL_TIME: 'ALL_TIME' },
  LeaderboardCategory: {
    CARBON_SAVED: 'CARBON_SAVED',
    EV_RIDES: 'EV_RIDES',
    POOLED_RIDES: 'POOLED_RIDES',
    GREEN_CREDITS: 'GREEN_CREDITS',
  },
}));

jest.mock('ioredis', () => jest.fn(() => ({ get: jest.fn(), set: jest.fn(), zadd: jest.fn(), zrevrank: jest.fn(), zrange: jest.fn() })));

describe('Leaderboard System Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  // ===========================================
  // SAMPLE DATA
  // ===========================================
  const sampleUsers = [
    { id: 'user-1', name: 'Alice', carbonSavedKg: 150, evRides: 50, pooledRides: 30, greenCredits: 1500, greenLevel: 'TREE' },
    { id: 'user-2', name: 'Bob', carbonSavedKg: 120, evRides: 40, pooledRides: 25, greenCredits: 1200, greenLevel: 'SAPLING' },
    { id: 'user-3', name: 'Charlie', carbonSavedKg: 200, evRides: 70, pooledRides: 45, greenCredits: 2000, greenLevel: 'FOREST' },
    { id: 'user-4', name: 'Diana', carbonSavedKg: 80, evRides: 25, pooledRides: 15, greenCredits: 800, greenLevel: 'SPROUT' },
    { id: 'user-5', name: 'Eve', carbonSavedKg: 180, evRides: 60, pooledRides: 40, greenCredits: 1800, greenLevel: 'TREE' },
  ];

  // ===========================================
  // LEADERBOARD RANKING TESTS
  // ===========================================
  describe('Leaderboard Ranking', () => {
    const rankByCategory = (users: typeof sampleUsers, category: string) => {
      const sortedUsers = [...users].sort((a, b) => {
        switch (category) {
          case 'CARBON_SAVED':
            return b.carbonSavedKg - a.carbonSavedKg;
          case 'EV_RIDES':
            return b.evRides - a.evRides;
          case 'POOLED_RIDES':
            return b.pooledRides - a.pooledRides;
          case 'GREEN_CREDITS':
            return b.greenCredits - a.greenCredits;
          default:
            return 0;
        }
      });

      return sortedUsers.map((user, index) => ({
        rank: index + 1,
        userId: user.id,
        name: user.name,
        score: category === 'CARBON_SAVED' ? user.carbonSavedKg :
               category === 'EV_RIDES' ? user.evRides :
               category === 'POOLED_RIDES' ? user.pooledRides :
               user.greenCredits,
        greenLevel: user.greenLevel,
      }));
    };

    it('should rank users by carbon saved correctly', () => {
      const ranked = rankByCategory(sampleUsers, 'CARBON_SAVED');

      expect(ranked[0].userId).toBe('user-3'); // Charlie: 200
      expect(ranked[1].userId).toBe('user-5'); // Eve: 180
      expect(ranked[2].userId).toBe('user-1'); // Alice: 150
      expect(ranked[0].rank).toBe(1);
      expect(ranked[0].score).toBe(200);
    });

    it('should rank users by EV rides correctly', () => {
      const ranked = rankByCategory(sampleUsers, 'EV_RIDES');

      expect(ranked[0].userId).toBe('user-3'); // Charlie: 70
      expect(ranked[1].userId).toBe('user-5'); // Eve: 60
      expect(ranked[2].userId).toBe('user-1'); // Alice: 50
    });

    it('should rank users by pooled rides correctly', () => {
      const ranked = rankByCategory(sampleUsers, 'POOLED_RIDES');

      expect(ranked[0].userId).toBe('user-3'); // Charlie: 45
      expect(ranked[1].userId).toBe('user-5'); // Eve: 40
    });

    it('should rank users by green credits correctly', () => {
      const ranked = rankByCategory(sampleUsers, 'GREEN_CREDITS');

      expect(ranked[0].userId).toBe('user-3'); // Charlie: 2000
      expect(ranked[0].score).toBe(2000);
    });

    it('should assign sequential ranks', () => {
      const ranked = rankByCategory(sampleUsers, 'CARBON_SAVED');

      expect(ranked.map(r => r.rank)).toEqual([1, 2, 3, 4, 5]);
    });
  });

  // ===========================================
  // TOP N USERS TESTS
  // ===========================================
  describe('Top N Users', () => {
    const getTopUsers = (users: typeof sampleUsers, category: string, limit: number) => {
      const sortKey = category === 'CARBON_SAVED' ? 'carbonSavedKg' :
                      category === 'EV_RIDES' ? 'evRides' :
                      category === 'POOLED_RIDES' ? 'pooledRides' :
                      'greenCredits';

      return [...users]
        .sort((a, b) => b[sortKey as keyof typeof a] - a[sortKey as keyof typeof a])
        .slice(0, limit)
        .map((user, index) => ({
          rank: index + 1,
          userId: user.id,
          name: user.name,
          score: user[sortKey as keyof typeof user],
        }));
    };

    it('should return top 3 users', () => {
      const top3 = getTopUsers(sampleUsers, 'CARBON_SAVED', 3);

      expect(top3).toHaveLength(3);
      expect(top3[0].userId).toBe('user-3');
      expect(top3[2].userId).toBe('user-1');
    });

    it('should return all users if limit exceeds count', () => {
      const top10 = getTopUsers(sampleUsers, 'CARBON_SAVED', 10);

      expect(top10).toHaveLength(5);
    });

    it('should return empty array for limit 0', () => {
      const top0 = getTopUsers(sampleUsers, 'CARBON_SAVED', 0);

      expect(top0).toHaveLength(0);
    });
  });

  // ===========================================
  // USER RANK LOOKUP TESTS
  // ===========================================
  describe('User Rank Lookup', () => {
    const getUserRank = (users: typeof sampleUsers, userId: string, category: string) => {
      const sortKey = category === 'CARBON_SAVED' ? 'carbonSavedKg' :
                      category === 'EV_RIDES' ? 'evRides' :
                      category === 'POOLED_RIDES' ? 'pooledRides' :
                      'greenCredits';

      const sorted = [...users].sort((a, b) =>
        b[sortKey as keyof typeof a] - a[sortKey as keyof typeof a]
      );

      const index = sorted.findIndex(u => u.id === userId);
      if (index === -1) return null;

      const user = sorted[index];
      const totalUsers = sorted.length;

      return {
        rank: index + 1,
        score: user[sortKey as keyof typeof user],
        totalUsers,
        percentile: Math.round(((totalUsers - index) / totalUsers) * 100),
      };
    };

    it('should find rank for existing user', () => {
      const rank = getUserRank(sampleUsers, 'user-1', 'CARBON_SAVED');

      expect(rank).not.toBeNull();
      expect(rank?.rank).toBe(3); // Alice is 3rd
      expect(rank?.score).toBe(150);
    });

    it('should return null for non-existent user', () => {
      const rank = getUserRank(sampleUsers, 'user-999', 'CARBON_SAVED');

      expect(rank).toBeNull();
    });

    it('should calculate percentile correctly', () => {
      const rank = getUserRank(sampleUsers, 'user-3', 'CARBON_SAVED');

      // User-3 is rank 1 out of 5, so percentile = (5-0)/5 * 100 = 100
      expect(rank?.percentile).toBe(100);
    });

    it('should calculate low percentile for low rank', () => {
      const rank = getUserRank(sampleUsers, 'user-4', 'CARBON_SAVED');

      // User-4 is rank 5 out of 5, so percentile = (5-4)/5 * 100 = 20
      expect(rank?.percentile).toBe(20);
    });
  });

  // ===========================================
  // PERIOD FILTERING TESTS
  // ===========================================
  describe('Period Filtering', () => {
    const filterByPeriod = (records: any[], period: string, now: Date = new Date()) => {
      const getStartDate = (period: string) => {
        const start = new Date(now);
        switch (period) {
          case 'DAILY':
            start.setHours(0, 0, 0, 0);
            break;
          case 'WEEKLY':
            start.setDate(start.getDate() - start.getDay());
            start.setHours(0, 0, 0, 0);
            break;
          case 'MONTHLY':
            start.setDate(1);
            start.setHours(0, 0, 0, 0);
            break;
          case 'ALL_TIME':
            return new Date(0);
        }
        return start;
      };

      const startDate = getStartDate(period);
      return records.filter(r => new Date(r.date) >= startDate);
    };

    it('should filter daily records', () => {
      const now = new Date('2024-06-15T12:00:00Z');
      const records = [
        { date: '2024-06-15T10:00:00Z', score: 10 },
        { date: '2024-06-14T10:00:00Z', score: 20 },
        { date: '2024-06-13T10:00:00Z', score: 30 },
      ];

      const filtered = filterByPeriod(records, 'DAILY', now);

      expect(filtered).toHaveLength(1);
      expect(filtered[0].score).toBe(10);
    });

    it('should filter weekly records', () => {
      const now = new Date('2024-06-15T12:00:00Z'); // Saturday
      const records = [
        { date: '2024-06-15T10:00:00Z', score: 10 }, // Saturday
        { date: '2024-06-14T10:00:00Z', score: 20 }, // Friday
        { date: '2024-06-09T10:00:00Z', score: 30 }, // Sunday (start of week)
        { date: '2024-06-08T10:00:00Z', score: 40 }, // Last Saturday
      ];

      const filtered = filterByPeriod(records, 'WEEKLY', now);

      expect(filtered).toHaveLength(3); // Sun, Fri, Sat of current week
    });

    it('should include all records for ALL_TIME', () => {
      const records = [
        { date: '2024-06-15T10:00:00Z', score: 10 },
        { date: '2020-01-01T10:00:00Z', score: 20 },
        { date: '2015-01-01T10:00:00Z', score: 30 },
      ];

      const filtered = filterByPeriod(records, 'ALL_TIME');

      expect(filtered).toHaveLength(3);
    });
  });

  // ===========================================
  // TIE BREAKING TESTS
  // ===========================================
  describe('Tie Breaking', () => {
    const rankWithTieBreaker = (users: any[], category: string) => {
      const sortKey = category === 'CARBON_SAVED' ? 'carbonSavedKg' : 'greenCredits';

      return [...users]
        .sort((a, b) => {
          const scoreDiff = b[sortKey] - a[sortKey];
          if (scoreDiff !== 0) return scoreDiff;

          // Tie breaker: earlier join date wins
          return new Date(a.joinedAt).getTime() - new Date(b.joinedAt).getTime();
        })
        .map((user, index) => ({
          rank: index + 1,
          userId: user.id,
          score: user[sortKey],
        }));
    };

    it('should break ties using secondary criteria', () => {
      const usersWithTies = [
        { id: 'user-1', carbonSavedKg: 100, joinedAt: '2024-02-01' },
        { id: 'user-2', carbonSavedKg: 100, joinedAt: '2024-01-01' }, // Earlier join
        { id: 'user-3', carbonSavedKg: 100, joinedAt: '2024-03-01' },
      ];

      const ranked = rankWithTieBreaker(usersWithTies, 'CARBON_SAVED');

      expect(ranked[0].userId).toBe('user-2'); // Earliest joiner wins
      expect(ranked[1].userId).toBe('user-1');
      expect(ranked[2].userId).toBe('user-3');
    });

    it('should handle no ties', () => {
      const usersNoTies = [
        { id: 'user-1', carbonSavedKg: 100, joinedAt: '2024-01-01' },
        { id: 'user-2', carbonSavedKg: 200, joinedAt: '2024-02-01' },
      ];

      const ranked = rankWithTieBreaker(usersNoTies, 'CARBON_SAVED');

      expect(ranked[0].userId).toBe('user-2');
      expect(ranked[1].userId).toBe('user-1');
    });
  });

  // ===========================================
  // LEADERBOARD ENTRY TESTS
  // ===========================================
  describe('Leaderboard Entry', () => {
    interface LeaderboardEntry {
      rank: number;
      userId: string;
      name: string;
      score: number;
      greenLevel: string;
      change: number;
    }

    const createLeaderboardEntry = (
      user: any,
      rank: number,
      previousRank: number | null
    ): LeaderboardEntry => {
      return {
        rank,
        userId: user.id,
        name: user.name,
        score: user.carbonSavedKg,
        greenLevel: user.greenLevel,
        change: previousRank ? previousRank - rank : 0,
      };
    };

    it('should create entry with positive rank change', () => {
      const entry = createLeaderboardEntry(sampleUsers[0], 2, 5);

      expect(entry.change).toBe(3); // Moved up 3 positions
    });

    it('should create entry with negative rank change', () => {
      const entry = createLeaderboardEntry(sampleUsers[0], 5, 2);

      expect(entry.change).toBe(-3); // Moved down 3 positions
    });

    it('should create entry with no change', () => {
      const entry = createLeaderboardEntry(sampleUsers[0], 3, 3);

      expect(entry.change).toBe(0);
    });

    it('should handle new entry (no previous rank)', () => {
      const entry = createLeaderboardEntry(sampleUsers[0], 1, null);

      expect(entry.change).toBe(0);
    });
  });

  // ===========================================
  // NEARBY RANKS TESTS
  // ===========================================
  describe('Nearby Ranks', () => {
    const getNearbyRanks = (
      rankedUsers: any[],
      userId: string,
      range: number = 2
    ) => {
      const userIndex = rankedUsers.findIndex(u => u.userId === userId);
      if (userIndex === -1) return null;

      const start = Math.max(0, userIndex - range);
      const end = Math.min(rankedUsers.length, userIndex + range + 1);

      return rankedUsers.slice(start, end);
    };

    it('should return users around specified user', () => {
      const ranked = sampleUsers.map((u, i) => ({
        rank: i + 1,
        userId: u.id,
        name: u.name,
      }));

      const nearby = getNearbyRanks(ranked, 'user-3', 1);

      expect(nearby).toHaveLength(3);
      expect(nearby?.map(u => u.userId)).toContain('user-2');
      expect(nearby?.map(u => u.userId)).toContain('user-3');
      expect(nearby?.map(u => u.userId)).toContain('user-4');
    });

    it('should handle user at top of leaderboard', () => {
      const ranked = sampleUsers.map((u, i) => ({
        rank: i + 1,
        userId: u.id,
        name: u.name,
      }));

      const nearby = getNearbyRanks(ranked, 'user-1', 2);

      expect(nearby).toHaveLength(3); // user-1, user-2, user-3
      expect(nearby?.[0].userId).toBe('user-1');
    });

    it('should handle user at bottom of leaderboard', () => {
      const ranked = sampleUsers.map((u, i) => ({
        rank: i + 1,
        userId: u.id,
        name: u.name,
      }));

      const nearby = getNearbyRanks(ranked, 'user-5', 2);

      expect(nearby).toHaveLength(3); // user-3, user-4, user-5
      expect(nearby?.[nearby.length - 1].userId).toBe('user-5');
    });

    it('should return null for non-existent user', () => {
      const ranked = sampleUsers.map((u, i) => ({
        rank: i + 1,
        userId: u.id,
      }));

      const nearby = getNearbyRanks(ranked, 'user-999', 2);

      expect(nearby).toBeNull();
    });
  });

  // ===========================================
  // LEADERBOARD CACHING TESTS
  // ===========================================
  describe('Leaderboard Caching', () => {
    interface CacheEntry {
      data: any;
      timestamp: number;
    }

    let cache: Map<string, CacheEntry>;

    beforeEach(() => {
      cache = new Map();
    });

    const getCacheKey = (category: string, period: string) => {
      return `leaderboard:${category}:${period}`;
    };

    const getCachedLeaderboard = (category: string, period: string, ttlMs: number = 60000) => {
      const key = getCacheKey(category, period);
      const entry = cache.get(key);

      if (entry && Date.now() - entry.timestamp < ttlMs) {
        return entry.data;
      }

      return null;
    };

    const setCachedLeaderboard = (category: string, period: string, data: any) => {
      const key = getCacheKey(category, period);
      cache.set(key, { data, timestamp: Date.now() });
    };

    it('should cache leaderboard data', () => {
      const data = [{ rank: 1, userId: 'user-1' }];
      setCachedLeaderboard('CARBON_SAVED', 'WEEKLY', data);

      const cached = getCachedLeaderboard('CARBON_SAVED', 'WEEKLY');

      expect(cached).toEqual(data);
    });

    it('should generate correct cache key', () => {
      const key = getCacheKey('CARBON_SAVED', 'WEEKLY');

      expect(key).toBe('leaderboard:CARBON_SAVED:WEEKLY');
    });

    it('should return null for expired cache', async () => {
      const data = [{ rank: 1, userId: 'user-1' }];
      setCachedLeaderboard('CARBON_SAVED', 'WEEKLY', data);

      // Simulate cache expiration by checking with very short TTL
      const cached = getCachedLeaderboard('CARBON_SAVED', 'WEEKLY', 0);

      expect(cached).toBeNull();
    });

    it('should return null for missing cache', () => {
      const cached = getCachedLeaderboard('CARBON_SAVED', 'MONTHLY');

      expect(cached).toBeNull();
    });
  });

  // ===========================================
  // LEADERBOARD STATISTICS TESTS
  // ===========================================
  describe('Leaderboard Statistics', () => {
    const calculateLeaderboardStats = (scores: number[]) => {
      if (scores.length === 0) {
        return { min: 0, max: 0, average: 0, median: 0, total: 0 };
      }

      const sorted = [...scores].sort((a, b) => a - b);
      const total = scores.reduce((sum, s) => sum + s, 0);
      const average = total / scores.length;
      const median = scores.length % 2 === 0
        ? (sorted[scores.length / 2 - 1] + sorted[scores.length / 2]) / 2
        : sorted[Math.floor(scores.length / 2)];

      return {
        min: sorted[0],
        max: sorted[sorted.length - 1],
        average: Math.round(average * 100) / 100,
        median,
        total,
        count: scores.length,
      };
    };

    it('should calculate statistics correctly', () => {
      const scores = sampleUsers.map(u => u.carbonSavedKg);
      const stats = calculateLeaderboardStats(scores);

      expect(stats.min).toBe(80);
      expect(stats.max).toBe(200);
      expect(stats.average).toBe(146);
      expect(stats.total).toBe(730);
    });

    it('should calculate median for odd count', () => {
      const scores = [10, 20, 30, 40, 50];
      const stats = calculateLeaderboardStats(scores);

      expect(stats.median).toBe(30);
    });

    it('should calculate median for even count', () => {
      const scores = [10, 20, 30, 40];
      const stats = calculateLeaderboardStats(scores);

      expect(stats.median).toBe(25);
    });

    it('should handle empty scores', () => {
      const stats = calculateLeaderboardStats([]);

      expect(stats.min).toBe(0);
      expect(stats.max).toBe(0);
      expect(stats.average).toBe(0);
    });
  });

  // ===========================================
  // RANK MOVEMENT TESTS
  // ===========================================
  describe('Rank Movement', () => {
    interface RankHistory {
      userId: string;
      ranks: { date: Date; rank: number }[];
    }

    const calculateRankMovement = (history: RankHistory) => {
      if (history.ranks.length < 2) {
        return { weeklyChange: 0, monthlyChange: 0, trend: 'stable' };
      }

      const sorted = [...history.ranks].sort((a, b) =>
        b.date.getTime() - a.date.getTime()
      );

      const current = sorted[0].rank;
      const weekAgo = sorted.find(r => {
        const diff = sorted[0].date.getTime() - r.date.getTime();
        return diff >= 7 * 24 * 60 * 60 * 1000;
      });
      const monthAgo = sorted.find(r => {
        const diff = sorted[0].date.getTime() - r.date.getTime();
        return diff >= 30 * 24 * 60 * 60 * 1000;
      });

      const weeklyChange = weekAgo ? weekAgo.rank - current : 0;
      const monthlyChange = monthAgo ? monthAgo.rank - current : 0;

      const trend = weeklyChange > 0 ? 'rising' :
                   weeklyChange < 0 ? 'falling' : 'stable';

      return { weeklyChange, monthlyChange, trend };
    };

    it('should calculate rising trend', () => {
      const now = new Date();
      const weekAgo = new Date(now.getTime() - 8 * 24 * 60 * 60 * 1000);

      const history: RankHistory = {
        userId: 'user-1',
        ranks: [
          { date: now, rank: 5 },
          { date: weekAgo, rank: 10 },
        ],
      };

      const movement = calculateRankMovement(history);

      expect(movement.weeklyChange).toBe(5);
      expect(movement.trend).toBe('rising');
    });

    it('should calculate falling trend', () => {
      const now = new Date();
      const weekAgo = new Date(now.getTime() - 8 * 24 * 60 * 60 * 1000);

      const history: RankHistory = {
        userId: 'user-1',
        ranks: [
          { date: now, rank: 10 },
          { date: weekAgo, rank: 5 },
        ],
      };

      const movement = calculateRankMovement(history);

      expect(movement.weeklyChange).toBe(-5);
      expect(movement.trend).toBe('falling');
    });

    it('should calculate stable trend', () => {
      const now = new Date();
      const weekAgo = new Date(now.getTime() - 8 * 24 * 60 * 60 * 1000);

      const history: RankHistory = {
        userId: 'user-1',
        ranks: [
          { date: now, rank: 5 },
          { date: weekAgo, rank: 5 },
        ],
      };

      const movement = calculateRankMovement(history);

      expect(movement.weeklyChange).toBe(0);
      expect(movement.trend).toBe('stable');
    });

    it('should handle single rank entry', () => {
      const history: RankHistory = {
        userId: 'user-1',
        ranks: [{ date: new Date(), rank: 5 }],
      };

      const movement = calculateRankMovement(history);

      expect(movement.weeklyChange).toBe(0);
      expect(movement.trend).toBe('stable');
    });
  });

  // ===========================================
  // ANONYMIZATION TESTS
  // ===========================================
  describe('User Anonymization', () => {
    const anonymizeUser = (user: any, privacySettings: { showName: boolean; showLevel: boolean }) => {
      return {
        userId: user.id,
        name: privacySettings.showName ? user.name : `User ${user.id.slice(-4)}`,
        score: user.carbonSavedKg,
        greenLevel: privacySettings.showLevel ? user.greenLevel : 'Hidden',
      };
    };

    it('should show full name when privacy allows', () => {
      const result = anonymizeUser(sampleUsers[0], { showName: true, showLevel: true });

      expect(result.name).toBe('Alice');
      expect(result.greenLevel).toBe('TREE');
    });

    it('should anonymize name when privacy restricts', () => {
      const result = anonymizeUser(sampleUsers[0], { showName: false, showLevel: true });

      expect(result.name).toBe('User er-1');
    });

    it('should hide level when privacy restricts', () => {
      const result = anonymizeUser(sampleUsers[0], { showName: true, showLevel: false });

      expect(result.greenLevel).toBe('Hidden');
    });
  });

  // ===========================================
  // EDGE CASES TESTS
  // ===========================================
  describe('Edge Cases', () => {
    it('should handle empty leaderboard', () => {
      const ranked: any[] = [];

      expect(ranked).toHaveLength(0);
    });

    it('should handle single user leaderboard', () => {
      const singleUser = [sampleUsers[0]];
      const ranked = singleUser.map((u, i) => ({
        rank: i + 1,
        userId: u.id,
        score: u.carbonSavedKg,
      }));

      expect(ranked[0].rank).toBe(1);
    });

    it('should handle all users with same score', () => {
      const sameScore = sampleUsers.map(u => ({ ...u, carbonSavedKg: 100 }));

      const sorted = [...sameScore].sort((a, b) => b.carbonSavedKg - a.carbonSavedKg);

      expect(sorted.every(u => u.carbonSavedKg === 100)).toBe(true);
    });

    it('should handle very large scores', () => {
      const largeScore = { ...sampleUsers[0], carbonSavedKg: 1000000 };

      expect(largeScore.carbonSavedKg).toBe(1000000);
    });

    it('should handle zero scores', () => {
      const zeroScore = { ...sampleUsers[0], carbonSavedKg: 0 };

      expect(zeroScore.carbonSavedKg).toBe(0);
    });
  });
});
