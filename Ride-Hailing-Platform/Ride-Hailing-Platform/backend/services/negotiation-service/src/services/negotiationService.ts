import { v4 as uuidv4 } from 'uuid';
import { config } from '../config/index';
import { logger } from '../config/logger';
import {
  Negotiation,
  NegotiationRequest,
  NegotiationStatus,
  DriverOffer,
  OfferStatus,
  CounterOffer,
  NegotiationWithOffers,
  FareSuggestion,
  DriverInfo,
  VehicleType,
} from '../types/index';
import { negotiationStore, offerStore, counterOfferStore } from '../database/redis';
import { pricingClient } from './clients/pricingClient';
import { matchingClient } from './clients/matchingClient';
import { driverClient } from './clients/driverClient';
import { notificationClient } from './clients/notificationClient';
import { eventPublisher } from '../events/publisher';
import {
  negotiationAlgorithm,
  OfferScore,
  CounterOfferSuggestion,
  MarketAnalysis,
  NegotiationInsight,
  AutoNegotiationConfig,
} from './negotiationAlgorithm';

// ===========================================
// NEGOTIATION SERVICE
// ===========================================
export class NegotiationService {
  /**
   * Create a new fare negotiation
   */
  async createNegotiation(request: NegotiationRequest): Promise<{
    negotiation: Negotiation;
    fareSuggestion: FareSuggestion;
  }> {
    const log = logger.child({ riderId: request.riderId });

    // Check if rider has an active negotiation
    const activeNegotiation = await negotiationStore.getActiveForRider(request.riderId);
    if (activeNegotiation && activeNegotiation.status === NegotiationStatus.OPEN) {
      throw new Error('You already have an active negotiation');
    }

    // Get fare suggestion from pricing service
    const fareSuggestion = await this.getFareSuggestion(
      request.pickup,
      request.dropoff,
      request.vehicleType
    );

    // Validate proposed fare against limits
    const minAllowedFare = fareSuggestion.minFare * config.negotiation.minFarePercentage;
    const maxAllowedFare = fareSuggestion.maxFare * config.negotiation.maxFarePercentage;

    if (request.proposedFare < minAllowedFare) {
      throw new Error(`Proposed fare is too low. Minimum allowed: ${minAllowedFare.toFixed(2)}`);
    }

    if (request.proposedFare > maxAllowedFare) {
      throw new Error(`Proposed fare is too high. Maximum allowed: ${maxAllowedFare.toFixed(2)}`);
    }

    // Calculate expiry time
    const expirySeconds = Math.min(
      request.maxWaitTimeSeconds || config.negotiation.defaultExpirySeconds,
      config.negotiation.maxExpirySeconds
    );

    // Create negotiation
    const negotiation: Negotiation = {
      id: uuidv4(),
      riderId: request.riderId,
      pickup: request.pickup,
      dropoff: request.dropoff,
      vehicleType: request.vehicleType,
      proposedFare: request.proposedFare,
      suggestedMinFare: fareSuggestion.minFare,
      suggestedMaxFare: fareSuggestion.maxFare,
      currency: request.currency,
      status: NegotiationStatus.OPEN,
      notes: request.notes,
      expiresAt: new Date(Date.now() + expirySeconds * 1000),
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    // Save negotiation
    await negotiationStore.save(negotiation);

    log.info({ negotiationId: negotiation.id, proposedFare: request.proposedFare }, 'Negotiation created');

    // Find nearby drivers and broadcast
    this.broadcastToDrivers(negotiation).catch((err) => {
      log.error({ err }, 'Failed to broadcast to drivers');
    });

    // Publish event
    await eventPublisher.publishNegotiationCreated({
      negotiationId: negotiation.id,
      riderId: negotiation.riderId,
      pickup: negotiation.pickup,
      dropoff: negotiation.dropoff,
      vehicleType: negotiation.vehicleType,
      proposedFare: negotiation.proposedFare,
      currency: negotiation.currency,
      expiresAt: negotiation.expiresAt,
    });

    return { negotiation, fareSuggestion };
  }

  /**
   * Get fare suggestion for a route
   */
  async getFareSuggestion(
    pickup: { lat: number; lng: number },
    dropoff: { lat: number; lng: number },
    vehicleType: VehicleType
  ): Promise<FareSuggestion> {
    try {
      const estimate = await pricingClient.getEstimate({
        pickup,
        dropoff,
        vehicleType,
      });

      // Calculate fare range (±20% from base)
      const baseFare = estimate.estimatedFare;
      const minFare = Math.round(baseFare * 0.8);
      const maxFare = Math.round(baseFare * 1.2);

      return {
        minFare,
        maxFare,
        recommendedFare: baseFare,
        estimatedDistance: estimate.distance,
        estimatedDuration: estimate.duration,
        baseFare: estimate.baseFare,
        distanceFare: estimate.distanceFare,
        timeFare: estimate.timeFare,
        surgeMultiplier: estimate.surgeMultiplier,
        demandLevel: this.getDemandLevel(estimate.surgeMultiplier),
      };
    } catch (error) {
      logger.error({ error }, 'Failed to get fare suggestion from pricing service');
      throw new Error('Unable to get fare suggestion');
    }
  }

  /**
   * Driver submits an offer
   */
  async submitOffer(
    negotiationId: string,
    driverId: string,
    offeredFare: number,
    message?: string
  ): Promise<DriverOffer> {
    const log = logger.child({ negotiationId, driverId });

    // Get negotiation
    const negotiation = await negotiationStore.get(negotiationId);
    if (!negotiation) {
      throw new Error('Negotiation not found');
    }

    if (negotiation.status !== NegotiationStatus.OPEN) {
      throw new Error('Negotiation is no longer accepting offers');
    }

    if (new Date() > negotiation.expiresAt) {
      throw new Error('Negotiation has expired');
    }

    // Check if driver already has an offer for this negotiation
    const hasExistingOffer = await offerStore.driverHasOffer(driverId, negotiationId);
    if (hasExistingOffer) {
      throw new Error('You already have a pending offer for this negotiation');
    }

    // Get driver info
    const driverInfo = await driverClient.getDriver(driverId);
    if (!driverInfo) {
      throw new Error('Driver not found');
    }

    // Validate driver's vehicle type matches
    if (driverInfo.vehicle.type !== negotiation.vehicleType) {
      throw new Error('Your vehicle type does not match the request');
    }

    // Calculate ETA and distance
    const eta = await this.calculateETA(driverInfo.location, negotiation.pickup);
    const distance = this.calculateDistance(driverInfo.location, negotiation.pickup);

    // Create offer
    const offer: DriverOffer = {
      id: uuidv4(),
      negotiationId,
      driverId,
      driverName: `${driverInfo.firstName} ${driverInfo.lastName.charAt(0)}.`,
      driverRating: driverInfo.rating,
      driverTotalRides: driverInfo.totalRides,
      vehicleMake: driverInfo.vehicle.make,
      vehicleModel: driverInfo.vehicle.model,
      vehicleColor: driverInfo.vehicle.color,
      vehiclePlate: driverInfo.vehicle.licensePlate,
      vehicleType: driverInfo.vehicle.type,
      offeredFare,
      eta,
      distance,
      status: OfferStatus.PENDING,
      counterOfferCount: 0,
      message,
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + config.negotiation.offerExpirySeconds * 1000),
    };

    // Save offer
    await offerStore.save(offer);

    log.info({ offerId: offer.id, offeredFare }, 'Driver offer submitted');

    // Notify rider of new offer
    await notificationClient.notifyRiderNewOffer({
      riderId: negotiation.riderId,
      negotiationId,
      offer,
    });

    // Publish event
    await eventPublisher.publishOfferReceived({
      negotiationId,
      offer,
    });

    return offer;
  }

