import { prisma } from '../index';
import {
  Ride,
  RideStatus,
  VehicleType,
  Location,
  PaymentMethod,
  CancellationReason
} from '../../types/index';
import { logger } from '../../config/logger';

// ===========================================
// RIDE REPOSITORY
// ===========================================
export class RideRepository {

  async create(data: {
    riderId: string;
    pickup: Location;
    dropoff: Location;
    vehicleType: VehicleType;
    estimatedFare: number;
    currency: string;
    surgeMultiplier: number;
    paymentMethod: PaymentMethod;
    paymentMethodId?: string;
    scheduledAt?: Date;
    promoCode?: string;
    notes?: string;
  }): Promise<Ride> {
    const ride = await prisma.trip.create({
      data: {
        rider_id: data.riderId,
        status: RideStatus.PENDING,
        vehicle_type: data.vehicleType,
        pickup_location: {
          type: 'Point',
          coordinates: [data.pickup.lng, data.pickup.lat],
        },
        pickup_address: data.pickup.address,
        dropoff_location: {
          type: 'Point',
          coordinates: [data.dropoff.lng, data.dropoff.lat],
        },
        dropoff_address: data.dropoff.address,
        estimated_fare: data.estimatedFare,
        currency: data.currency,
        surge_multiplier: data.surgeMultiplier,
        payment_method: data.paymentMethod,
        payment_method_id: data.paymentMethodId,
        scheduled_at: data.scheduledAt,
        promo_code: data.promoCode,
        notes: data.notes,
      },
    });

    return this.mapToRide(ride);
  }

  async findById(id: string): Promise<Ride | null> {
    const ride = await prisma.trip.findUnique({
      where: { id },
    });

    return ride ? this.mapToRide(ride) : null;
  }

  async findByRiderId(riderId: string, options?: {
    status?: RideStatus[];
    limit?: number;
    offset?: number;
  }): Promise<Ride[]> {
    const rides = await prisma.trip.findMany({
      where: {
        rider_id: riderId,
        ...(options?.status && { status: { in: options.status } }),
      },
      orderBy: { created_at: 'desc' },
      take: options?.limit || 20,
      skip: options?.offset || 0,
    });

    return rides.map(this.mapToRide);
  }

  async findActiveByRiderId(riderId: string): Promise<Ride | null> {
    const ride = await prisma.trip.findFirst({
      where: {
        rider_id: riderId,
        status: {
          in: [
            RideStatus.PENDING,
            RideStatus.SEARCHING,
            RideStatus.DRIVER_ASSIGNED,
            RideStatus.DRIVER_ARRIVED,
            RideStatus.IN_PROGRESS,
          ],
        },
      },
    });

    return ride ? this.mapToRide(ride) : null;
  }

  async findActiveByDriverId(driverId: string): Promise<Ride | null> {
    const ride = await prisma.trip.findFirst({
      where: {
        driver_id: driverId,
        status: {
          in: [
            RideStatus.DRIVER_ASSIGNED,
            RideStatus.DRIVER_ARRIVED,
            RideStatus.IN_PROGRESS,
          ],
        },
      },
    });

    return ride ? this.mapToRide(ride) : null;
  }

  async updateStatus(id: string, status: RideStatus, additionalData?: Partial<{
    driverId: string;
    driverAssignedAt: Date;
    driverArrivedAt: Date;
    startedAt: Date;
    completedAt: Date;
    cancelledAt: Date;
    cancellationReason: CancellationReason;
    cancelledBy: string;
    actualFare: number;
    distance: number;
    duration: number;
    routePolyline: string;
  }>): Promise<Ride> {
    const updateData: any = { status };

    if (additionalData) {
      if (additionalData.driverId) updateData.driver_id = additionalData.driverId;
      if (additionalData.driverAssignedAt) updateData.driver_assigned_at = additionalData.driverAssignedAt;
      if (additionalData.driverArrivedAt) updateData.driver_arrived_at = additionalData.driverArrivedAt;
      if (additionalData.startedAt) updateData.started_at = additionalData.startedAt;
      if (additionalData.completedAt) updateData.completed_at = additionalData.completedAt;
      if (additionalData.cancelledAt) updateData.cancelled_at = additionalData.cancelledAt;
      if (additionalData.cancellationReason) updateData.cancellation_reason = additionalData.cancellationReason;
      if (additionalData.cancelledBy) updateData.cancelled_by = additionalData.cancelledBy;
      if (additionalData.actualFare) updateData.actual_fare = additionalData.actualFare;
      if (additionalData.distance) updateData.distance = additionalData.distance;
      if (additionalData.duration) updateData.duration = additionalData.duration;
      if (additionalData.routePolyline) updateData.route_polyline = additionalData.routePolyline;
    }

    const ride = await prisma.trip.update({
      where: { id },
      data: updateData,
    });

    logger.info({ rideId: id, status }, 'Ride status updated');
    return this.mapToRide(ride);
  }

