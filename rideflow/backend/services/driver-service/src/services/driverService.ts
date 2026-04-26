import { prisma, redis } from '../database/index';
import { logger } from '../config/logger';
import { eventPublisher } from '../events/publisher';

export interface CreateDriverInput {
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  dateOfBirth?: Date;
  licenseNumber?: string;
  licenseExpiry?: Date;
}

export interface UpdateLocationInput {
  lat: number;
  lng: number;
  heading?: number;
  speed?: number;
}

export interface VehicleInput {
  type: string;
  make: string;
  model: string;
  year: number;
  color: string;
  licensePlate: string;
  insuranceNumber?: string;
  insuranceExpiry?: Date;
}

class DriverService {
  // Create new driver profile
  async createDriver(data: CreateDriverInput) {
    const driver = await prisma.driver.create({
      data: {
        user_id: data.userId,
        first_name: data.firstName,
        last_name: data.lastName,
        email: data.email,
        phone: data.phone,
        date_of_birth: data.dateOfBirth,
        license_number: data.licenseNumber,
        license_expiry: data.licenseExpiry,
      },
      include: { vehicle: true },
    });

    logger.info({ driverId: driver.id }, 'Driver created');
    return this.mapDriver(driver);
  }

  // Get driver by ID
  async getDriver(driverId: string) {
    const driver = await prisma.driver.findUnique({
      where: { id: driverId },
      include: { vehicle: true, documents: true },
    });

    return driver ? this.mapDriver(driver) : null;
  }

  // Get driver by user ID
  async getDriverByUserId(userId: string) {
    const driver = await prisma.driver.findUnique({
      where: { user_id: userId },
      include: { vehicle: true },
    });

    return driver ? this.mapDriver(driver) : null;
  }

  // Update driver profile
  async updateDriver(driverId: string, data: Partial<CreateDriverInput>) {
    const driver = await prisma.driver.update({
      where: { id: driverId },
      data: {
        first_name: data.firstName,
        last_name: data.lastName,
        phone: data.phone,
        date_of_birth: data.dateOfBirth,
        license_number: data.licenseNumber,
        license_expiry: data.licenseExpiry,
      },
      include: { vehicle: true },
    });

    return this.mapDriver(driver);
  }

  // Add/update vehicle
  async setVehicle(driverId: string, data: VehicleInput) {
    const vehicle = await prisma.vehicle.upsert({
      where: { driver_id: driverId },
      create: {
        driver_id: driverId,
        type: data.type,
        make: data.make,
        model: data.model,
        year: data.year,
        color: data.color,
        license_plate: data.licensePlate,
        insurance_number: data.insuranceNumber,
        insurance_expiry: data.insuranceExpiry,
      },
      update: {
        type: data.type,
        make: data.make,
        model: data.model,
        year: data.year,
        color: data.color,
        license_plate: data.licensePlate,
        insurance_number: data.insuranceNumber,
        insurance_expiry: data.insuranceExpiry,
      },
    });

    return vehicle;
  }

  // Update driver status (online/offline/busy)
  async updateOnlineStatus(driverId: string, status: 'online' | 'offline' | 'busy' | 'on_trip') {
    const driver = await prisma.driver.update({
      where: { id: driverId },
      data: { online_status: status },
      include: { vehicle: true },
    });

    // Publish status change event
    await eventPublisher.publishDriverStatusChanged(driverId, status, driver.vehicle?.type || 'economy');

    logger.info({ driverId, status }, 'Driver status updated');
    return this.mapDriver(driver);
  }

