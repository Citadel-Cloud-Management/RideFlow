import { vi } from 'vitest';

export const mockPaymentMethod = {
  findFirst: vi.fn(),
  findUnique: vi.fn(),
  findMany: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  updateMany: vi.fn(),
  delete: vi.fn(),
  deleteMany: vi.fn(),
};

export const mockTransaction = {
  findFirst: vi.fn(),
  findUnique: vi.fn(),
  findMany: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  count: vi.fn(),
};

export const mockWallet = {
  findUnique: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
};

export const mockWalletLedger = {
  create: vi.fn(),
  findMany: vi.fn(),
};

export const mockPrisma: any = {
  paymentMethod: mockPaymentMethod,
  transaction: mockTransaction,
  wallet: mockWallet,
  walletLedger: mockWalletLedger,
  $connect: vi.fn(),
  $disconnect: vi.fn(),
  $transaction: vi.fn((fn: any): any => fn(mockPrisma)),
};

export default mockPrisma;