  /**
   * Rider accepts a driver's offer
   */
  async acceptOffer(
    negotiationId: string,
    offerId: string,
    riderId: string
  ): Promise<{ negotiation: Negotiation; offer: DriverOffer }> {
    const log = logger.child({ negotiationId, offerId, riderId });

    // Get negotiation
    const negotiation = await negotiationStore.get(negotiationId);
    if (!negotiation) {
      throw new Error('Negotiation not found');
    }

    if (negotiation.riderId !== riderId) {
      throw new Error('Not authorized to accept offers for this negotiation');
    }

    if (negotiation.status !== NegotiationStatus.OPEN) {
      throw new Error('Negotiation is no longer accepting offers');
    }

    // Get offer
    const offer = await offerStore.get(offerId);
    if (!offer) {
      throw new Error('Offer not found');
    }

    if (offer.negotiationId !== negotiationId) {
      throw new Error('Offer does not belong to this negotiation');
    }

    if (offer.status !== OfferStatus.PENDING) {
      throw new Error('Offer is no longer available');
    }

    // Update negotiation
    await negotiationStore.updateStatus(negotiationId, NegotiationStatus.ACCEPTED, {
      acceptedOfferId: offerId,
      acceptedDriverId: offer.driverId,
      acceptedFare: offer.offeredFare,
    });

    // Update accepted offer
    await offerStore.updateStatus(offerId, OfferStatus.ACCEPTED);

    // Reject all other offers
    const allOffers = await offerStore.getForNegotiation(negotiationId);
    for (const otherOffer of allOffers) {
      if (otherOffer.id !== offerId && otherOffer.status === OfferStatus.PENDING) {
        await offerStore.updateStatus(otherOffer.id, OfferStatus.REJECTED);
        // Notify rejected drivers
        await notificationClient.notifyDriverOfferRejected({
          driverId: otherOffer.driverId,
          negotiationId,
          reason: 'Rider accepted another offer',
        });
      }
    }

    log.info({ driverId: offer.driverId, acceptedFare: offer.offeredFare }, 'Offer accepted');

    // Notify accepted driver
    await notificationClient.notifyDriverOfferAccepted({
      driverId: offer.driverId,
      negotiationId,
      riderId,
      pickup: negotiation.pickup,
      dropoff: negotiation.dropoff,
      fare: offer.offeredFare,
    });

    // Publish event
    await eventPublisher.publishOfferAccepted({
      negotiationId,
      offerId,
      riderId,
      driverId: offer.driverId,
      acceptedFare: offer.offeredFare,
    });

    // Get updated data
    const updatedNegotiation = await negotiationStore.get(negotiationId);
    const updatedOffer = await offerStore.get(offerId);

    return {
      negotiation: updatedNegotiation!,
      offer: updatedOffer!,
    };
  }

