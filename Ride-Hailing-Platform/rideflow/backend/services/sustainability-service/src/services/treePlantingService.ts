import { PrismaClient, UserType } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import axios from 'axios';
import { logger } from '../config/logger';

const prisma = new PrismaClient();

/**
 * Tree planting credits required per tree
 */
const CREDITS_PER_TREE = 100;

/**
 * Mock API configuration for tree planting partner
 * In production, this would connect to real APIs like:
 * - One Tree Planted API
 * - Trees for the Future
 * - Eden Reforestation Projects
 */
const TREE_PLANTING_CONFIG = {
  apiBaseUrl: process.env.TREE_PLANTING_API_URL || 'https://api.onetreeplanted.org/v1',
  apiKey: process.env.TREE_PLANTING_API_KEY || 'mock-api-key',
  partnerId: process.env.TREE_PLANTING_PARTNER_ID || 'rideflow-partner-001',
  certificateBaseUrl: 'https://certificates.onetreeplanted.org',
};

export interface TreePlantingResult {
  plantingId: string;
  userId: string;
  treesPlanted: number;
  creditsUsed: number;
  location: string;
  projectName: string;
  certificateUrl: string;
  estimatedPlantingDate: Date;
  co2OffsetKgPerYear: number;
  status: 'pending' | 'confirmed' | 'planted';
  partnerReference?: string;
}

export interface PlantingCertificate {
  certificateId: string;
  plantingId: string;
  userId: string;
  userName: string;
  treesPlanted: number;
  location: string;
  projectName: string;
  plantingDate: Date;
  certificateUrl: string;
  qrCodeUrl: string;
  shareableLink: string;
}

export interface UserTreeStats {
  userId: string;
  totalTreesPlanted: number;
  totalCreditsUsed: number;
  totalCO2OffsetKgPerYear: number;
  plantings: TreePlantingResult[];
  rank: string;
  nextMilestone: number;
}

export interface TreePlantingProject {
  id: string;
  name: string;
  location: string;
  country: string;
  description: string;
  ecosystemType: string;
  speciesPlanted: string[];
  creditsPerTree: number;
  isActive: boolean;
  totalTreesTarget: number;
  totalTreesPlanted: number;
  imageUrl?: string;
}

export class TreePlantingService {
  /**
   * Plant trees using green credits
   * @param userId - User ID
   * @param credits - Green credits to spend
   * @param projectId - Optional specific project to support
   * @returns Tree planting result
   */
  async plantTree(
    userId: string,
    credits: number,
    projectId?: string
  ): Promise<TreePlantingResult> {
    // Validate credits amount
    if (credits < CREDITS_PER_TREE) {
      throw new Error(`Minimum ${CREDITS_PER_TREE} credits required to plant one tree`);
    }

    // Calculate number of trees that can be planted
    const treesToPlant = Math.floor(credits / CREDITS_PER_TREE);
    const creditsToUse = treesToPlant * CREDITS_PER_TREE;

    // Check user's credit balance
    const userCredits = await prisma.greenCredits.findUnique({
      where: { userId },
    });

    if (!userCredits || userCredits.currentBalance < creditsToUse) {
      throw new Error('Insufficient green credits');
    }

    // Select or get project
    let project: TreePlantingProject;
    if (projectId) {
      const selectedProject = await this.getProject(projectId);
      if (!selectedProject) {
        throw new Error('Project not found');
      }
      project = selectedProject;
    } else {
      // Default to most active project
      project = await this.getDefaultProject();
    }

    // Create planting record
    const plantingId = uuidv4();
    const estimatedPlantingDate = new Date();
    estimatedPlantingDate.setDate(estimatedPlantingDate.getDate() + 30); // 30 days from now

    // Calculate CO2 offset (average tree absorbs 22kg CO2/year)
    const co2OffsetKgPerYear = treesToPlant * 22;

    // Mock API call to tree planting partner
    const partnerReference = await this.submitToTreePlantingPartner({
      userId,
      treesToPlant,
      projectId: project.id,
      projectName: project.name,
      location: project.location,
    });

    // Create tree planting record in database
    const planting = await prisma.treePlanting.create({
      data: {
        id: plantingId,
        userId,
        treesPlanted: treesToPlant,
        creditsUsed: creditsToUse,
        location: project.location,
        projectName: project.name,
        projectId: project.id,
        estimatedPlantingDate,
        co2OffsetKgPerYear,
        status: 'pending',
        partnerReference,
      },
    });

    // Deduct credits from user
    await prisma.greenCredits.update({
      where: { userId },
      data: {
        currentBalance: { decrement: creditsToUse },
        totalRedeemed: { increment: creditsToUse },
      },
    });

    // Create credit transaction
    await prisma.greenTransaction.create({
      data: {
        creditsId: userCredits.id,
        type: 'REDEEMED',
        amount: -creditsToUse,
        description: `Planted ${treesToPlant} tree${treesToPlant > 1 ? 's' : ''} in ${project.location}`,
        referenceType: 'tree_planting',
        referenceId: plantingId,
      },
    });

    // Generate certificate URL
    const certificateUrl = `${TREE_PLANTING_CONFIG.certificateBaseUrl}/${plantingId}`;

    return {
      plantingId,
      userId,
      treesPlanted: treesToPlant,
      creditsUsed: creditsToUse,
      location: project.location,
      projectName: project.name,
      certificateUrl,
      estimatedPlantingDate,
      co2OffsetKgPerYear,
      status: 'pending',
      partnerReference,
    };
  }