  async assignDriver(rideId: string, driverId: string): Promise<Ride> {
    return this.updateStatus(rideId, RideStatus.DRIVER_ASSIGNED, {
      driverId,
      driverAssignedAt: new Date(),
    });
  }

  async markDriverArrived(rideId: string): Promise<Ride> {
    return this.updateStatus(rideId, RideStatus.DRIVER_ARRIVED, {
      driverArrivedAt: new Date(),
    });
  }

  async startRide(rideId: string): Promise<Ride> {
    return this.updateStatus(rideId, RideStatus.IN_PROGRESS, {
      startedAt: new Date(),
    });
  }

  async completeRide(rideId: string, data: {
    actualFare: number;
    distance: number;
    duration: number;
    routePolyline?: string;
  }): Promise<Ride> {
    return this.updateStatus(rideId, RideStatus.COMPLETED, {
      completedAt: new Date(),
      actualFare: data.actualFare,
      distance: data.distance,
      duration: data.duration,
      routePolyline: data.routePolyline,
    });
  }

  async cancelRide(rideId: string, reason: CancellationReason, cancelledBy: 'rider' | 'driver' | 'system'): Promise<Ride> {
    return this.updateStatus(rideId, RideStatus.CANCELLED, {
      cancelledAt: new Date(),
      cancellationReason: reason,
      cancelledBy,
    });
  }

  async addRating(rideId: string, data: {
    riderRating?: number;
    riderComment?: string;
    driverRating?: number;
    driverComment?: string;
  }): Promise<Ride> {
    const updateData: any = {};
    if (data.riderRating !== undefined) updateData.rider_rating = data.riderRating;
    if (data.riderComment !== undefined) updateData.rider_comment = data.riderComment;
    if (data.driverRating !== undefined) updateData.driver_rating = data.driverRating;
    if (data.driverComment !== undefined) updateData.driver_comment = data.driverComment;

    const ride = await prisma.trip.update({
      where: { id: rideId },
      data: updateData,
    });

    return this.mapToRide(ride);
  }

  async countByStatus(status: RideStatus): Promise<number> {
    return prisma.trip.count({
      where: { status },
    });
  }

  async getStatsByRiderId(riderId: string): Promise<{
    totalRides: number;
    completedRides: number;
    cancelledRides: number;
    totalSpent: number;
  }> {
    const [total, completed, cancelled, spending] = await Promise.all([
      prisma.trip.count({ where: { rider_id: riderId } }),
      prisma.trip.count({ where: { rider_id: riderId, status: RideStatus.COMPLETED } }),
      prisma.trip.count({ where: { rider_id: riderId, status: RideStatus.CANCELLED } }),
      prisma.trip.aggregate({
        where: { rider_id: riderId, status: RideStatus.COMPLETED },
        _sum: { actual_fare: true },
      }),
    ]);

    return {
      totalRides: total,
      completedRides: completed,
      cancelledRides: cancelled,
      totalSpent: spending._sum.actual_fare?.toNumber() || 0,
    };
  }

  async findByDriverId(driverId: string, limit: number = 20, offset: number = 0): Promise<Ride[]> {
    const rides = await prisma.trip.findMany({
      where: { driver_id: driverId },
      orderBy: { created_at: 'desc' },
      take: limit,
      skip: offset,
    });

    return rides.map(this.mapToRide);
  }