  /**
   * Submit a counter-offer
   */
  async submitCounterOffer(
    negotiationId: string,
    offerId: string,
    userId: string,
    userType: 'rider' | 'driver',
    amount: number,
    message?: string
  ): Promise<CounterOffer> {
    const log = logger.child({ negotiationId, offerId, userId, userType });

    // Get negotiation
    const negotiation = await negotiationStore.get(negotiationId);
    if (!negotiation) {
      throw new Error('Negotiation not found');
    }

    if (negotiation.status !== NegotiationStatus.OPEN) {
      throw new Error('Negotiation is no longer accepting offers');
    }

    // Get offer
    const offer = await offerStore.get(offerId);
    if (!offer) {
      throw new Error('Offer not found');
    }

    if (offer.status !== OfferStatus.PENDING) {
      throw new Error('Offer is no longer available');
    }

    // Check counter-offer limit
    if (offer.counterOfferCount >= config.negotiation.maxCounterOffers) {
      throw new Error(`Maximum counter-offers (${config.negotiation.maxCounterOffers}) reached`);
    }

    // Validate user authorization
    if (userType === 'rider' && negotiation.riderId !== userId) {
      throw new Error('Not authorized to counter-offer on this negotiation');
    }
    if (userType === 'driver' && offer.driverId !== userId) {
      throw new Error('Not authorized to counter-offer on this offer');
    }

    // Create counter-offer record
    const counterOffer: CounterOffer = {
      id: uuidv4(),
      negotiationId,
      offerId,
      fromUserId: userId,
      fromUserType: userType,
      amount,
      message,
      createdAt: new Date(),
    };

    // Save counter-offer
    await counterOfferStore.save(counterOffer);

    // Update offer with new fare and increment counter
    await offerStore.updateFare(offerId, amount, offer.counterOfferCount + 1);

    log.info({ counterOfferId: counterOffer.id, amount }, 'Counter-offer submitted');

    // Notify the other party
    if (userType === 'rider') {
      await notificationClient.notifyDriverCounterOffer({
        driverId: offer.driverId,
        negotiationId,
        offerId,
        newAmount: amount,
        message,
      });
    } else {
      await notificationClient.notifyRiderCounterOffer({
        riderId: negotiation.riderId,
        negotiationId,
        offerId,
        driverName: offer.driverName,
        newAmount: amount,
        message,
      });
    }

    return counterOffer;
  }

  /**
   * Get negotiation with all offers
   */
  async getNegotiation(negotiationId: string): Promise<NegotiationWithOffers | null> {
    const negotiation = await negotiationStore.get(negotiationId);
    if (!negotiation) {
      return null;
    }

    const offers = await offerStore.getForNegotiation(negotiationId);
    const counterOffers = await counterOfferStore.getForNegotiation(negotiationId);

    // Sort offers by fare (ascending) and rating (descending)
    offers.sort((a, b) => {
      if (a.offeredFare !== b.offeredFare) {
        return a.offeredFare - b.offeredFare;
      }
      return b.driverRating - a.driverRating;
    });

    return {
      ...negotiation,
      offers,
      counterOffers,
    };
  }

