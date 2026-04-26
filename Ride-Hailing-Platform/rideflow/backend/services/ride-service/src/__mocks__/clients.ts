import { vi } from 'vitest';

export const mockPricingClient = {
  getEstimates: vi.fn(),
  calculateActualFare: vi.fn(),
  calculateETA: vi.fn(),
};

export const mockMatchingClient = {
  findDrivers: vi.fn(),
};

export const mockDriverClient = {
  getDriver: vi.fn(),
};

export const mockNotificationClient = {
  sendRideRequestToDriver: vi.fn(),
  notifyRiderDriverAssigned: vi.fn(),
  notifyRiderDriverArrived: vi.fn(),
  notifyRiderRideStarted: vi.fn(),
  notifyRiderRideCompleted: vi.fn(),
  notifyRiderRideCancelled: vi.fn(),
  notifyDriverRideCancelled: vi.fn(),
  sendRiderNoDrivers: vi.fn(),
};

export const mockPaymentClient = {
  validatePaymentMethod: vi.fn(),
  authorizePayment: vi.fn(),
  capturePayment: vi.fn(),
};

export const mockRideCache = {
  setRide: vi.fn(),
  getRide: vi.fn(),
  setPendingDriver: vi.fn(),
  getPendingDriver: vi.fn(),
  clearPendingDriver: vi.fn(),
  addDeclinedDriver: vi.fn(),
  getDeclinedDrivers: vi.fn(),
  setDriverLocation: vi.fn(),
};

export const mockEventPublisher = {
  publishRideCreated: vi.fn(),
  publishRideCompleted: vi.fn(),
  publishRideCancelled: vi.fn(),
};
