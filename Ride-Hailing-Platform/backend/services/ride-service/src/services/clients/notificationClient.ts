import axios from 'axios';
import { config } from '../../config/index';
import { logger } from '../../config/logger';
import { Ride, Driver, Location } from '../../types/index';

const client = axios.create({
  baseURL: config.services.notification,
  timeout: 5000,
});

// ===========================================
// NOTIFICATION SERVICE CLIENT
// ===========================================
export const notificationClient = {
  /**
   * Send push notification to a user
   */
  async sendPushNotification(params: {
    userId: string;
    title: string;
    body: string;
    data?: Record<string, any>;
    priority?: 'high' | 'normal';
  }): Promise<void> {
    try {
      await client.post('/api/v1/notifications/push', {
        userId: params.userId,
        title: params.title,
        body: params.body,
        data: params.data || {},
        priority: params.priority || 'high',
      });
    } catch (error) {
      logger.error({ error, userId: params.userId }, 'Failed to send push notification');
    }
  },

  /**
   * Send SMS notification
   */
  async sendSMS(params: {
    phone: string;
    message: string;
    type?: 'transactional' | 'promotional';
  }): Promise<void> {
    try {
      await client.post('/api/v1/notifications/sms', {
        phone: params.phone,
        message: params.message,
        type: params.type || 'transactional',
      });
    } catch (error) {
      logger.error({ error, phone: params.phone }, 'Failed to send SMS');
    }
  },

  /**
   * Send email notification
   */
  async sendEmail(params: {
    email: string;
    subject: string;
    template: string;
    data: Record<string, any>;
  }): Promise<void> {
    try {
      await client.post('/api/v1/notifications/email', params);
    } catch (error) {
      logger.error({ error, email: params.email }, 'Failed to send email');
    }
  },

  // ===========================================
  // RIDE-SPECIFIC NOTIFICATIONS
  // ===========================================

  /**
   * Notify rider that a driver has been assigned
   */
  async notifyRiderDriverAssigned(params: {
    riderId: string;
    rideId: string;
    driver: {
      id: string;
      firstName: string;
      lastName: string;
      phone: string;
      avatar?: string;
      rating: number;
      vehicle: {
        make: string;
        model: string;
        year?: number;
        color: string;
        licensePlate: string;
      };
    };
    eta?: number;
  }): Promise<void> {
    const etaMinutes = params.eta ? Math.ceil(params.eta / 60) : 0;

    // Push notification
    await this.sendPushNotification({
      userId: params.riderId,
      title: 'Driver Assigned',
      body: `${params.driver.firstName} is on the way! ETA: ${etaMinutes} min`,
      data: {
        type: 'driver_assigned',
        rideId: params.rideId,
        driverId: params.driver.id,
        eta: params.eta,
      },
      priority: 'high',
    });
  },

  /**
   * Notify rider that driver has arrived
   */
  async notifyRiderDriverArrived(params: {
    riderId: string;
    rideId: string;
  }): Promise<void> {
    await this.sendPushNotification({
      userId: params.riderId,
      title: 'Driver Arrived',
      body: 'Your driver has arrived at your pickup location',
      data: {
        type: 'driver_arrived',
        rideId: params.rideId,
      },
      priority: 'high',
    });
  },

  /**
   * Notify rider that ride has started
   */
  async notifyRiderRideStarted(params: {
    riderId: string;
    rideId: string;
  }): Promise<void> {
    await this.sendPushNotification({
      userId: params.riderId,
      title: 'Ride Started',
      body: 'Your ride has begun. Enjoy your trip!',
      data: {
        type: 'ride_started',
        rideId: params.rideId,
      },
      priority: 'normal',
    });
  },

  /**
   * Notify rider that ride has been completed
   */
  async notifyRiderRideCompleted(params: {
    riderId: string;
    rideId: string;
    fare: number;
    distance: number;
    duration: number;
  }): Promise<void> {
    await this.sendPushNotification({
      userId: params.riderId,
      title: 'Ride Completed',
      body: `Your ride has ended. Total: ₦${params.fare.toLocaleString()}`,
      data: {
        type: 'ride_completed',
        rideId: params.rideId,
        fare: params.fare,
        distance: params.distance,
        duration: params.duration,
      },
      priority: 'normal',
    });
  },

  /**
   * Notify rider that ride has been cancelled
   */
  async notifyRiderRideCancelled(params: {
    riderId: string;
    rideId: string;
    reason?: string;
  }): Promise<void> {
    await this.sendPushNotification({
      userId: params.riderId,
      title: 'Ride Cancelled',
      body: params.reason || 'Your ride has been cancelled.',
      data: {
        type: 'ride_cancelled',
        rideId: params.rideId,
        reason: params.reason,
      },
      priority: 'high',
    });
  },

  /**
   * Send ride request to driver
   */
  async sendRideRequestToDriver(params: {
    driverId: string;
    rideId: string;
    pickup: Location;
    dropoff: Location;
    estimatedFare: number;
    eta: number;
  }): Promise<void> {
    await this.sendPushNotification({
      userId: params.driverId,
      title: 'New Ride Request',
      body: `Estimated fare: ₦${params.estimatedFare.toLocaleString()}`,
      data: {
        type: 'ride_request',
        rideId: params.rideId,
        pickup: params.pickup,
        dropoff: params.dropoff,
        estimatedFare: params.estimatedFare,
        eta: params.eta,
      },
      priority: 'high',
    });
  },

  /**
   * Notify driver of ride acceptance confirmation
   */
  async notifyDriverRideConfirmed(params: {
    driverId: string;
    ride: Ride;
  }): Promise<void> {
    await this.sendPushNotification({
      userId: params.driverId,
      title: 'Ride Confirmed',
      body: `Navigate to pickup: ${params.ride.pickupAddress}`,
      data: {
        type: 'ride_confirmed',
        rideId: params.ride.id,
        pickup: params.ride.pickup,
        pickupAddress: params.ride.pickupAddress,
      },
      priority: 'high',
    });
  },

  /**
   * Notify driver that rider is waiting
   */
  async notifyDriverRiderWaiting(params: {
    driverId: string;
    ride: Ride;
    waitingMinutes: number;
  }): Promise<void> {
    await this.sendPushNotification({
      userId: params.driverId,
      title: 'Rider Waiting',
      body: `Your rider has been waiting for ${params.waitingMinutes} minutes`,
      data: {
        type: 'rider_waiting',
        rideId: params.ride.id,
        waitingMinutes: params.waitingMinutes,
      },
      priority: 'high',
    });
  },

  /**
   * Notify driver of ride cancellation
   */
  async notifyDriverRideCancelled(params: {
    driverId: string;
    rideId: string;
    reason?: string;
  }): Promise<void> {
    await this.sendPushNotification({
      userId: params.driverId,
      title: 'Ride Cancelled',
      body: params.reason || 'The ride has been cancelled by the rider.',
      data: {
        type: 'ride_cancelled',
        rideId: params.rideId,
        reason: params.reason,
      },
      priority: 'high',
    });
  },

  /**
   * Send notification to rider when no drivers available
   */
  async sendRiderNoDrivers(params: {
    riderId: string;
    rideId: string;
  }): Promise<void> {
    await this.sendPushNotification({
      userId: params.riderId,
      title: 'No Drivers Available',
      body: 'Sorry, no drivers are available right now. Please try again later.',
      data: {
        type: 'no_drivers',
        rideId: params.rideId,
      },
      priority: 'high',
    });
  },

  /**
   * Notify driver of ride completion and earnings
   */
  async notifyDriverRideCompleted(params: {
    driverId: string;
    ride: Ride;
    earnings: number;
    tip?: number;
  }): Promise<void> {
    let body = `Ride completed! You earned ₦${params.earnings.toLocaleString()}`;
    if (params.tip) {
      body += ` + ₦${params.tip.toLocaleString()} tip`;
    }

    await this.sendPushNotification({
      userId: params.driverId,
      title: 'Ride Completed',
      body,
      data: {
        type: 'ride_completed',
        rideId: params.ride.id,
        earnings: params.earnings,
        tip: params.tip,
      },
      priority: 'normal',
    });
  },

  /**
   * Send promo code notification
   */
  async sendPromoNotification(params: {
    userId: string;
    promoCode: string;
    discount: string;
    expiresAt: Date;
  }): Promise<void> {
    await this.sendPushNotification({
      userId: params.userId,
      title: 'Special Offer! 🎉',
      body: `Use code ${params.promoCode} for ${params.discount} off your next ride!`,
      data: {
        type: 'promo',
        promoCode: params.promoCode,
        discount: params.discount,
        expiresAt: params.expiresAt.toISOString(),
      },
      priority: 'normal',
    });
  },

  /**
   * Send safety alert
   */
  async sendSafetyAlert(params: {
    userId: string;
    userPhone: string;
    message: string;
    rideId: string;
    location: Location;
  }): Promise<void> {
    await this.sendPushNotification({
      userId: params.userId,
      title: '⚠️ Safety Alert',
      body: params.message,
      data: {
        type: 'safety_alert',
        rideId: params.rideId,
        location: params.location,
      },
      priority: 'high',
    });

    await this.sendSMS({
      phone: params.userPhone,
      message: `RideFlow Safety Alert: ${params.message}. Ride ID: ${params.rideId}`,
    });
  },
};