  async findAll(
    filters: {
      status?: RideStatus;
      startDate?: Date;
      endDate?: Date;
    },
    limit: number = 50,
    offset: number = 0
  ): Promise<Ride[]> {
    const where: any = {};

    if (filters.status) {
      where.status = filters.status;
    }

    if (filters.startDate || filters.endDate) {
      where.created_at = {};
      if (filters.startDate) {
        where.created_at.gte = filters.startDate;
      }
      if (filters.endDate) {
        where.created_at.lte = filters.endDate;
      }
    }

    const rides = await prisma.trip.findMany({
      where,
      orderBy: { created_at: 'desc' },
      take: limit,
      skip: offset,
    });

    return rides.map(this.mapToRide);
  }

  async getStats(startDate?: Date, endDate?: Date): Promise<{
    totalRides: number;
    completedRides: number;
    cancelledRides: number;
    totalRevenue: number;
    averageFare: number;
    averageRating: number;
  }> {
    const where: any = {};

    if (startDate || endDate) {
      where.created_at = {};
      if (startDate) where.created_at.gte = startDate;
      if (endDate) where.created_at.lte = endDate;
    }

    const [total, completed, cancelled, revenue, ratings] = await Promise.all([
      prisma.trip.count({ where }),
      prisma.trip.count({ where: { ...where, status: RideStatus.COMPLETED } }),
      prisma.trip.count({ where: { ...where, status: RideStatus.CANCELLED } }),
      prisma.trip.aggregate({
        where: { ...where, status: RideStatus.COMPLETED },
        _sum: { actual_fare: true },
        _avg: { actual_fare: true },
      }),
      prisma.trip.aggregate({
        where: { ...where, status: RideStatus.COMPLETED, driver_rating: { not: null } },
        _avg: { driver_rating: true },
      }),
    ]);

    return {
      totalRides: total,
      completedRides: completed,
      cancelledRides: cancelled,
      totalRevenue: revenue._sum.actual_fare?.toNumber() || 0,
      averageFare: revenue._avg.actual_fare?.toNumber() || 0,
      averageRating: ratings._avg.driver_rating || 0,
    };
  }

  // ===========================================
  // PRIVATE HELPERS
  // ===========================================
  private mapToRide(dbRide: any): Ride {
    const pickupCoords = dbRide.pickup_location?.coordinates || [0, 0];
    const dropoffCoords = dbRide.dropoff_location?.coordinates || [0, 0];

    return {
      id: dbRide.id,
      riderId: dbRide.rider_id,
      driverId: dbRide.driver_id,
      status: dbRide.status as RideStatus,
      vehicleType: dbRide.vehicle_type as VehicleType,
      pickup: {
        lat: pickupCoords[1],
        lng: pickupCoords[0],
        address: dbRide.pickup_address,
      },
      dropoff: {
        lat: dropoffCoords[1],
        lng: dropoffCoords[0],
        address: dbRide.dropoff_address,
      },
      estimatedFare: parseFloat(dbRide.estimated_fare) || 0,
      actualFare: dbRide.actual_fare ? parseFloat(dbRide.actual_fare) : undefined,
      currency: dbRide.currency || 'NGN',
      surgeMultiplier: parseFloat(dbRide.surge_multiplier) || 1,
      paymentMethod: dbRide.payment_method as PaymentMethod,
      paymentMethodId: dbRide.payment_method_id,
      scheduledAt: dbRide.scheduled_at,
      requestedAt: dbRide.created_at,
      driverAssignedAt: dbRide.driver_assigned_at,
      driverArrivedAt: dbRide.driver_arrived_at,
      startedAt: dbRide.started_at,
      completedAt: dbRide.completed_at,
      cancelledAt: dbRide.cancelled_at,
      distance: dbRide.distance,
      duration: dbRide.duration,
      routePolyline: dbRide.route_polyline,
      cancellationReason: dbRide.cancellation_reason as CancellationReason,
      cancelledBy: dbRide.cancelled_by,
      riderRating: dbRide.rider_rating,
      driverRating: dbRide.driver_rating,
      riderComment: dbRide.rider_comment,
      driverComment: dbRide.driver_comment,
      promoCode: dbRide.promo_code,
      discountAmount: dbRide.discount_amount ? parseFloat(dbRide.discount_amount) : undefined,
      notes: dbRide.notes,
      createdAt: dbRide.created_at,
      updatedAt: dbRide.updated_at,
    };
  }
}

export const rideRepository = new RideRepository();
