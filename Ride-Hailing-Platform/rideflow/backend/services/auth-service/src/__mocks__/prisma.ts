// Mock Prisma client for testing
import { jest } from '@jest/globals';

export const mockPrismaUser = {
  findUnique: jest.fn(),
  findFirst: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  delete: jest.fn(),
  findMany: jest.fn(),
  updateMany: jest.fn(),
};

export const mockPrismaSession = {
  findUnique: jest.fn(),
  findFirst: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  delete: jest.fn(),
  deleteMany: jest.fn(),
  findMany: jest.fn(),
  updateMany: jest.fn(),
};

export const mockPrismaOtp = {
  findFirst: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  delete: jest.fn(),
  deleteMany: jest.fn(),
  updateMany: jest.fn(),
};

export const mockPrisma = {
  user: mockPrismaUser,
  session: mockPrismaSession,
  otp: mockPrismaOtp,
  $connect: jest.fn(),
  $disconnect: jest.fn(),
  $transaction: jest.fn((fn: any) => fn(mockPrisma)),
};

export default mockPrisma;
