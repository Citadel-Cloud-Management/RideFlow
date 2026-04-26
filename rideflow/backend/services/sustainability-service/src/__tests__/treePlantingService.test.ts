/**
 * Tree Planting Service Tests
 * Tests for tree planting, certificates, and leaderboard functionality
 */

import { jest } from '@jest/globals';

// Mock Prisma
const mockPrismaClient = {
  greenCredits: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
  greenTransaction: {
    create: jest.fn(),
  },
  treePlanting: {
    create: jest.fn(),
    findUnique: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
    groupBy: jest.fn(),
  },
  $connect: jest.fn(),
  $disconnect: jest.fn(),
};

jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn(() => mockPrismaClient),
  UserType: {
    RIDER: 'RIDER',
    DRIVER: 'DRIVER',
  },
}));

// Mock uuid
jest.mock('uuid', () => ({
  v4: jest.fn(() => 'mock-uuid-1234'),
}));

// Mock axios
jest.mock('axios');

import { TreePlantingService, treePlantingService } from '../services/treePlantingService';

describe('TreePlantingService', () => {
  let service: TreePlantingService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new TreePlantingService();
  });

  describe('plantTree', () => {
    const mockUserCredits = {
      id: 'credits-1',
      userId: 'user-1',
      currentBalance: 500,
      totalRedeemed: 100,
    };

    const mockPlanting = {
      id: 'mock-uuid-1234',
      userId: 'user-1',
      treesPlanted: 2,
      creditsUsed: 200,
      location: 'Amazon Basin, Brazil',
      projectName: 'Amazon Rainforest Restoration',
      projectId: 'proj-amazon-001',
      estimatedPlantingDate: expect.any(Date),
      co2OffsetKgPerYear: 44,
      status: 'pending',
      partnerReference: expect.any(String),
    };

    beforeEach(() => {
      mockPrismaClient.greenCredits.findUnique.mockResolvedValue(mockUserCredits);
      mockPrismaClient.greenCredits.update.mockResolvedValue({
        ...mockUserCredits,
        currentBalance: 300,
        totalRedeemed: 300,
      });
      mockPrismaClient.treePlanting.create.mockResolvedValue(mockPlanting);
      mockPrismaClient.greenTransaction.create.mockResolvedValue({ id: 'transaction-1' });
    });

    it('should plant trees when user has sufficient credits', async () => {
      const result = await service.plantTree('user-1', 200);

      expect(result).toBeDefined();
      expect(result.treesPlanted).toBe(2);
      expect(result.creditsUsed).toBe(200);
      expect(result.status).toBe('pending');
    });

    it('should throw error for insufficient credits', async () => {
      const lowCreditsUser = { ...mockUserCredits, currentBalance: 50 };
      mockPrismaClient.greenCredits.findUnique.mockResolvedValue(lowCreditsUser);

      await expect(service.plantTree('user-1', 100)).rejects.toThrow(
        'Insufficient green credits'
      );
    });

    it('should throw error when credits below minimum', async () => {
      await expect(service.plantTree('user-1', 50)).rejects.toThrow(
        'Minimum 100 credits required to plant one tree'
      );
    });

    it('should throw error when user has no credits record', async () => {
      mockPrismaClient.greenCredits.findUnique.mockResolvedValue(null);

      await expect(service.plantTree('user-1', 100)).rejects.toThrow(
        'Insufficient green credits'
      );
    });

    it('should calculate correct number of trees', async () => {
      const result = await service.plantTree('user-1', 350);

      // 350 credits / 100 per tree = 3 trees
      expect(result.treesPlanted).toBe(3);
      expect(result.creditsUsed).toBe(300);
    });

    it('should calculate CO2 offset correctly', async () => {
      const result = await service.plantTree('user-1', 200);

      // 2 trees * 22 kg CO2/year = 44 kg
      expect(result.co2OffsetKgPerYear).toBe(44);
    });

    it('should use specific project when projectId provided', async () => {
      const result = await service.plantTree('user-1', 100, 'proj-kenya-002');

      expect(mockPrismaClient.treePlanting.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            projectId: 'proj-kenya-002',
          }),
        })
      );
    });

    it('should deduct credits from user balance', async () => {
      await service.plantTree('user-1', 200);

      expect(mockPrismaClient.greenCredits.update).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        data: {
          currentBalance: { decrement: 200 },
          totalRedeemed: { increment: 200 },
        },
      });
    });

    it('should create transaction record', async () => {
      await service.plantTree('user-1', 200);

      expect(mockPrismaClient.greenTransaction.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            type: 'REDEEMED',
            amount: -200,
            referenceType: 'tree_planting',
          }),
        })
      );
    });

    it('should return certificate URL', async () => {
      const result = await service.plantTree('user-1', 100);

      expect(result.certificateUrl).toBeDefined();
      expect(result.certificateUrl).toContain('mock-uuid-1234');
    });
  });

  describe('getPlantingCertificate', () => {
    const mockPlanting = {
      id: 'planting-1',
      userId: 'user-1',
      treesPlanted: 5,
      creditsUsed: 500,
      location: 'Amazon Basin, Brazil',
      projectName: 'Amazon Rainforest Restoration',
      estimatedPlantingDate: new Date('2024-02-01'),
      plantedAt: null,
    };

    beforeEach(() => {
      mockPrismaClient.treePlanting.findUnique.mockResolvedValue(mockPlanting);
      mockPrismaClient.greenCredits.findUnique.mockResolvedValue({ userId: 'user-1' });
    });

    it('should return certificate details', async () => {
      const result = await service.getPlantingCertificate('planting-1');

      expect(result).toBeDefined();
      expect(result.plantingId).toBe('planting-1');
      expect(result.treesPlanted).toBe(5);
      expect(result.location).toBe('Amazon Basin, Brazil');
    });

    it('should throw error for non-existent planting', async () => {
      mockPrismaClient.treePlanting.findUnique.mockResolvedValue(null);

      await expect(service.getPlantingCertificate('non-existent')).rejects.toThrow(
        'Planting record not found'
      );
    });

    it('should include QR code URL', async () => {
      const result = await service.getPlantingCertificate('planting-1');

      expect(result.qrCodeUrl).toBeDefined();
      expect(result.qrCodeUrl).toContain('planting-1');
    });

    it('should include shareable link', async () => {
      const result = await service.getPlantingCertificate('planting-1');

      expect(result.shareableLink).toBeDefined();
      expect(result.shareableLink).toContain('certificate');
    });

    it('should use plantedAt date when available', async () => {
      const plantedDate = new Date('2024-01-15');
      mockPrismaClient.treePlanting.findUnique.mockResolvedValue({
        ...mockPlanting,
        plantedAt: plantedDate,
      });

      const result = await service.getPlantingCertificate('planting-1');

      expect(result.plantingDate).toEqual(plantedDate);
    });
  });

  describe('getTreesPlanted', () => {
    const mockPlantings = [
      {
        id: 'planting-1',
        userId: 'user-1',
        treesPlanted: 5,
        creditsUsed: 500,
        location: 'Brazil',
        projectName: 'Amazon',
        estimatedPlantingDate: new Date(),
        co2OffsetKgPerYear: 110,
        status: 'planted',
        createdAt: new Date(),
      },
      {
        id: 'planting-2',
        userId: 'user-1',
        treesPlanted: 3,
        creditsUsed: 300,
        location: 'Kenya',
        projectName: 'Kenya Agroforestry',
        estimatedPlantingDate: new Date(),
        co2OffsetKgPerYear: 66,
        status: 'pending',
        createdAt: new Date(),
      },
    ];

    beforeEach(() => {
      mockPrismaClient.treePlanting.findMany.mockResolvedValue(mockPlantings);
    });

    it('should return user tree statistics', async () => {
      const result = await service.getTreesPlanted('user-1');

      expect(result).toBeDefined();
      expect(result.userId).toBe('user-1');
      expect(result.totalTreesPlanted).toBe(8);
      expect(result.totalCreditsUsed).toBe(800);
    });

    it('should calculate total CO2 offset', async () => {
      const result = await service.getTreesPlanted('user-1');

      expect(result.totalCO2OffsetKgPerYear).toBe(176);
    });

    it('should return all plantings', async () => {
      const result = await service.getTreesPlanted('user-1');

      expect(result.plantings.length).toBe(2);
    });

    it('should calculate correct rank', async () => {
      const result = await service.getTreesPlanted('user-1');

      // 8 trees = "Green Hero" (1-9 trees)
      expect(result.rank).toBe('Green Hero');
    });

    it('should calculate next milestone', async () => {
      const result = await service.getTreesPlanted('user-1');

      // 8 trees, next milestone is 10
      expect(result.nextMilestone).toBe(10);
    });

    it('should return empty stats for user with no plantings', async () => {
      mockPrismaClient.treePlanting.findMany.mockResolvedValue([]);

      const result = await service.getTreesPlanted('user-1');

      expect(result.totalTreesPlanted).toBe(0);
      expect(result.rank).toBe('Eco Beginner');
    });
  });

  describe('getAvailableProjects', () => {
    it('should return list of available projects', async () => {
      const result = await service.getAvailableProjects();

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
      expect(result.length).toBeGreaterThan(0);
    });

    it('should include required project fields', async () => {
      const result = await service.getAvailableProjects();

      const project = result[0];
      expect(project.id).toBeDefined();
      expect(project.name).toBeDefined();
      expect(project.location).toBeDefined();
      expect(project.country).toBeDefined();
      expect(project.description).toBeDefined();
      expect(project.ecosystemType).toBeDefined();
      expect(project.speciesPlanted).toBeDefined();
      expect(project.creditsPerTree).toBeDefined();
      expect(project.isActive).toBeDefined();
    });

    it('should only return active projects', async () => {
      const result = await service.getAvailableProjects();

      result.forEach(project => {
        expect(project.isActive).toBe(true);
      });
    });
  });

  describe('getLeaderboard', () => {
    const mockLeaderboardData = [
      { userId: 'user-1', _sum: { treesPlanted: 100 }, _max: { createdAt: new Date() } },
      { userId: 'user-2', _sum: { treesPlanted: 75 }, _max: { createdAt: new Date() } },
      { userId: 'user-3', _sum: { treesPlanted: 50 }, _max: { createdAt: new Date() } },
    ];

    beforeEach(() => {
      mockPrismaClient.treePlanting.groupBy.mockResolvedValue(mockLeaderboardData);
    });

    it('should return top tree planters', async () => {
      const result = await service.getLeaderboard(10);

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
    });

    it('should order by total trees planted', async () => {
      const result = await service.getLeaderboard(10);

      expect(result[0].totalTreesPlanted).toBeGreaterThanOrEqual(result[1].totalTreesPlanted);
    });

    it('should include rank for each user', async () => {
      const result = await service.getLeaderboard(10);

      result.forEach(entry => {
        expect(entry.rank).toBeDefined();
        expect(typeof entry.rank).toBe('string');
      });
    });

    it('should respect limit parameter', async () => {
      await service.getLeaderboard(5);

      expect(mockPrismaClient.treePlanting.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          take: 5,
        })
      );
    });

    it('should use default limit of 10', async () => {
      await service.getLeaderboard();

      expect(mockPrismaClient.treePlanting.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          take: 10,
        })
      );
    });
  });

  describe('updatePlantingStatus', () => {
    beforeEach(() => {
      mockPrismaClient.treePlanting.update.mockResolvedValue({ id: 'planting-1' });
    });

    it('should update planting status to confirmed', async () => {
      await service.updatePlantingStatus('planting-1', 'confirmed');

      expect(mockPrismaClient.treePlanting.update).toHaveBeenCalledWith({
        where: { id: 'planting-1' },
        data: { status: 'confirmed' },
      });
    });

    it('should update planting status to planted with date', async () => {
      const plantedDate = new Date('2024-01-15');

      await service.updatePlantingStatus('planting-1', 'planted', plantedDate);

      expect(mockPrismaClient.treePlanting.update).toHaveBeenCalledWith({
        where: { id: 'planting-1' },
        data: {
          status: 'planted',
          plantedAt: plantedDate,
        },
      });
    });
  });

  describe('Rank Calculation', () => {
    it('should return Forest Guardian for 1000+ trees', async () => {
      mockPrismaClient.treePlanting.findMany.mockResolvedValue([
        { treesPlanted: 1000, creditsUsed: 100000, co2OffsetKgPerYear: 22000 },
      ]);

      const result = await service.getTreesPlanted('user-1');
      expect(result.rank).toBe('Forest Guardian');
    });

    it('should return Grove Keeper for 500-999 trees', async () => {
      mockPrismaClient.treePlanting.findMany.mockResolvedValue([
        { treesPlanted: 500, creditsUsed: 50000, co2OffsetKgPerYear: 11000 },
      ]);

      const result = await service.getTreesPlanted('user-1');
      expect(result.rank).toBe('Grove Keeper');
    });

    it('should return Tree Champion for 100-499 trees', async () => {
      mockPrismaClient.treePlanting.findMany.mockResolvedValue([
        { treesPlanted: 100, creditsUsed: 10000, co2OffsetKgPerYear: 2200 },
      ]);

      const result = await service.getTreesPlanted('user-1');
      expect(result.rank).toBe('Tree Champion');
    });

    it('should return Seedling Supporter for 50-99 trees', async () => {
      mockPrismaClient.treePlanting.findMany.mockResolvedValue([
        { treesPlanted: 50, creditsUsed: 5000, co2OffsetKgPerYear: 1100 },
      ]);

      const result = await service.getTreesPlanted('user-1');
      expect(result.rank).toBe('Seedling Supporter');
    });

    it('should return Green Hero for 10-49 trees', async () => {
      mockPrismaClient.treePlanting.findMany.mockResolvedValue([
        { treesPlanted: 10, creditsUsed: 1000, co2OffsetKgPerYear: 220 },
      ]);

      const result = await service.getTreesPlanted('user-1');
      expect(result.rank).toBe('Green Hero');
    });

    it('should return Tree Planter for 1-9 trees', async () => {
      mockPrismaClient.treePlanting.findMany.mockResolvedValue([
        { treesPlanted: 1, creditsUsed: 100, co2OffsetKgPerYear: 22 },
      ]);

      const result = await service.getTreesPlanted('user-1');
      expect(result.rank).toBe('Tree Planter');
    });
  });

  describe('Milestone Calculation', () => {
    it('should return 1 as next milestone for 0 trees', async () => {
      mockPrismaClient.treePlanting.findMany.mockResolvedValue([]);

      const result = await service.getTreesPlanted('user-1');
      expect(result.nextMilestone).toBe(1);
    });

    it('should return 10 as next milestone for 5 trees', async () => {
      mockPrismaClient.treePlanting.findMany.mockResolvedValue([
        { treesPlanted: 5, creditsUsed: 500, co2OffsetKgPerYear: 110 },
      ]);

      const result = await service.getTreesPlanted('user-1');
      expect(result.nextMilestone).toBe(10);
    });

    it('should return 100 as next milestone for 75 trees', async () => {
      mockPrismaClient.treePlanting.findMany.mockResolvedValue([
        { treesPlanted: 75, creditsUsed: 7500, co2OffsetKgPerYear: 1650 },
      ]);

      const result = await service.getTreesPlanted('user-1');
      expect(result.nextMilestone).toBe(100);
    });

    it('should return 1000 as max milestone', async () => {
      mockPrismaClient.treePlanting.findMany.mockResolvedValue([
        { treesPlanted: 1500, creditsUsed: 150000, co2OffsetKgPerYear: 33000 },
      ]);

      const result = await service.getTreesPlanted('user-1');
      expect(result.nextMilestone).toBe(1000);
    });
  });
});

describe('treePlantingService instance', () => {
  it('should be a singleton instance', () => {
    expect(treePlantingService).toBeDefined();
    expect(treePlantingService).toBeInstanceOf(TreePlantingService);
  });
});
