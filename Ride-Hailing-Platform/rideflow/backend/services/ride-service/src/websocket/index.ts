import { Server as SocketIOServer, Socket } from 'socket.io';
import { Server as HTTPServer } from 'http';
import { logger } from '../config/logger';
import { config } from '../config/index';
import { rideService } from '../services/rideService';
import { rideCache } from '../services/rideCache';
import { geofenceService, GeofenceEvent } from '../services/geofenceService';
import {
  RideStatus,
  Location,

  RideLocationUpdate
} from '../types/index';
import { WS_EVENTS } from '../types/wsEvents';

// ===========================================
// WEBSOCKET SERVER
// ===========================================
let io: SocketIOServer;

export function setupWebSocket(server: HTTPServer): SocketIOServer {
  io = new SocketIOServer(server, {
    cors: {
      origin: config.server.corsOrigins,
      methods: ['GET', 'POST'],
      credentials: true,
    },
    pingTimeout: 60000,
    pingInterval: 25000,
  });

  // Authentication middleware
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth.token || socket.handshake.headers.authorization?.replace('Bearer ', '');

      if (!token) {
        return next(new Error('Authentication required'));
      }

      // Verify token with auth service
      const user = await verifyToken(token);
      if (!user) {
        return next(new Error('Invalid token'));
      }

      socket.data.user = user;
      socket.data.userId = user.id;
      socket.data.userType = user.type; // 'rider' or 'driver'

      next();
    } catch (error) {
      logger.error({ error }, 'WebSocket authentication failed');
      next(new Error('Authentication failed'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const userId = socket.data.userId;
    const userType = socket.data.userType;

    logger.info({ userId, userType, socketId: socket.id }, 'Client connected');

    // Join user-specific room
    socket.join(`user:${userId}`);

    // Join role-specific room
    if (userType === 'driver') {
      socket.join('drivers');
      handleDriverConnection(socket);
    } else {
      socket.join('riders');
      handleRiderConnection(socket);
    }

    // Common event handlers
    setupCommonHandlers(socket);

    socket.on('disconnect', (reason) => {
      logger.info({ userId, socketId: socket.id, reason }, 'Client disconnected');
    });

    socket.on('error', (error) => {
      logger.error({ error, userId, socketId: socket.id }, 'Socket error');
    });
  });

  logger.info('WebSocket server initialized');
  return io;
}

// ===========================================
// RIDER HANDLERS
// ===========================================
function handleRiderConnection(socket: Socket) {
  const riderId = socket.data.userId;

  // Subscribe to ride updates
  socket.on(WS_EVENTS.SUBSCRIBE_RIDE, async (data: { rideId: string }) => {
    try {
      const ride = await rideCache.getRide(data.rideId);

      if (!ride || ride.riderId !== riderId) {
        socket.emit(WS_EVENTS.ERROR, { message: 'Ride not found or unauthorized' });
        return;
      }

      socket.join(`ride:${data.rideId}`);
      logger.info({ riderId, rideId: data.rideId }, 'Rider subscribed to ride updates');

      // Send current ride state
      socket.emit(WS_EVENTS.RIDE_UPDATE, { ride });

      // If ride has an active driver, send their location
      if (ride.driverId) {
        const driverLocation = await rideCache.getDriverLocation(data.rideId);
        if (driverLocation) {
          socket.emit(WS_EVENTS.DRIVER_LOCATION, driverLocation);
        }
      }
    } catch (error) {
      logger.error({ error, riderId }, 'Failed to subscribe to ride');
      socket.emit(WS_EVENTS.ERROR, { message: 'Failed to subscribe to ride' });
    }
  });

  // Unsubscribe from ride updates
  socket.on(WS_EVENTS.UNSUBSCRIBE_RIDE, (data: { rideId: string }) => {
    socket.leave(`ride:${data.rideId}`);
    logger.info({ riderId, rideId: data.rideId }, 'Rider unsubscribed from ride updates');
  });

  // Cancel ride
  socket.on('cancel_ride', async (data: { rideId: string; reason?: string }) => {
    try {
      const ride = await rideService.cancelRide(data.rideId, riderId, 'rider', data.reason);
      socket.emit(WS_EVENTS.RIDE_UPDATE, { ride });
    } catch (error: any) {
      logger.error({ error, riderId }, 'Failed to cancel ride');
      socket.emit(WS_EVENTS.ERROR, { message: error.message || 'Failed to cancel ride' });
    }
  });

  // Rate ride
  socket.on('rate_ride', async (data: { rideId: string; rating: number; review?: string }) => {
    try {
      await rideService.rateRide(data.rideId, riderId, 'rider', data.rating, data.review);
      socket.emit('rating_submitted', { success: true });
    } catch (error: any) {
      logger.error({ error, riderId }, 'Failed to rate ride');
      socket.emit(WS_EVENTS.ERROR, { message: error.message || 'Failed to rate ride' });
    }
  });
}

