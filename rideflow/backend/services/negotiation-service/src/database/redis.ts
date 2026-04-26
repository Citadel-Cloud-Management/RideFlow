import Redis from 'ioredis';
import { config } from '../config/index';
import { logger } from '../config/logger';
import {
  Negotiation,
  DriverOffer,
  CounterOffer,
  NegotiationStatus,
  OfferStatus,
} from '../types/index';

// ===========================================
// REDIS CLIENT
// ===========================================
export const redis = new Redis({
  host: config.redis.host,
  port: config.redis.port,
  password: config.redis.password,
  retryStrategy: (times) => {
    const delay = Math.min(times * 50, 2000);
    return delay;
  },
});

redis.on('connect', () => {
  logger.info('Connected to Redis');
});

redis.on('error', (err) => {
  logger.error({ err }, 'Redis connection error');
});

// ===========================================
// KEYS
// ===========================================
const KEYS = {
  negotiation: (id: string) => `negotiation:${id}`,
  riderActiveNegotiation: (riderId: string) => `rider:${riderId}:active_negotiation`,
  negotiationOffers: (negotiationId: string) => `negotiation:${negotiationId}:offers`,
  offer: (id: string) => `offer:${id}`,
  driverActiveOffers: (driverId: string) => `driver:${driverId}:active_offers`,
  counterOffers: (negotiationId: string) => `negotiation:${negotiationId}:counter_offers`,
  negotiationExpiry: 'negotiation:expiry',
  offerExpiry: 'offer:expiry',
};

// ===========================================
// NEGOTIATION STORAGE
// ===========================================
export const negotiationStore = {
  /**
   * Save a negotiation
   */
  async save(negotiation: Negotiation): Promise<void> {
    const key = KEYS.negotiation(negotiation.id);
    const expirySeconds = Math.ceil((negotiation.expiresAt.getTime() - Date.now()) / 1000) + 60; // Extra 60s buffer

    await redis
      .pipeline()
      .hset(key, {
        ...negotiation,
        pickup: JSON.stringify(negotiation.pickup),
        dropoff: JSON.stringify(negotiation.dropoff),
        expiresAt: negotiation.expiresAt.toISOString(),
        createdAt: negotiation.createdAt.toISOString(),
        updatedAt: negotiation.updatedAt.toISOString(),
      })
      .expire(key, expirySeconds)
      .set(KEYS.riderActiveNegotiation(negotiation.riderId), negotiation.id, 'EX', expirySeconds)
      .zadd(KEYS.negotiationExpiry, negotiation.expiresAt.getTime(), negotiation.id)
      .exec();
  },

  /**
   * Get a negotiation by ID
   */
  async get(id: string): Promise<Negotiation | null> {
    const data = await redis.hgetall(KEYS.negotiation(id));
    if (!data || Object.keys(data).length === 0) {
      return null;
    }

    return {
      ...data,
      proposedFare: parseFloat(data.proposedFare),
      suggestedMinFare: parseFloat(data.suggestedMinFare),
      suggestedMaxFare: parseFloat(data.suggestedMaxFare),
      acceptedFare: data.acceptedFare ? parseFloat(data.acceptedFare) : undefined,
      pickup: JSON.parse(data.pickup),
      dropoff: JSON.parse(data.dropoff),
      expiresAt: new Date(data.expiresAt),
      createdAt: new Date(data.createdAt),
      updatedAt: new Date(data.updatedAt),
    } as Negotiation;
  },

  /**
   * Get rider's active negotiation
   */
  async getActiveForRider(riderId: string): Promise<Negotiation | null> {
    const negotiationId = await redis.get(KEYS.riderActiveNegotiation(riderId));
    if (!negotiationId) {
      return null;
    }
    return this.get(negotiationId);
  },

  /**
   * Update negotiation status
   */
  async updateStatus(
    id: string,
    status: NegotiationStatus,
    updates?: Partial<Negotiation>
  ): Promise<void> {
    const key = KEYS.negotiation(id);
    const updateData: Record<string, string> = {
      status,
      updatedAt: new Date().toISOString(),
    };

    if (updates) {
      if (updates.acceptedOfferId) updateData.acceptedOfferId = updates.acceptedOfferId;
      if (updates.acceptedDriverId) updateData.acceptedDriverId = updates.acceptedDriverId;
      if (updates.acceptedFare !== undefined) updateData.acceptedFare = String(updates.acceptedFare);
    }

    await redis.hset(key, updateData);
  },

  /**
   * Delete negotiation and associated data
   */
  async delete(id: string, riderId: string): Promise<void> {
    await redis
      .pipeline()
      .del(KEYS.negotiation(id))
      .del(KEYS.riderActiveNegotiation(riderId))
      .del(KEYS.negotiationOffers(id))
      .del(KEYS.counterOffers(id))
      .zrem(KEYS.negotiationExpiry, id)
      .exec();
  },

  /**
   * Get expired negotiations
   */
  async getExpired(): Promise<string[]> {
    const now = Date.now();
    return redis.zrangebyscore(KEYS.negotiationExpiry, 0, now);
  },
};

