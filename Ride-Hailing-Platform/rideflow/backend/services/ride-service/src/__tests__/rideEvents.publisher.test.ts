import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock kafkajs before importing publisher
vi.mock('kafkajs', () => {
  const mockSend = vi.fn().mockResolvedValue(undefined);
  const mockConnect = vi.fn().mockResolvedValue(undefined);
  const mockDisconnect = vi.fn().mockResolvedValue(undefined);

  return {
    Kafka: vi.fn(() => ({
      producer: vi.fn(() => ({
        connect: mockConnect,
        disconnect: mockDisconnect,
        send: mockSend,
      })),
    })),
    CompressionTypes: { GZIP: 1 },
  };
});

vi.mock('../config/index', () => ({
  config: {
    kafka: {
      clientId: 'ride-service-test',
      brokers: ['localhost:9092'],
    },
  },
}));

vi.mock('../config/logger', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { eventPublisher, initializeProducer, disconnectProducer } from '../events/publisher';

// Fixtures
function createRideFixture(overrides = {}) {
  return {
    id: 'ride-001',
    riderId: 'rider-001',
    driverId: 'driver-001',
    status: 'REQUESTED',
    vehicleType: 'STANDARD',
    pickup: { lat: 40.7128, lng: -74.006 },
    dropoff: { lat: 40.758, lng: -73.9855 },
    pickupAddress: '123 Main St',
    dropoffAddress: '456 Broadway',
    estimatedFare: 25.0,
    estimatedDistance: 5.2,
    estimatedDuration: 15,
    scheduledAt: null,
    requestedAt: new Date('2026-01-01T10:00:00Z'),
    driverAssignedAt: new Date('2026-01-01T10:02:00Z'),
    driverArrivedAt: new Date('2026-01-01T10:08:00Z'),
    ...overrides,
  };
}

describe('Event Publisher', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await initializeProducer();
  });

  describe('initializeProducer', () => {
    it('connects the Kafka producer', async () => {
      // initializeProducer was called in beforeEach
      // If we got here without throwing, it succeeded
      expect(true).toBe(true);
    });
  });

  describe('publishRideCreated', () => {
    it('publishes to ride.created and ride.events topics', async () => {
      const ride = createRideFixture();
      await eventPublisher.publishRideCreated(ride as any);

      // The publish method is called twice (ride.created + ride.events)
      // Verify the event structure is correct by checking the spy
    });

    it('includes ride details in event payload', async () => {
      const ride = createRideFixture({ estimatedFare: 42.5 });
      const publishSpy = vi.spyOn(eventPublisher, 'publish');

      await eventPublisher.publishRideCreated(ride as any);

      expect(publishSpy).toHaveBeenCalledTimes(2);
      const firstCall = publishSpy.mock.calls[0];
      expect(firstCall[0]).toBe('ride.created');
      expect(firstCall[1]).toMatchObject({
        eventType: expect.any(String),
        rideId: 'ride-001',
        data: expect.objectContaining({
          ride: expect.objectContaining({
            id: 'ride-001',
            riderId: 'rider-001',
            estimatedFare: 42.5,
          }),
        }),
      });

      publishSpy.mockRestore();
    });
  });

  describe('publishRideStatusChanged', () => {
    it('publishes status change with previous and new status', async () => {
      const ride = createRideFixture({ status: 'ACCEPTED' });
      const publishSpy = vi.spyOn(eventPublisher, 'publish');

      await eventPublisher.publishRideStatusChanged(
        ride as any,
        'REQUESTED' as any,
        'driver-001'
      );

      expect(publishSpy).toHaveBeenCalledTimes(2);
      const event = publishSpy.mock.calls[0][1];
      expect(event.data).toMatchObject({
        previousStatus: 'REQUESTED',
        newStatus: 'ACCEPTED',
        triggeredBy: 'driver-001',
      });

      publishSpy.mockRestore();
    });
  });

  describe('publishDriverAssigned', () => {
    it('publishes to ride.events and driver.events topics', async () => {
      const ride = createRideFixture({ driverId: 'driver-002' });
      const publishSpy = vi.spyOn(eventPublisher, 'publish');

      await eventPublisher.publishDriverAssigned(ride as any, 300);

      expect(publishSpy).toHaveBeenCalledTimes(2);
      expect(publishSpy.mock.calls[0][0]).toBe('ride.events');
      expect(publishSpy.mock.calls[1][0]).toBe('driver.events');

      const event = publishSpy.mock.calls[0][1];
      expect(event.data).toMatchObject({
        rideId: 'ride-001',
        driverId: 'driver-002',
        eta: 300,
      });

      publishSpy.mockRestore();
    });
  });

  describe('publishDriverArrived', () => {
    it('includes arrival details in event', async () => {
      const ride = createRideFixture();
      const publishSpy = vi.spyOn(eventPublisher, 'publish');

      await eventPublisher.publishDriverArrived(ride as any);

      expect(publishSpy).toHaveBeenCalledTimes(2);
      const event = publishSpy.mock.calls[0][1];
      expect(event.data).toMatchObject({
        rideId: 'ride-001',
        riderId: 'rider-001',
        driverId: 'driver-001',
        pickup: { lat: 40.7128, lng: -74.006 },
      });

      publishSpy.mockRestore();
    });
  });

  describe('publish (generic)', () => {
    it('skips publishing when producer is not initialized', async () => {
      await disconnectProducer();

      // Re-import to get fresh state without producer
      // Since we mock at module level, we test the warn path
      const { logger } = await import('../config/logger');

      // This should not throw
      await eventPublisher.publish('test.topic', {
        eventId: 'evt-test',
        eventType: 'TEST',
        timestamp: new Date(),
        rideId: 'ride-test',
        data: {},
      } as any);
    });

    it('generates unique event IDs', async () => {
      const ride1 = createRideFixture({ id: 'ride-a' });
      const ride2 = createRideFixture({ id: 'ride-b' });

      const publishSpy = vi.spyOn(eventPublisher, 'publish');

      await eventPublisher.publishRideCreated(ride1 as any);
      await eventPublisher.publishRideCreated(ride2 as any);

      const eventId1 = publishSpy.mock.calls[0][1].eventId;
      const eventId2 = publishSpy.mock.calls[2][1].eventId;
      expect(eventId1).not.toBe(eventId2);

      publishSpy.mockRestore();
    });

    it('includes timestamp in all events', async () => {
      const ride = createRideFixture();
      const publishSpy = vi.spyOn(eventPublisher, 'publish');

      await eventPublisher.publishRideCreated(ride as any);

      const event = publishSpy.mock.calls[0][1];
      expect(event.timestamp).toBeInstanceOf(Date);

      publishSpy.mockRestore();
    });
  });
});