// ===========================================
// DRIVER HANDLERS
// ===========================================
function handleDriverConnection(socket: Socket) {
  const driverId = socket.data.userId;

  // Update driver location
  socket.on(WS_EVENTS.DRIVER_LOCATION, async (data: RideLocationUpdate) => {
    try {
      // Get driver's active ride
      const activeRideId = await rideCache.getActiveRideForDriver(driverId);

      if (activeRideId) {
        // Update location in cache
        await rideCache.setDriverLocation(activeRideId, data.location, data.eta || 0);

        // Check geofences and emit events
        const geofenceEvents = await geofenceService.checkLocation(
          activeRideId,
          driverId,
          data.location,
          data.speed,
          data.heading
        );

        // Handle geofence events
        for (const event of geofenceEvents) {
          if (event.type === 'approach' && event.geofenceType === 'pickup') {
            // Notify rider that driver is approaching
            io.to(`ride:${activeRideId}`).emit('driver_approaching', {
              distance: event.distance,
              eta: data.eta,
            });
            logger.info({ rideId: activeRideId, distance: event.distance }, 'Driver approaching pickup');
          } else if (event.type === 'enter' && event.geofenceType === 'pickup') {
            // Driver has arrived at pickup
            logger.info({ rideId: activeRideId }, 'Driver entered pickup geofence');
          } else if (event.type === 'enter' && event.geofenceType === 'dropoff') {
            // Driver has arrived at dropoff
            logger.info({ rideId: activeRideId }, 'Driver entered dropoff geofence');
          }
        }

        // Broadcast to riders subscribed to this ride
        io.to(`ride:${activeRideId}`).emit(WS_EVENTS.DRIVER_LOCATION, {
          location: data.location,
          eta: data.eta,
          heading: data.heading,
          speed: data.speed,
          timestamp: Date.now(),
        });
      }
    } catch (error) {
      logger.error({ error, driverId }, 'Failed to update driver location');
    }
  });

  // Subscribe to ride requests in area
  socket.on('subscribe_area', async (data: { lat: number; lng: number; radius: number }) => {
    try {
      // Calculate geohash for area-based subscription
      const areaKey = getAreaKey(data.lat, data.lng, data.radius);
      socket.join(`area:${areaKey}`);
      logger.info({ driverId, area: areaKey }, 'Driver subscribed to area');
    } catch (error) {
      logger.error({ error, driverId }, 'Failed to subscribe to area');
    }
  });

  // Accept ride request
  socket.on('accept_ride', async (data: { rideId: string }) => {
    try {
      const ride = await rideService.driverAcceptRide(data.rideId, driverId);

      // Join ride room
      socket.join(`ride:${data.rideId}`);

      // Confirm acceptance to driver
      socket.emit(WS_EVENTS.RIDE_ACCEPTED, { ride });

      logger.info({ driverId, rideId: data.rideId }, 'Driver accepted ride');
    } catch (error: any) {
      logger.error({ error, driverId }, 'Failed to accept ride');
      socket.emit(WS_EVENTS.ERROR, { message: error.message || 'Failed to accept ride' });
    }
  });

  // Decline ride request
  socket.on('decline_ride', async (data: { rideId: string; reason?: string }) => {
    try {
      await rideService.driverDeclineRide(data.rideId, driverId);
      socket.emit('ride_declined', { rideId: data.rideId });
      logger.info({ driverId, rideId: data.rideId }, 'Driver declined ride');
    } catch (error: any) {
      logger.error({ error, driverId }, 'Failed to decline ride');
      socket.emit(WS_EVENTS.ERROR, { message: error.message || 'Failed to decline ride' });
    }
  });

  // Driver arrived at pickup
  socket.on('arrived_at_pickup', async (data: { rideId: string }) => {
    try {
      const ride = await rideService.driverArrived(data.rideId, driverId);

      // Notify rider
      io.to(`ride:${data.rideId}`).emit(WS_EVENTS.DRIVER_ARRIVED, { ride });

      logger.info({ driverId, rideId: data.rideId }, 'Driver arrived at pickup');
    } catch (error: any) {
      logger.error({ error, driverId }, 'Failed to mark driver arrived');
      socket.emit(WS_EVENTS.ERROR, { message: error.message || 'Failed to update arrival' });
    }
  });

  // Start ride
  socket.on('start_ride', async (data: { rideId: string }) => {
    try {
      const ride = await rideService.startRide(data.rideId, driverId);

      // Notify rider
      io.to(`ride:${data.rideId}`).emit(WS_EVENTS.RIDE_STARTED, { ride });

      logger.info({ driverId, rideId: data.rideId }, 'Ride started');
    } catch (error: any) {
      logger.error({ error, driverId }, 'Failed to start ride');
      socket.emit(WS_EVENTS.ERROR, { message: error.message || 'Failed to start ride' });
    }
  });

  // Complete ride
  socket.on('complete_ride', async (data: { rideId: string; actualDistance?: number; actualDuration?: number }) => {
    try {
      const ride = await rideService.completeRide(
        data.rideId,
        driverId,
        {
          distance: data.actualDistance || 0,
          duration: data.actualDuration || 0,
        }
      );

      // Notify rider
      io.to(`ride:${data.rideId}`).emit(WS_EVENTS.RIDE_COMPLETED, { ride });

      logger.info({ driverId, rideId: data.rideId }, 'Ride completed');
    } catch (error: any) {
      logger.error({ error, driverId }, 'Failed to complete ride');
      socket.emit(WS_EVENTS.ERROR, { message: error.message || 'Failed to complete ride' });
    }
  });

  // Cancel ride
  socket.on('cancel_ride', async (data: { rideId: string; reason?: string }) => {
    try {
      const ride = await rideService.cancelRide(data.rideId, driverId, 'driver', data.reason);

      // Notify rider
      io.to(`ride:${data.rideId}`).emit(WS_EVENTS.RIDE_CANCELLED, {
        ride,
        cancelledBy: 'driver',
        reason: data.reason,
      });

      logger.info({ driverId, rideId: data.rideId }, 'Driver cancelled ride');
    } catch (error: any) {
      logger.error({ error, driverId }, 'Failed to cancel ride');
      socket.emit(WS_EVENTS.ERROR, { message: error.message || 'Failed to cancel ride' });
    }
  });

  // Rate rider
  socket.on('rate_rider', async (data: { rideId: string; rating: number; review?: string }) => {
    try {
      await rideService.rateRide(data.rideId, driverId, 'driver', data.rating, data.review);
      socket.emit('rating_submitted', { success: true });
    } catch (error: any) {
      logger.error({ error, driverId }, 'Failed to rate rider');
      socket.emit(WS_EVENTS.ERROR, { message: error.message || 'Failed to rate rider' });
    }
  });

  // Go online/offline
  socket.on('set_status', async (data: { status: 'online' | 'offline' | 'busy' }) => {
    try {
      // This would update the driver's status in the driver service
      // For now, we'll just acknowledge
      socket.emit('status_updated', { status: data.status });
      logger.info({ driverId, status: data.status }, 'Driver status updated');
    } catch (error) {
      logger.error({ error, driverId }, 'Failed to update status');
    }
  });
}

