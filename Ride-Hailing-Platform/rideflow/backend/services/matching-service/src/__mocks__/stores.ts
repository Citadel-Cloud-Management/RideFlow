import { vi } from 'vitest';

export const mockDriverLocationStore = {
  findNearbyDrivers: vi.fn(),
  updateLocation: vi.fn(),
  updateDriverStatus: vi.fn(),
  getDriverInfo: vi.fn(),
  removeDriver: vi.fn(),
  getCountsByVehicleType: vi.fn(),
};

export const mockMatchStore = {
  storePendingMatch: vi.fn(),
  removePendingMatch: vi.fn(),
  getPendingMatch: vi.fn(),
};

export const mockDriverClient = {
  getDriver: vi.fn(),
  getDrivers: vi.fn(),
};

export const mockEventPublisher = {
  publishNoDriversFound: vi.fn(),
  publishRideAssigned: vi.fn(),
  publishRideCancelled: vi.fn(),
};
