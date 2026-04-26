import { describe, it, expect, vi, beforeEach } from 'vitest';
import { negotiationStore, offerStore, counterOfferStore } from '../database/redis';
import { NegotiationStatus, OfferStatus, VehicleType } from '../types/index';

describe('NegotiationService', () => {
  let NegotiationService: typeof import('../services/negotiationService').NegotiationService;
  let negotiationService: InstanceType<typeof NegotiationService>;

  const mockNegotiation = {
    id: 'neg-123',
    riderId: 'rider-456',
    pickup: { lat: 6.5244, lng: 3.3792 },
    dropoff: { lat: 6.4541, lng: 3.3947 },
    vehicleType: VehicleType.ECONOMY,
    proposedFare: 1800,
    suggestedMinFare: 1600,
    suggestedMaxFare: 2400,
    currency: 'NGN',
    status: NegotiationStatus.OPEN,
    expiresAt: new Date(Date.now() + 180000),
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockOffer = {
    id: 'offer-789',
    negotiationId: 'neg-123',
    driverId: 'driver-123',
    driverName: 'John D.',
    driverRating: 4.8,
    driverTotalRides: 500,
    vehicleMake: 'Toyota',
    vehicleModel: 'Corolla',
    vehicleColor: 'White',
    vehiclePlate: 'ABC-123',
    vehicleType: VehicleType.ECONOMY,
    offeredFare: 1900,
    eta: 300,
    distance: 1500,
    status: OfferStatus.PENDING,
    counterOfferCount: 0,
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + 60000),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    const module = await import('../services/negotiationService');
    NegotiationService = module.NegotiationService;
    negotiationService = new NegotiationService();
  });

  describe('createNegotiation', () => {
    it('should create a new negotiation', async () => {
      (negotiationStore.getActiveForRider as ReturnType<typeof vi.fn>).mockResolvedValue(null);
      (negotiationStore.save as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);

      const result = await negotiationService.createNegotiation({
        riderId: 'rider-456',
        pickup: { lat: 6.5244, lng: 3.3792 },
        dropoff: { lat: 6.4541, lng: 3.3947 },
        vehicleType: VehicleType.ECONOMY,
        proposedFare: 1800,
        currency: 'NGN',
      });

      expect(result.negotiation).toHaveProperty('id');
      expect(result.negotiation.riderId).toBe('rider-456');
      expect(result.negotiation.proposedFare).toBe(1800);
      expect(result.negotiation.status).toBe(NegotiationStatus.OPEN);
      expect(result.fareSuggestion).toHaveProperty('minFare');
      expect(result.fareSuggestion).toHaveProperty('maxFare');
      expect(negotiationStore.save).toHaveBeenCalled();
    });

    it('should throw error if rider has active negotiation', async () => {
      (negotiationStore.getActiveForRider as ReturnType<typeof vi.fn>).mockResolvedValue({
        ...mockNegotiation,
        status: NegotiationStatus.OPEN,
      });

      await expect(
        negotiationService.createNegotiation({
          riderId: 'rider-456',
          pickup: { lat: 6.5244, lng: 3.3792 },
          dropoff: { lat: 6.4541, lng: 3.3947 },
          vehicleType: VehicleType.ECONOMY,
          proposedFare: 1800,
          currency: 'NGN',
        })
      ).rejects.toThrow('You already have an active negotiation');
    });

    it('should throw error if proposed fare is too low', async () => {
      (negotiationStore.getActiveForRider as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      await expect(
        negotiationService.createNegotiation({
          riderId: 'rider-456',
          pickup: { lat: 6.5244, lng: 3.3792 },
          dropoff: { lat: 6.4541, lng: 3.3947 },
          vehicleType: VehicleType.ECONOMY,
          proposedFare: 500, // Too low
          currency: 'NGN',
        })
      ).rejects.toThrow('Proposed fare is too low');
    });
  });

  describe('getFareSuggestion', () => {
    it('should return fare suggestion with price range', async () => {
      const result = await negotiationService.getFareSuggestion(
        { lat: 6.5244, lng: 3.3792 },
        { lat: 6.4541, lng: 3.3947 },
        VehicleType.ECONOMY
      );

      expect(result).toHaveProperty('minFare');
      expect(result).toHaveProperty('maxFare');
      expect(result).toHaveProperty('recommendedFare');
      expect(result).toHaveProperty('demandLevel');
      expect(result.minFare).toBeLessThan(result.recommendedFare);
      expect(result.maxFare).toBeGreaterThan(result.recommendedFare);
    });
  });

  describe('submitOffer', () => {
    it('should submit a driver offer', async () => {
      (negotiationStore.get as ReturnType<typeof vi.fn>).mockResolvedValue(mockNegotiation);
      (offerStore.driverHasOffer as ReturnType<typeof vi.fn>).mockResolvedValue(false);
      (offerStore.save as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);

      const result = await negotiationService.submitOffer('neg-123', 'driver-123', 1900, 'Great price!');

      expect(result).toHaveProperty('id');
      expect(result.negotiationId).toBe('neg-123');
      expect(result.driverId).toBe('driver-123');
      expect(result.offeredFare).toBe(1900);
      expect(result.status).toBe(OfferStatus.PENDING);
      expect(offerStore.save).toHaveBeenCalled();
    });

    it('should throw error if negotiation not found', async () => {
      (negotiationStore.get as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      await expect(
        negotiationService.submitOffer('invalid-id', 'driver-123', 1900)
      ).rejects.toThrow('Negotiation not found');
    });

    it('should throw error if negotiation is not open', async () => {
      (negotiationStore.get as ReturnType<typeof vi.fn>).mockResolvedValue({
        ...mockNegotiation,
        status: NegotiationStatus.ACCEPTED,
      });

      await expect(
        negotiationService.submitOffer('neg-123', 'driver-123', 1900)
      ).rejects.toThrow('Negotiation is no longer accepting offers');
    });

    it('should throw error if driver already has offer', async () => {
      (negotiationStore.get as ReturnType<typeof vi.fn>).mockResolvedValue(mockNegotiation);
      (offerStore.driverHasOffer as ReturnType<typeof vi.fn>).mockResolvedValue(true);

      await expect(
        negotiationService.submitOffer('neg-123', 'driver-123', 1900)
      ).rejects.toThrow('You already have a pending offer');
    });
  });

  describe('acceptOffer', () => {
    it('should accept an offer and update negotiation', async () => {
      (negotiationStore.get as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce(mockNegotiation)
        .mockResolvedValueOnce({ ...mockNegotiation, status: NegotiationStatus.ACCEPTED });
      (offerStore.get as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce(mockOffer)
        .mockResolvedValueOnce({ ...mockOffer, status: OfferStatus.ACCEPTED });
      (offerStore.getForNegotiation as ReturnType<typeof vi.fn>).mockResolvedValue([mockOffer]);
      (negotiationStore.updateStatus as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
      (offerStore.updateStatus as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);

      const result = await negotiationService.acceptOffer('neg-123', 'offer-789', 'rider-456');

      expect(result.negotiation.status).toBe(NegotiationStatus.ACCEPTED);
      expect(result.offer.status).toBe(OfferStatus.ACCEPTED);
      expect(negotiationStore.updateStatus).toHaveBeenCalledWith(
        'neg-123',
        NegotiationStatus.ACCEPTED,
        expect.objectContaining({
          acceptedOfferId: 'offer-789',
          acceptedDriverId: 'driver-123',
        })
      );
    });

    it('should throw error if not authorized', async () => {
      (negotiationStore.get as ReturnType<typeof vi.fn>).mockResolvedValue(mockNegotiation);

      await expect(
        negotiationService.acceptOffer('neg-123', 'offer-789', 'wrong-rider')
      ).rejects.toThrow('Not authorized');
    });

    it('should throw error if offer not found', async () => {
      (negotiationStore.get as ReturnType<typeof vi.fn>).mockResolvedValue(mockNegotiation);
      (offerStore.get as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      await expect(
        negotiationService.acceptOffer('neg-123', 'invalid-offer', 'rider-456')
      ).rejects.toThrow('Offer not found');
    });
  });

  describe('submitCounterOffer', () => {
    it('should submit a counter-offer from rider', async () => {
      (negotiationStore.get as ReturnType<typeof vi.fn>).mockResolvedValue(mockNegotiation);
      (offerStore.get as ReturnType<typeof vi.fn>).mockResolvedValue(mockOffer);
      (counterOfferStore.save as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
      (offerStore.updateFare as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);

      const result = await negotiationService.submitCounterOffer(
        'neg-123',
        'offer-789',
        'rider-456',
        'rider',
        1750,
        'Can you do a bit lower?'
      );

      expect(result).toHaveProperty('id');
      expect(result.amount).toBe(1750);
      expect(result.fromUserType).toBe('rider');
      expect(counterOfferStore.save).toHaveBeenCalled();
      expect(offerStore.updateFare).toHaveBeenCalledWith('offer-789', 1750, 1);
    });

    it('should throw error if max counter-offers reached', async () => {
      (negotiationStore.get as ReturnType<typeof vi.fn>).mockResolvedValue(mockNegotiation);
      (offerStore.get as ReturnType<typeof vi.fn>).mockResolvedValue({
        ...mockOffer,
        counterOfferCount: 3, // Max reached
      });

      await expect(
        negotiationService.submitCounterOffer('neg-123', 'offer-789', 'rider-456', 'rider', 1750)
      ).rejects.toThrow('Maximum counter-offers');
    });
  });

  describe('cancelNegotiation', () => {
    it('should cancel a negotiation', async () => {
      (negotiationStore.get as ReturnType<typeof vi.fn>).mockResolvedValue(mockNegotiation);
      (negotiationStore.updateStatus as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
      (offerStore.getForNegotiation as ReturnType<typeof vi.fn>).mockResolvedValue([mockOffer]);
      (offerStore.updateStatus as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);

      await negotiationService.cancelNegotiation('neg-123', 'rider-456');

      expect(negotiationStore.updateStatus).toHaveBeenCalledWith(
        'neg-123',
        NegotiationStatus.CANCELLED
      );
    });

    it('should throw error if not authorized', async () => {
      (negotiationStore.get as ReturnType<typeof vi.fn>).mockResolvedValue(mockNegotiation);

      await expect(
        negotiationService.cancelNegotiation('neg-123', 'wrong-rider')
      ).rejects.toThrow('Not authorized');
    });
  });

  describe('withdrawOffer', () => {
    it('should withdraw a driver offer', async () => {
      (offerStore.get as ReturnType<typeof vi.fn>).mockResolvedValue(mockOffer);
      (offerStore.updateStatus as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);

      await negotiationService.withdrawOffer('offer-789', 'driver-123');

      expect(offerStore.updateStatus).toHaveBeenCalledWith('offer-789', OfferStatus.WITHDRAWN);
    });

    it('should throw error if not authorized', async () => {
      (offerStore.get as ReturnType<typeof vi.fn>).mockResolvedValue(mockOffer);

      await expect(
        negotiationService.withdrawOffer('offer-789', 'wrong-driver')
      ).rejects.toThrow('Not authorized');
    });
  });

  describe('getNegotiation', () => {
    it('should return negotiation with offers', async () => {
      (negotiationStore.get as ReturnType<typeof vi.fn>).mockResolvedValue(mockNegotiation);
      (offerStore.getForNegotiation as ReturnType<typeof vi.fn>).mockResolvedValue([mockOffer]);
      (counterOfferStore.getForNegotiation as ReturnType<typeof vi.fn>).mockResolvedValue([]);

      const result = await negotiationService.getNegotiation('neg-123');

      expect(result).toHaveProperty('id', 'neg-123');
      expect(result).toHaveProperty('offers');
      expect(result?.offers).toHaveLength(1);
    });

    it('should return null for non-existent negotiation', async () => {
      (negotiationStore.get as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      const result = await negotiationService.getNegotiation('invalid-id');

      expect(result).toBeNull();
    });
  });
});