  // Update driver location
  async updateLocation(driverId: string, location: UpdateLocationInput) {
    // OPTIMIZATION: Combine update and fetch in single query using select
    const driver = await prisma.driver.update({
      where: { id: driverId },
      data: {
        last_location_lat: location.lat,
        last_location_lng: location.lng,
        last_location_update: new Date(),
      },
      select: {
        id: true,
        online_status: true,
        vehicle: {
          select: {
            type: true,
          },
        },
      },
    });

    // Publish location update
    await eventPublisher.publishDriverLocationUpdated(driverId, {
      lat: location.lat,
      lng: location.lng,
      heading: location.heading,
      speed: location.speed,
      status: driver.online_status,
      vehicleType: driver.vehicle?.type || 'economy',
    });

    // Cache location in Redis for quick access
    await redis.setex(
      `driver:${driverId}:location`,
      60,
      JSON.stringify({ ...location, timestamp: Date.now() })
    );
  }

  // Get driver location
  async getLocation(driverId: string) {
    // Try cache first
    const cached = await redis.get(`driver:${driverId}:location`);
    if (cached) {
      return JSON.parse(cached);
    }

    const driver = await prisma.driver.findUnique({
      where: { id: driverId },
      select: {
        last_location_lat: true,
        last_location_lng: true,
        last_location_update: true,
      },
    });

    return driver?.last_location_lat
      ? {
          lat: driver.last_location_lat,
          lng: driver.last_location_lng,
          timestamp: driver.last_location_update,
        }
      : null;
  }

  // Set current ride
  async setCurrentRide(driverId: string, rideId: string | null) {
    await prisma.driver.update({
      where: { id: driverId },
      data: {
        current_ride_id: rideId,
        online_status: rideId ? 'on_trip' : 'online',
      },
    });
  }

  // Get driver stats
  async getStats(driverId: string) {
    const driver = await prisma.driver.findUnique({
      where: { id: driverId },
      select: {
        rating: true,
        total_rides: true,
        completed_rides: true,
        cancelled_rides: true,
        acceptance_rate: true,
        total_earnings: true,
        total_online_hours: true,
      },
    });

    if (!driver) return null;

    return {
      rating: driver.rating,
      totalRides: driver.total_rides,
      completedRides: driver.completed_rides,
      cancelledRides: driver.cancelled_rides,
      acceptanceRate: driver.acceptance_rate,
      totalEarnings: Number(driver.total_earnings),
      onlineHours: driver.total_online_hours,
    };
  }

  // Add rating
  async addRating(driverId: string, rideId: string, riderId: string, rating: number, comment?: string) {
    await prisma.rating.create({
      data: {
        driver_id: driverId,
        ride_id: rideId,
        rider_id: riderId,
        rating,
        comment,
      },
    });

    // Update driver's average rating
    const avg = await prisma.rating.aggregate({
      where: { driver_id: driverId },
      _avg: { rating: true },
    });

    await prisma.driver.update({
      where: { id: driverId },
      data: { rating: avg._avg.rating || 5.0 },
    });
  }

  // Add earning
  async addEarning(driverId: string, rideId: string, amount: number, tip: number, platformFee: number) {
    const netAmount = amount - platformFee + tip;

    await prisma.earning.create({
      data: {
        driver_id: driverId,
        ride_id: rideId,
        amount,
        tip,
        platform_fee: platformFee,
        net_amount: netAmount,
      },
    });

    // Update total earnings
    await prisma.driver.update({
      where: { id: driverId },
      data: {
        total_earnings: { increment: netAmount },
        completed_rides: { increment: 1 },
        total_rides: { increment: 1 },
      },
    });
  }

  // Get earnings
  async getEarnings(driverId: string, startDate?: Date, endDate?: Date) {
    const where: any = { driver_id: driverId };

    if (startDate || endDate) {
      where.created_at = {};
      if (startDate) where.created_at.gte = startDate;
      if (endDate) where.created_at.lte = endDate;
    }

    const earnings = await prisma.earning.findMany({
      where,
      orderBy: { created_at: 'desc' },
    });

    const totals = await prisma.earning.aggregate({
      where,
      _sum: { amount: true, tip: true, platform_fee: true, net_amount: true },
    });

    return {
      earnings: earnings.map((e: any) => ({
        id: e.id,
        rideId: e.ride_id,
        amount: Number(e.amount),
        tip: Number(e.tip),
        platformFee: Number(e.platform_fee),
        netAmount: Number(e.net_amount),
        status: e.status,
        createdAt: e.created_at,
      })),
      totals: {
        grossAmount: Number(totals._sum.amount || 0),
        tips: Number(totals._sum.tip || 0),
        platformFees: Number(totals._sum.platform_fee || 0),
        netAmount: Number(totals._sum.net_amount || 0),
      },
    };
  }

