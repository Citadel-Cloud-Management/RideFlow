import { vi, beforeAll, afterAll, beforeEach } from 'vitest';

// Mock config
vi.mock('../config/index', () => ({
  config: {
    redis: { url: 'redis://localhost:6379' },
    negotiation: {
      minFarePercentage: 0.7,
      maxFarePercentage: 1.5,
      defaultExpirySeconds: 180,
      maxExpirySeconds: 600,
      offerExpirySeconds: 60,
      maxCounterOffers: 3,
      driverSearchRadius: 5000,
      maxDriversToNotify: 10,
    },
  },
}));

// Mock logger
vi.mock('../config/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
    child: vi.fn(() => ({
      info: vi.fn(),
      error: vi.fn(),
      warn: vi.fn(),
      debug: vi.fn(),
    })),
  },
}));

// Mock Redis stores
vi.mock('../database/redis', () => ({
  negotiationStore: {
    save: vi.fn(),
    get: vi.fn(),
    getActiveForRider: vi.fn(),
    updateStatus: vi.fn(),
    getExpired: vi.fn().mockResolvedValue([]),
  },
  offerStore: {
    save: vi.fn(),
    get: vi.fn(),
    getForNegotiation: vi.fn().mockResolvedValue([]),
    driverHasOffer: vi.fn().mockResolvedValue(false),
    updateStatus: vi.fn(),
    updateFare: vi.fn(),
    getExpired: vi.fn().mockResolvedValue([]),
    removeFromExpiry: vi.fn(),
  },
  counterOfferStore: {
    save: vi.fn(),
    getForNegotiation: vi.fn().mockResolvedValue([]),
    getForOffer: vi.fn().mockResolvedValue([]),
  },
}));

// Mock clients
vi.mock('../services/clients/pricingClient', () => ({
  pricingClient: {
    getEstimate: vi.fn().mockResolvedValue({
      estimatedFare: 2000,
      distance: 5000,
      duration: 900,
      baseFare: 300,
      distanceFare: 1200,
      timeFare: 500,
      surgeMultiplier: 1.0,
    }),
  },
}));

vi.mock('../services/clients/matchingClient', () => ({
  matchingClient: {
    findDrivers: vi.fn().mockResolvedValue({ drivers: [] }),
  },
}));

vi.mock('../services/clients/driverClient', () => ({
  driverClient: {
    getDriver: vi.fn().mockResolvedValue({
      id: 'driver-123',
      firstName: 'John',
      lastName: 'Doe',
      rating: 4.8,
      totalRides: 500,
      location: { lat: 6.5244, lng: 3.3792 },
      vehicle: {
        type: 'economy',
        make: 'Toyota',
        model: 'Corolla',
        color: 'White',
        licensePlate: 'ABC-123',
      },
    }),
  },
}));

vi.mock('../services/clients/notificationClient', () => ({
  notificationClient: {
    notifyRiderNewOffer: vi.fn(),
    notifyDriverOfferAccepted: vi.fn(),
    notifyDriverOfferRejected: vi.fn(),
    notifyDriverNegotiationAvailable: vi.fn(),
    notifyDriverCounterOffer: vi.fn(),
    notifyRiderCounterOffer: vi.fn(),
    notifyRiderNegotiationExpired: vi.fn(),
    notifyDriverOfferExpired: vi.fn(),
  },
}));

vi.mock('../events/publisher', () => ({
  eventPublisher: {
    publishNegotiationCreated: vi.fn(),
    publishOfferReceived: vi.fn(),
    publishOfferAccepted: vi.fn(),
    publishNegotiationExpired: vi.fn(),
  },
}));

// Suppress console output during tests
beforeAll(() => {
  console.error = vi.fn();
  console.warn = vi.fn();
});

beforeEach(() => {
  vi.clearAllMocks();
});

afterAll(() => {
  vi.restoreAllMocks();
});