// ===========================================
// OFFER STORAGE
// ===========================================
export const offerStore = {
  /**
   * Save a driver offer
   */
  async save(offer: DriverOffer): Promise<void> {
    const key = KEYS.offer(offer.id);
    const negotiationOffersKey = KEYS.negotiationOffers(offer.negotiationId);
    const driverOffersKey = KEYS.driverActiveOffers(offer.driverId);
    const expirySeconds = Math.ceil((offer.expiresAt.getTime() - Date.now()) / 1000) + 60;

    await redis
      .pipeline()
      .hset(key, {
        ...offer,
        offeredFare: String(offer.offeredFare),
        eta: String(offer.eta),
        distance: String(offer.distance),
        driverRating: String(offer.driverRating),
        driverTotalRides: String(offer.driverTotalRides),
        counterOfferCount: String(offer.counterOfferCount),
        createdAt: offer.createdAt.toISOString(),
        expiresAt: offer.expiresAt.toISOString(),
      })
      .expire(key, expirySeconds)
      .sadd(negotiationOffersKey, offer.id)
      .expire(negotiationOffersKey, expirySeconds)
      .sadd(driverOffersKey, offer.id)
      .expire(driverOffersKey, expirySeconds)
      .zadd(KEYS.offerExpiry, offer.expiresAt.getTime(), offer.id)
      .exec();
  },

  /**
   * Get an offer by ID
   */
  async get(id: string): Promise<DriverOffer | null> {
    const data = await redis.hgetall(KEYS.offer(id));
    if (!data || Object.keys(data).length === 0) {
      return null;
    }

    return {
      ...data,
      offeredFare: parseFloat(data.offeredFare),
      eta: parseInt(data.eta, 10),
      distance: parseFloat(data.distance),
      driverRating: parseFloat(data.driverRating),
      driverTotalRides: parseInt(data.driverTotalRides, 10),
      counterOfferCount: parseInt(data.counterOfferCount, 10),
      createdAt: new Date(data.createdAt),
      expiresAt: new Date(data.expiresAt),
    } as DriverOffer;
  },

  /**
   * Get all offers for a negotiation
   */
  async getForNegotiation(negotiationId: string): Promise<DriverOffer[]> {
    const offerIds = await redis.smembers(KEYS.negotiationOffers(negotiationId));
    if (offerIds.length === 0) {
      return [];
    }

    const offers = await Promise.all(offerIds.map((id) => this.get(id)));
    return offers.filter((offer): offer is DriverOffer => offer !== null);
  },

  /**
   * Check if driver has active offer for negotiation
   */
  async driverHasOffer(driverId: string, negotiationId: string): Promise<boolean> {
    const offerIds = await redis.smembers(KEYS.driverActiveOffers(driverId));
    for (const offerId of offerIds) {
      const offer = await this.get(offerId);
      if (offer && offer.negotiationId === negotiationId && offer.status === OfferStatus.PENDING) {
        return true;
      }
    }
    return false;
  },

  /**
   * Update offer status
   */
  async updateStatus(id: string, status: OfferStatus): Promise<void> {
    await redis.hset(KEYS.offer(id), {
      status,
      updatedAt: new Date().toISOString(),
    });
  },

  /**
   * Update offer fare (for counter-offers)
   */
  async updateFare(id: string, newFare: number, counterOfferCount: number): Promise<void> {
    await redis.hset(KEYS.offer(id), {
      offeredFare: String(newFare),
      counterOfferCount: String(counterOfferCount),
      updatedAt: new Date().toISOString(),
    });
  },

  /**
   * Get expired offers
   */
  async getExpired(): Promise<string[]> {
    const now = Date.now();
    return redis.zrangebyscore(KEYS.offerExpiry, 0, now);
  },

  /**
   * Remove offer from expiry tracking
   */
  async removeFromExpiry(id: string): Promise<void> {
    await redis.zrem(KEYS.offerExpiry, id);
  },
};

// ===========================================
// COUNTER OFFER STORAGE
// ===========================================
export const counterOfferStore = {
  /**
   * Save a counter-offer
   */
  async save(counterOffer: CounterOffer): Promise<void> {
    const key = KEYS.counterOffers(counterOffer.negotiationId);
    await redis.rpush(key, JSON.stringify(counterOffer));
  },

  /**
   * Get counter-offers for a negotiation
   */
  async getForNegotiation(negotiationId: string): Promise<CounterOffer[]> {
    const data = await redis.lrange(KEYS.counterOffers(negotiationId), 0, -1);
    return data.map((item) => {
      const parsed = JSON.parse(item);
      return {
        ...parsed,
        createdAt: new Date(parsed.createdAt),
      };
    });
  },

  /**
   * Count counter-offers for a specific offer
   */
  async countForOffer(negotiationId: string, offerId: string): Promise<number> {
    const counterOffers = await this.getForNegotiation(negotiationId);
    return counterOffers.filter((co) => co.offerId === offerId).length;
  },

  /**
   * Get counter-offers for a specific offer by offerId
   */
  async getForOffer(offerId: string): Promise<CounterOffer[]> {
    const offerData = await redis.hgetall(KEYS.offer(offerId));
    if (!offerData || !offerData.negotiationId) {
      return [];
    }
    const counterOffers = await this.getForNegotiation(offerData.negotiationId);
    return counterOffers.filter((co: CounterOffer) => co.offerId === offerId);
  },
};