  // Approve driver
  async approveDriver(driverId: string) {
    return prisma.driver.update({
      where: { id: driverId },
      data: {
        status: 'approved',
        approved_at: new Date(),
      },
    });
  }

  // Get bulk drivers - OPTIMIZED for batching
  // Returns drivers in the same order as input IDs, filtering out missing drivers
  async getDrivers(driverIds: string[]) {
    // OPTIMIZATION: Use select to only fetch needed fields
    const drivers = await prisma.driver.findMany({
      where: { id: { in: driverIds } },
      select: {
        id: true,
        user_id: true,
        first_name: true,
        last_name: true,
        email: true,
        phone: true,
        avatar_url: true,
        status: true,
        online_status: true,
        rating: true,
        total_rides: true,
        acceptance_rate: true,
        last_location_lat: true,
        last_location_lng: true,
        current_ride_id: true,
        created_at: true,
        vehicle: {
          select: {
            type: true,
            make: true,
            model: true,
            year: true,
            color: true,
            license_plate: true,
          },
        },
      },
    });

    // Create map for O(1) lookup
    const driverMap = new Map(drivers.map((d: any) => [d.id, d]));

    // Return in same order as input IDs, filtering out missing
    return driverIds
      .map(id => {
        const driver = driverMap.get(id);
        return driver ? this.mapDriver(driver) : null;
      })
      .filter((d): d is NonNullable<typeof d> => d !== null);
  }

  // Get bulk drivers with nulls - preserves order and includes null for missing drivers
  // Useful for callers who need to know about missing drivers at specific positions
  async getDriversWithNulls(driverIds: string[]) {
    // OPTIMIZATION: Use select to only fetch needed fields
    const drivers = await prisma.driver.findMany({
      where: { id: { in: driverIds } },
      select: {
        id: true,
        user_id: true,
        first_name: true,
        last_name: true,
        email: true,
        phone: true,
        avatar_url: true,
        status: true,
        online_status: true,
        rating: true,
        total_rides: true,
        acceptance_rate: true,
        last_location_lat: true,
        last_location_lng: true,
        current_ride_id: true,
        created_at: true,
        vehicle: {
          select: {
            type: true,
            make: true,
            model: true,
            year: true,
            color: true,
            license_plate: true,
          },
        },
      },
    });

    // Create map for O(1) lookup
    const driverMap = new Map(drivers.map((d: any) => [d.id, d]));

    // Return in same order as input IDs, preserving nulls for missing drivers
    return driverIds.map(id => {
      const driver = driverMap.get(id);
      return driver ? this.mapDriver(driver) : null;
    });
  }

  private mapDriver(driver: any) {
    return {
      id: driver.id,
      userId: driver.user_id,
      firstName: driver.first_name,
      lastName: driver.last_name,
      email: driver.email,
      phone: driver.phone,
      avatar: driver.avatar_url,
      status: driver.status,
      onlineStatus: driver.online_status,
      rating: driver.rating,
      totalRides: driver.total_rides,
      acceptanceRate: driver.acceptance_rate,
      vehicle: driver.vehicle
        ? {
            type: driver.vehicle.type,
            make: driver.vehicle.make,
            model: driver.vehicle.model,
            year: driver.vehicle.year,
            color: driver.vehicle.color,
            licensePlate: driver.vehicle.license_plate,
          }
        : null,
      location: driver.last_location_lat
        ? {
            lat: driver.last_location_lat,
            lng: driver.last_location_lng,
          }
        : null,
      currentRideId: driver.current_ride_id,
      createdAt: driver.created_at,
    };
  }
}

export const driverService = new DriverService();