  /**
   * Get rider's active negotiation
   */
  async getActiveNegotiation(riderId: string): Promise<NegotiationWithOffers | null> {
    const negotiation = await negotiationStore.getActiveForRider(riderId);
    if (!negotiation) {
      return null;
    }
    return this.getNegotiation(negotiation.id);
  }

  /**
   * Cancel a negotiation
   */
  async cancelNegotiation(negotiationId: string, riderId: string): Promise<void> {
    const log = logger.child({ negotiationId, riderId });

    const negotiation = await negotiationStore.get(negotiationId);
    if (!negotiation) {
      throw new Error('Negotiation not found');
    }

    if (negotiation.riderId !== riderId) {
      throw new Error('Not authorized to cancel this negotiation');
    }

    if (negotiation.status !== NegotiationStatus.OPEN) {
      throw new Error('Negotiation cannot be cancelled');
    }

    // Update status
    await negotiationStore.updateStatus(negotiationId, NegotiationStatus.CANCELLED);

    // Notify all drivers with pending offers
    const offers = await offerStore.getForNegotiation(negotiationId);
    for (const offer of offers) {
      if (offer.status === OfferStatus.PENDING) {
        await offerStore.updateStatus(offer.id, OfferStatus.REJECTED);
        await notificationClient.notifyDriverOfferRejected({
          driverId: offer.driverId,
          negotiationId,
          reason: 'Rider cancelled the negotiation',
        });
      }
    }

    log.info('Negotiation cancelled');
  }

  /**
   * Driver withdraws their offer
   */
  async withdrawOffer(offerId: string, driverId: string): Promise<void> {
    const log = logger.child({ offerId, driverId });

    const offer = await offerStore.get(offerId);
    if (!offer) {
      throw new Error('Offer not found');
    }

    if (offer.driverId !== driverId) {
      throw new Error('Not authorized to withdraw this offer');
    }

    if (offer.status !== OfferStatus.PENDING) {
      throw new Error('Offer cannot be withdrawn');
    }

    await offerStore.updateStatus(offerId, OfferStatus.WITHDRAWN);

    log.info('Offer withdrawn');
  }

  // ===========================================
  // ALGORITHM-BASED METHODS
  // ===========================================

  /**
   * Get scored and ranked offers for a negotiation
   */
  async getScoredOffers(negotiationId: string): Promise<{
    negotiation: Negotiation;
    scoredOffers: OfferScore[];
    bestOffer: DriverOffer | null;
  } | null> {
    const negotiation = await negotiationStore.get(negotiationId);
    if (!negotiation) {
      return null;
    }

    const offers = await offerStore.getForNegotiation(negotiationId);
    const pendingOffers = offers.filter((o) => o.status === OfferStatus.PENDING);

    const scoredOffers = negotiationAlgorithm.scoreOffers(negotiation, pendingOffers);
    const bestOffer = negotiationAlgorithm.getBestOffer(negotiation, pendingOffers);

    return {
      negotiation,
      scoredOffers,
      bestOffer,
    };
  }

  /**
   * Get counter-offer suggestion
   */
  async getCounterOfferSuggestion(
    negotiationId: string,
    offerId: string
  ): Promise<CounterOfferSuggestion | null> {
    const negotiation = await negotiationStore.get(negotiationId);
    if (!negotiation) {
      throw new Error('Negotiation not found');
    }

    const offer = await offerStore.get(offerId);
    if (!offer) {
      throw new Error('Offer not found');
    }

    // Get previous counter-offers
    const counterOffers = await counterOfferStore.getForOffer(offerId);
    const previousAmounts = counterOffers.map((co) => co.amount);

    return negotiationAlgorithm.suggestCounterOffer(negotiation, offer, previousAmounts);
  }

  /**
   * Get market analysis for a route
   */
  async getMarketAnalysis(
    pickup: { lat: number; lng: number },
    dropoff: { lat: number; lng: number },
    vehicleType: VehicleType
  ): Promise<MarketAnalysis> {
    // In production, fetch historical data from database
    // For now, using simulated data
    const historicalData = {
      recentFares: this.generateHistoricalFares(vehicleType),
      avgCompletionTime: 180, // 3 minutes
      avgOffersPerNegotiation: 4.2,
    };

    return negotiationAlgorithm.analyzeMarket(
      pickup,
      dropoff,
      vehicleType,
      historicalData
    );
  }

