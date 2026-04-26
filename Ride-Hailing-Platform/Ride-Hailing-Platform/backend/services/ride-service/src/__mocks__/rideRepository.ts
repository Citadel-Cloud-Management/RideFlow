import { vi } from 'vitest';

export const mockRideRepository = {
  create: vi.fn(),
  findById: vi.fn(),
  findByRiderId: vi.fn(),
  findActiveByRiderId: vi.fn(),
  findActiveByDriverId: vi.fn(),
  updateStatus: vi.fn(),
  assignDriver: vi.fn(),
  markDriverArrived: vi.fn(),
  startRide: vi.fn(),
  completeRide: vi.fn(),
  cancelRide: vi.fn(),
  addRating: vi.fn(),
};

export default mockRideRepository;