// ===========================================
// COMMON HANDLERS
// ===========================================
function setupCommonHandlers(socket: Socket) {
  // Ping/Pong for connection health
  socket.on('ping', () => {
    socket.emit('pong', { timestamp: Date.now() });
  });

  // Get current ride status - WITH AUTHORIZATION
  socket.on('get_ride_status', async (data: { rideId: string }) => {
    try {
      const userId = socket.data.userId;
      const userType = socket.data.userType;

      if (!data.rideId) {
        socket.emit(WS_EVENTS.ERROR, { message: 'Ride ID is required' });
        return;
      }

      const ride = await rideCache.getRide(data.rideId);

      if (!ride) {
        socket.emit(WS_EVENTS.ERROR, { message: 'Ride not found' });
        return;
      }

      // Authorization check - user must be rider or driver of this ride
      const isAuthorized = ride.riderId === userId || ride.driverId === userId;

      if (!isAuthorized) {
        logger.warn({ userId, rideId: data.rideId, userType }, 'Unauthorized ride status request');
        socket.emit(WS_EVENTS.ERROR, { message: 'Not authorized to view this ride' });
        return;
      }

      socket.emit(WS_EVENTS.RIDE_UPDATE, { ride });
    } catch (error) {
      logger.error({ error }, 'Failed to get ride status');
      socket.emit(WS_EVENTS.ERROR, { message: 'Failed to get ride status' });
    }
  });

  // Track ride location - WITH AUTHORIZATION
  socket.on('track_ride', async (data: { rideId: string }) => {
    try {
      const userId = socket.data.userId;

      if (!data.rideId) {
        socket.emit(WS_EVENTS.ERROR, { message: 'Ride ID is required' });
        return;
      }

      const ride = await rideCache.getRide(data.rideId);

      if (!ride) {
        socket.emit(WS_EVENTS.ERROR, { message: 'Ride not found' });
        return;
      }

      // Authorization check
      const isAuthorized = ride.riderId === userId || ride.driverId === userId;

      if (!isAuthorized) {
        logger.warn({ userId, rideId: data.rideId }, 'Unauthorized ride tracking request');
        socket.emit(WS_EVENTS.ERROR, { message: 'Not authorized to track this ride' });
        return;
      }

      // Join ride room to receive location updates
      socket.join(`ride:${data.rideId}`);

      // Send current driver location if available
      if (ride.driverId) {
        const driverLocation = await rideCache.getDriverLocation(data.rideId);
        if (driverLocation) {
          socket.emit(WS_EVENTS.DRIVER_LOCATION, driverLocation);
        }
      }

      logger.info({ userId, rideId: data.rideId }, 'User subscribed to ride tracking');
    } catch (error) {
      logger.error({ error }, 'Failed to track ride');
      socket.emit(WS_EVENTS.ERROR, { message: 'Failed to track ride' });
    }
  });
}

