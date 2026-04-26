import axios from 'axios';
import { config } from '../../config/index';
import { logger } from '../../config/logger';
import { DriverOffer, Location, VehicleType } from '../../types/index';

const client = axios.create({
  baseURL: config.services.notification,
  timeout: 5000,
});

export const notificationClient = {
  /**
   * Notify rider of a new driver offer
   */
  async notifyRiderNewOffer(params: {
    riderId: string;
    negotiationId: string;
    offer: DriverOffer;
  }): Promise<void> {
    try {
      await client.post('/api/v1/notifications/push', {
        userId: params.riderId,
        title: 'New Offer Received',
        body: `${params.offer.driverName} offered ₦${params.offer.offeredFare.toLocaleString()} (ETA: ${Math.ceil(params.offer.eta / 60)} min)`,
        data: {
          type: 'negotiation_offer',
          negotiationId: params.negotiationId,
          offerId: params.offer.id,
          driverName: params.offer.driverName,
          offeredFare: params.offer.offeredFare,
          eta: params.offer.eta,
          rating: params.offer.driverRating,
        },
        priority: 'high',
      });
    } catch (error) {
      logger.error({ error }, 'Failed to notify rider of new offer');
    }
  },

  /**
   * Notify rider of counter-offer from driver
   */
  async notifyRiderCounterOffer(params: {
    riderId: string;
    negotiationId: string;
    offerId: string;
    driverName: string;
    newAmount: number;
    message?: string;
  }): Promise<void> {
    try {
      await client.post('/api/v1/notifications/push', {
        userId: params.riderId,
        title: 'Counter-Offer Received',
        body: `${params.driverName} countered with ₦${params.newAmount.toLocaleString()}`,
        data: {
          type: 'counter_offer',
          negotiationId: params.negotiationId,
          offerId: params.offerId,
          newAmount: params.newAmount,
          message: params.message,
        },
        priority: 'high',
      });
    } catch (error) {
      logger.error({ error }, 'Failed to notify rider of counter-offer');
    }
  },

  /**
   * Notify rider that negotiation expired
   */
  async notifyRiderNegotiationExpired(params: {
    riderId: string;
    negotiationId: string;
  }): Promise<void> {
    try {
      await client.post('/api/v1/notifications/push', {
        userId: params.riderId,
        title: 'Negotiation Expired',
        body: 'Your fare negotiation has expired. Try again with a different price.',
        data: {
          type: 'negotiation_expired',
          negotiationId: params.negotiationId,
        },
        priority: 'normal',
      });
    } catch (error) {
      logger.error({ error }, 'Failed to notify rider of expiry');
    }
  },

  /**
   * Notify driver about available negotiation
   */
  async notifyDriverNegotiationAvailable(params: {
    driverId: string;
    negotiationId: string;
    pickup: Location;
    dropoff: Location;
    proposedFare: number;
    suggestedMinFare: number;
    suggestedMaxFare: number;
    currency: string;
    vehicleType: VehicleType;
    eta: number;
    expiresAt: Date;
  }): Promise<void> {
    try {
      await client.post('/api/v1/notifications/push', {
        userId: params.driverId,
        title: 'Ride Request',
        body: `Rider offers ₦${params.proposedFare.toLocaleString()} • ${Math.ceil(params.eta / 60)} min away`,
        data: {
          type: 'negotiation_available',
          negotiationId: params.negotiationId,
          pickup: params.pickup,
          dropoff: params.dropoff,
          proposedFare: params.proposedFare,
          suggestedMinFare: params.suggestedMinFare,
          suggestedMaxFare: params.suggestedMaxFare,
          currency: params.currency,
          vehicleType: params.vehicleType,
          eta: params.eta,
          expiresAt: params.expiresAt.toISOString(),
        },
        priority: 'high',
      });
    } catch (error) {
      logger.error({ error }, 'Failed to notify driver of negotiation');
    }
  },

  /**
   * Notify driver that their offer was accepted
   */
  async notifyDriverOfferAccepted(params: {
    driverId: string;
    negotiationId: string;
    riderId: string;
    pickup: Location;
    dropoff: Location;
    fare: number;
  }): Promise<void> {
    try {
      await client.post('/api/v1/notifications/push', {
        userId: params.driverId,
        title: 'Offer Accepted! 🎉',
        body: `Your ₦${params.fare.toLocaleString()} offer was accepted. Navigate to pickup.`,
        data: {
          type: 'offer_accepted',
          negotiationId: params.negotiationId,
          riderId: params.riderId,
          pickup: params.pickup,
          dropoff: params.dropoff,
          fare: params.fare,
        },
        priority: 'high',
      });
    } catch (error) {
      logger.error({ error }, 'Failed to notify driver of acceptance');
    }
  },

  /**
   * Notify driver that their offer was rejected
   */
  async notifyDriverOfferRejected(params: {
    driverId: string;
    negotiationId: string;
    reason: string;
  }): Promise<void> {
    try {
      await client.post('/api/v1/notifications/push', {
        userId: params.driverId,
        title: 'Offer Not Selected',
        body: params.reason,
        data: {
          type: 'offer_rejected',
          negotiationId: params.negotiationId,
        },
        priority: 'normal',
      });
    } catch (error) {
      logger.error({ error }, 'Failed to notify driver of rejection');
    }
  },

  /**
   * Notify driver that their offer expired
   */
  async notifyDriverOfferExpired(params: {
    driverId: string;
    negotiationId: string;
    offerId: string;
  }): Promise<void> {
    try {
      await client.post('/api/v1/notifications/push', {
        userId: params.driverId,
        title: 'Offer Expired',
        body: 'Your offer has expired. The rider did not respond in time.',
        data: {
          type: 'offer_expired',
          negotiationId: params.negotiationId,
          offerId: params.offerId,
        },
        priority: 'normal',
      });
    } catch (error) {
      logger.error({ error }, 'Failed to notify driver of expiry');
    }
  },

  /**
   * Notify driver of counter-offer from rider
   */
  async notifyDriverCounterOffer(params: {
    driverId: string;
    negotiationId: string;
    offerId: string;
    newAmount: number;
    message?: string;
  }): Promise<void> {
    try {
      await client.post('/api/v1/notifications/push', {
        userId: params.driverId,
        title: 'Counter-Offer',
        body: `Rider countered with ₦${params.newAmount.toLocaleString()}`,
        data: {
          type: 'counter_offer',
          negotiationId: params.negotiationId,
          offerId: params.offerId,
          newAmount: params.newAmount,
          message: params.message,
        },
        priority: 'high',
      });
    } catch (error) {
      logger.error({ error }, 'Failed to notify driver of counter-offer');
    }
  },
};