  /**
   * Get negotiation insights for a rider
   */
  async getNegotiationInsights(negotiationId: string): Promise<NegotiationInsight | null> {
    const negotiation = await negotiationStore.get(negotiationId);
    if (!negotiation) {
      return null;
    }

    const offers = await offerStore.getForNegotiation(negotiationId);
    const pendingOffers = offers.filter((o) => o.status === OfferStatus.PENDING);

    const marketAnalysis = await this.getMarketAnalysis(
      negotiation.pickup,
      negotiation.dropoff,
      negotiation.vehicleType
    );

    return negotiationAlgorithm.generateInsights(negotiation, pendingOffers, marketAnalysis);
  }

  /**
   * Auto-accept or auto-counter based on configuration
   */
  async processAutoNegotiation(
    negotiationId: string,
    offerId: string,
    autoConfig: AutoNegotiationConfig
  ): Promise<{
    action: 'accepted' | 'countered' | 'none';
    reason: string;
    counterAmount?: number;
  }> {
    const negotiation = await negotiationStore.get(negotiationId);
    if (!negotiation || negotiation.status !== NegotiationStatus.OPEN) {
      return { action: 'none', reason: 'Negotiation not available' };
    }

    const offer = await offerStore.get(offerId);
    if (!offer || offer.status !== OfferStatus.PENDING) {
      return { action: 'none', reason: 'Offer not available' };
    }

    // Check if should auto-accept
    const acceptResult = negotiationAlgorithm.shouldAutoAccept(offer, negotiation, autoConfig);
    if (acceptResult.accept) {
      await this.acceptOffer(negotiationId, offerId, negotiation.riderId);
      return { action: 'accepted', reason: acceptResult.reason };
    }

    // Check if should auto-counter
    const counterResult = negotiationAlgorithm.calculateAutoCounterOffer(
      offer,
      negotiation,
      autoConfig,
      offer.counterOfferCount
    );

    if (counterResult.shouldCounter) {
      await this.submitCounterOffer(
        negotiationId,
        offerId,
        negotiation.riderId,
        'rider',
        counterResult.amount,
        'Auto-generated counter-offer'
      );
      return {
        action: 'countered',
        reason: counterResult.reason,
        counterAmount: counterResult.amount,
      };
    }

    return { action: 'none', reason: counterResult.reason };
  }

  /**
   * Get best offer with recommendation
   */
  async getBestOfferRecommendation(negotiationId: string): Promise<{
    offer: DriverOffer | null;
    score: OfferScore | null;
    shouldAccept: boolean;
    reasons: string[];
  }> {
    const result = await this.getScoredOffers(negotiationId);
    if (!result || result.scoredOffers.length === 0) {
      return {
        offer: null,
        score: null,
        shouldAccept: false,
        reasons: ['No offers available'],
      };
    }

    const bestScore = result.scoredOffers[0];
    const bestOffer = result.bestOffer;

    const shouldAccept =
      bestScore.recommendation === 'highly_recommended' ||
      (bestScore.recommendation === 'recommended' && bestScore.priceScore >= 0.7);

    const reasons = [...bestScore.reasons];
    if (shouldAccept) {
      reasons.push('We recommend accepting this offer');
    } else if (result.scoredOffers.length > 1) {
      reasons.push('Consider waiting for more offers or counter-negotiating');
    }

    return {
      offer: bestOffer,
      score: bestScore,
      shouldAccept,
      reasons,
    };
  }

  /**
   * Generate simulated historical fares for market analysis
   */
  private generateHistoricalFares(vehicleType: VehicleType): number[] {
    const baseFares: Record<VehicleType, number> = {
      [VehicleType.ECONOMY]: 1500,
      [VehicleType.COMFORT]: 2200,
      [VehicleType.PREMIUM]: 3500,
      [VehicleType.XL]: 3000,
      [VehicleType.BIKE]: 800,
    };

    const base = baseFares[vehicleType] || 2000;
    const fares: number[] = [];

    // Generate 20 historical fares with some variance
    for (let i = 0; i < 20; i++) {
      const variance = (Math.random() - 0.5) * 0.4; // ±20%
      fares.push(Math.round(base * (1 + variance)));
    }

    return fares;
  }