// ===========================================
// BROADCAST FUNCTIONS
// ===========================================
export function broadcastRideUpdate(rideId: string, event: string, data: any): void {
  if (io) {
    io.to(`ride:${rideId}`).emit(event, data);
  }
}

export function sendToUser(userId: string, event: string, data: any): void {
  if (io) {
    io.to(`user:${userId}`).emit(event, data);
  }
}

export function broadcastToDriversInArea(areaKey: string, event: string, data: any): void {
  if (io) {
    io.to(`area:${areaKey}`).emit(event, data);
  }
}

export function sendRideRequestToDriver(driverId: string, rideData: any): void {
  if (io) {
    io.to(`user:${driverId}`).emit(WS_EVENTS.RIDE_REQUEST, rideData);
  }
}

export function notifyRiderDriverAssigned(riderId: string, rideData: any): void {
  if (io) {
    io.to(`user:${riderId}`).emit(WS_EVENTS.DRIVER_ASSIGNED, rideData);
  }
}

export function getIO(): SocketIOServer {
  return io;
}

// ===========================================
// HELPER FUNCTIONS
// ===========================================
async function verifyToken(token: string): Promise<{ id: string; type: 'rider' | 'driver' } | null> {
  try {
    // In production, this would call the auth service
    // For now, we'll decode the JWT locally
    const jwt = await import('jsonwebtoken');
    const decoded = jwt.default.verify(token, config.server.jwtSecret) as any;

    return {
      id: decoded.sub || decoded.userId,
      type: decoded.userType || 'rider',
    };
  } catch (error) {
    logger.error({ error }, 'Token verification failed');
    return null;
  }
}

function getAreaKey(lat: number, lng: number, radiusKm: number): string {
  // Simple geohash-like key for area grouping
  const latPrecision = Math.floor(lat * 100) / 100;
  const lngPrecision = Math.floor(lng * 100) / 100;
  return `${latPrecision}:${lngPrecision}:${radiusKm}`;
}