  /**
   * Get planting certificate details
   * @param plantingId - Planting ID
   * @returns Certificate information
   */
  async getPlantingCertificate(plantingId: string): Promise<PlantingCertificate> {
    const planting = await prisma.treePlanting.findUnique({
      where: { id: plantingId },
    });

    if (!planting) {
      throw new Error('Planting record not found');
    }

    // Get user info for certificate
    const user = await prisma.greenCredits.findUnique({
      where: { userId: planting.userId },
    });

    // Generate certificate URLs
    const certificateUrl = `${TREE_PLANTING_CONFIG.certificateBaseUrl}/${plantingId}`;
    const qrCodeUrl = `${TREE_PLANTING_CONFIG.certificateBaseUrl}/qr/${plantingId}`;
    const shareableLink = `https://rideflow.com/green/certificate/${plantingId}`;

    return {
      certificateId: plantingId,
      plantingId,
      userId: planting.userId,
      userName: `RideFlow User ${planting.userId.substring(0, 8)}`, // In production, get real user name
      treesPlanted: planting.treesPlanted,
      location: planting.location,
      projectName: planting.projectName,
      plantingDate: planting.plantedAt || planting.estimatedPlantingDate,
      certificateUrl,
      qrCodeUrl,
      shareableLink,
    };
  }

  /**
   * Get user's tree planting statistics
   * @param userId - User ID
   * @returns User's tree statistics
   */
  async getTreesPlanted(userId: string): Promise<UserTreeStats> {
    const plantings = await prisma.treePlanting.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    const totalTreesPlanted = plantings.reduce((sum, p) => sum + p.treesPlanted, 0);
    const totalCreditsUsed = plantings.reduce((sum, p) => sum + p.creditsUsed, 0);
    const totalCO2OffsetKgPerYear = plantings.reduce((sum, p) => sum + p.co2OffsetKgPerYear, 0);

    // Calculate rank based on trees planted
    const rank = this.calculateRank(totalTreesPlanted);
    const nextMilestone = this.getNextMilestone(totalTreesPlanted);

    return {
      userId,
      totalTreesPlanted,
      totalCreditsUsed,
      totalCO2OffsetKgPerYear,
      plantings: plantings.map(p => ({
        plantingId: p.id,
        userId: p.userId,
        treesPlanted: p.treesPlanted,
        creditsUsed: p.creditsUsed,
        location: p.location,
        projectName: p.projectName,
        certificateUrl: `${TREE_PLANTING_CONFIG.certificateBaseUrl}/${p.id}`,
        estimatedPlantingDate: p.estimatedPlantingDate,
        co2OffsetKgPerYear: p.co2OffsetKgPerYear,
        status: p.status as 'pending' | 'confirmed' | 'planted',
        partnerReference: p.partnerReference || undefined,
      })),
      rank,
      nextMilestone,
    };
  }

  /**
   * Get available tree planting projects
   * @returns List of active projects
   */
  async getAvailableProjects(): Promise<TreePlantingProject[]> {
    // In production, this would fetch from database
    // For now, return mock projects
    return [
      {
        id: 'proj-amazon-001',
        name: 'Amazon Rainforest Restoration',
        location: 'Amazon Basin, Brazil',
        country: 'Brazil',
        description: 'Help restore the Amazon rainforest by planting native tree species',
        ecosystemType: 'Tropical Rainforest',
        speciesPlanted: ['Brazil Nut', 'Mahogany', 'Kapok', 'Acai Palm'],
        creditsPerTree: CREDITS_PER_TREE,
        isActive: true,
        totalTreesTarget: 1000000,
        totalTreesPlanted: 245000,
        imageUrl: 'https://images.unsplash.com/photo-1516026672322-bc52d61a55d5',
      },
      {
        id: 'proj-kenya-002',
        name: 'Kenya Agroforestry Project',
        location: 'Mount Kenya Region, Kenya',
        country: 'Kenya',
        description: 'Support local farmers with sustainable agroforestry practices',
        ecosystemType: 'Agroforestry',
        speciesPlanted: ['Grevillea', 'Acacia', 'Fruit Trees', 'Indigenous Species'],
        creditsPerTree: CREDITS_PER_TREE,
        isActive: true,
        totalTreesTarget: 500000,
        totalTreesPlanted: 128000,
        imageUrl: 'https://images.unsplash.com/photo-1547471080-7cc2caa01a7e',
      },
      {
        id: 'proj-california-003',
        name: 'California Wildfire Recovery',
        location: 'Northern California, USA',
        country: 'USA',
        description: 'Restore forests damaged by recent wildfires',
        ecosystemType: 'Temperate Forest',
        speciesPlanted: ['Douglas Fir', 'Ponderosa Pine', 'Oak', 'Madrone'],
        creditsPerTree: CREDITS_PER_TREE,
        isActive: true,
        totalTreesTarget: 300000,
        totalTreesPlanted: 89000,
        imageUrl: 'https://images.unsplash.com/photo-1441974231531-c6227db76b6e',
      },
    ];
  }