  /**
   * Process expired negotiations and offers
   */
  async processExpired(): Promise<void> {
    // Process expired negotiations
    const expiredNegotiations = await negotiationStore.getExpired();
    for (const negotiationId of expiredNegotiations) {
      const negotiation = await negotiationStore.get(negotiationId);
      if (negotiation && negotiation.status === NegotiationStatus.OPEN) {
        await negotiationStore.updateStatus(negotiationId, NegotiationStatus.EXPIRED);

        // Notify rider
        await notificationClient.notifyRiderNegotiationExpired({
          riderId: negotiation.riderId,
          negotiationId,
        });

        // Publish event
        await eventPublisher.publishNegotiationExpired({
          negotiationId,
          riderId: negotiation.riderId,
          reason: 'No acceptable offers within time limit',
        });

        logger.info({ negotiationId }, 'Negotiation expired');
      }
    }

    // Process expired offers
    const expiredOffers = await offerStore.getExpired();
    for (const offerId of expiredOffers) {
      const offer = await offerStore.get(offerId);
      if (offer && offer.status === OfferStatus.PENDING) {
        await offerStore.updateStatus(offerId, OfferStatus.EXPIRED);
        await offerStore.removeFromExpiry(offerId);

        // Notify driver
        await notificationClient.notifyDriverOfferExpired({
          driverId: offer.driverId,
          negotiationId: offer.negotiationId,
          offerId,
        });

        logger.info({ offerId }, 'Offer expired');
      }
    }
  }

  // ===========================================
  // PRIVATE HELPERS
  // ===========================================

  /**
   * Broadcast negotiation to nearby drivers
   */
  private async broadcastToDrivers(negotiation: Negotiation): Promise<void> {
    try {
      // Find available drivers
      const matchResult = await matchingClient.findDrivers({
        pickup: negotiation.pickup,
        vehicleType: negotiation.vehicleType,
        maxDistance: config.negotiation.driverSearchRadius,
        maxDrivers: config.negotiation.maxDriversToNotify,
      });

      if (!matchResult.drivers || matchResult.drivers.length === 0) {
        logger.warn({ negotiationId: negotiation.id }, 'No drivers available to broadcast');
        return;
      }

      // Send notification to each driver
      for (const driver of matchResult.drivers) {
        await notificationClient.notifyDriverNegotiationAvailable({
          driverId: driver.driverId,
          negotiationId: negotiation.id,
          pickup: negotiation.pickup,
          dropoff: negotiation.dropoff,
          proposedFare: negotiation.proposedFare,
          suggestedMinFare: negotiation.suggestedMinFare,
          suggestedMaxFare: negotiation.suggestedMaxFare,
          currency: negotiation.currency,
          vehicleType: negotiation.vehicleType,
          eta: driver.eta,
          expiresAt: negotiation.expiresAt,
        });
      }

      logger.info(
        { negotiationId: negotiation.id, driverCount: matchResult.drivers.length },
        'Negotiation broadcasted to drivers'
      );
    } catch (error) {
      logger.error({ error, negotiationId: negotiation.id }, 'Failed to broadcast to drivers');
    }
  }

  private getDemandLevel(surgeMultiplier: number): 'low' | 'normal' | 'high' | 'very_high' {
    if (surgeMultiplier <= 1.0) return 'low';
    if (surgeMultiplier <= 1.2) return 'normal';
    if (surgeMultiplier <= 1.5) return 'high';
    return 'very_high';
  }

  private async calculateETA(from: { lat: number; lng: number }, to: { lat: number; lng: number }): Promise<number> {
    // Simple distance-based ETA calculation
    // In production, use a proper routing service
    const distance = this.calculateDistance(from, to);
    const averageSpeed = 30; // km/h in urban areas
    const etaMinutes = (distance / 1000 / averageSpeed) * 60;
    return Math.ceil(etaMinutes * 60); // Return seconds
  }

  private calculateDistance(from: { lat: number; lng: number }, to: { lat: number; lng: number }): number {
    // Haversine formula
    const R = 6371000; // Earth's radius in meters
    const dLat = this.toRad(to.lat - from.lat);
    const dLon = this.toRad(to.lng - from.lng);
    const lat1 = this.toRad(from.lat);
    const lat2 = this.toRad(to.lat);

    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.sin(dLon / 2) * Math.sin(dLon / 2) * Math.cos(lat1) * Math.cos(lat2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  private toRad(value: number): number {
    return (value * Math.PI) / 180;
  }
}

export const negotiationService = new NegotiationService();