  /**
   * Get leaderboard of top tree planters
   * @param limit - Number of top users to return
   * @returns Top tree planters
   */
  async getLeaderboard(limit: number = 10): Promise<Array<{
    userId: string;
    totalTreesPlanted: number;
    rank: string;
    lastPlantingDate: Date;
  }>> {
    const allPlantings = await prisma.treePlanting.groupBy({
      by: ['userId'],
      _sum: {
        treesPlanted: true,
      },
      _max: {
        createdAt: true,
      },
      orderBy: {
        _sum: {
          treesPlanted: 'desc',
        },
      },
      take: limit,
    });

    return allPlantings.map(entry => ({
      userId: entry.userId,
      totalTreesPlanted: entry._sum.treesPlanted || 0,
      rank: this.calculateRank(entry._sum.treesPlanted || 0),
      lastPlantingDate: entry._max.createdAt || new Date(),
    }));
  }

  // ============================================
  // PRIVATE HELPER METHODS
  // ============================================

  /**
   * Mock API call to tree planting partner
   */
  private async submitToTreePlantingPartner(data: {
    userId: string;
    treesToPlant: number;
    projectId: string;
    projectName: string;
    location: string;
  }): Promise<string> {
    // In production, this would make a real API call:
    /*
    try {
      const response = await axios.post(
        `${TREE_PLANTING_CONFIG.apiBaseUrl}/plantings`,
        {
          partner_id: TREE_PLANTING_CONFIG.partnerId,
          trees: data.treesToPlant,
          project_id: data.projectId,
          metadata: {
            user_id: data.userId,
            source: 'rideflow_green_credits',
          },
        },
        {
          headers: {
            'Authorization': `Bearer ${TREE_PLANTING_CONFIG.apiKey}`,
            'Content-Type': 'application/json',
          },
        }
      );
      return response.data.planting_id;
    } catch (error) {
      logger.error({ error }, 'Tree planting API error');
      throw new Error('Failed to submit planting to partner');
    }
    */

    // Mock response
    const mockReference = `OTP-${Date.now()}-${Math.random().toString(36).substr(2, 9).toUpperCase()}`;
    logger.debug({
      ...data,
      reference: mockReference,
    }, 'Mock tree planting submission');

    return mockReference;
  }

  /**
   * Get default/featured project
   */
  private async getDefaultProject(): Promise<TreePlantingProject> {
    const projects = await this.getAvailableProjects();
    return projects[0]; // Return first active project
  }

  /**
   * Get specific project by ID
   */
  private async getProject(projectId: string): Promise<TreePlantingProject | null> {
    const projects = await this.getAvailableProjects();
    return projects.find(p => p.id === projectId) || null;
  }

  /**
   * Calculate user rank based on trees planted
   */
  private calculateRank(treesPlanted: number): string {
    if (treesPlanted >= 1000) return 'Forest Guardian';
    if (treesPlanted >= 500) return 'Grove Keeper';
    if (treesPlanted >= 100) return 'Tree Champion';
    if (treesPlanted >= 50) return 'Seedling Supporter';
    if (treesPlanted >= 10) return 'Green Hero';
    if (treesPlanted >= 1) return 'Tree Planter';
    return 'Eco Beginner';
  }

  /**
   * Get next milestone for user
   */
  private getNextMilestone(currentTrees: number): number {
    const milestones = [1, 10, 50, 100, 500, 1000];
    return milestones.find(m => m > currentTrees) || 1000;
  }

  /**
   * Update planting status (called by webhook from partner)
   */
  async updatePlantingStatus(
    plantingId: string,
    status: 'confirmed' | 'planted',
    plantedAt?: Date
  ): Promise<void> {
    await prisma.treePlanting.update({
      where: { id: plantingId },
      data: {
        status,
        ...(plantedAt && { plantedAt }),
      },
    });
  }
}

export const treePlantingService = new TreePlantingService();
