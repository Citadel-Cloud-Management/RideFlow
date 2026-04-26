import { io, Socket } from 'socket.io-client';

const SOCKET_URL = import.meta.env.VITE_WS_URL || 'http://localhost:4000';

// WebSocket event types
export const WS_EVENTS = {
  SUBSCRIBE_RIDE: 'subscribe_ride',
  UNSUBSCRIBE_RIDE: 'unsubscribe_ride',
  LOCATION_UPDATE: 'location_update',
  DRIVER_LOCATION: 'driver_location',
  RIDE_UPDATE: 'ride_update',
  RIDE_REQUEST: 'ride_request',
  RIDE_ACCEPTED: 'ride_accepted',
  DRIVER_ASSIGNED: 'driver_assigned',
  DRIVER_ARRIVED: 'driver_arrived',
  RIDE_STARTED: 'ride_started',
  RIDE_COMPLETED: 'ride_completed',
  RIDE_CANCELLED: 'ride_cancelled',
  ERROR: 'error',
  CONNECTED: 'connected',
} as const;

export interface RideRequest {
  rideId: string;
  rider: {
    id: string;
    firstName: string;
    lastName: string;
    rating: number;
    phone: string;
  };
  pickup: {
    lat: number;
    lng: number;
    address: string;
  };
  dropoff: {
    lat: number;
    lng: number;
    address: string;
  };
  estimatedFare: number;
  estimatedDistance: number;
  estimatedDuration: number;
  vehicleType: string;
  paymentMethod: string;
  expiresAt: number;
}

export interface RideUpdate {
  ride: {
    id: string;
    status: string;
    pickup: { lat: number; lng: number; address: string };
    dropoff: { lat: number; lng: number; address: string };
    riderId: string;
    rider?: {
      id: string;
      firstName: string;
      lastName: string;
      phone: string;
      rating: number;
    };
    fare?: number;
    estimatedDuration?: number;
    estimatedDistance?: number;
  };
}

type EventCallback<T = any> = (data: T) => void;

class DriverSocketService {
  private socket: Socket | null = null;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;
  private listeners: Map<string, Set<EventCallback>> = new Map();
  private isConnecting = false;
  private locationUpdateInterval: number | null = null;

  connect(token: string): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.socket?.connected) {
        resolve();
        return;
      }

      if (this.isConnecting) {
        const checkConnection = setInterval(() => {
          if (this.socket?.connected) {
            clearInterval(checkConnection);
            resolve();
          }
        }, 100);
        return;
      }

      this.isConnecting = true;

      this.socket = io(SOCKET_URL, {
        auth: { token },
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: this.maxReconnectAttempts,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 5000,
        timeout: 10000,
      });

      this.socket.on('connect', () => {
        console.log('Driver WebSocket connected');
        this.isConnecting = false;
        this.reconnectAttempts = 0;
        this.emit('connection_status', { connected: true });
        resolve();
      });

      this.socket.on('disconnect', (reason) => {
        console.log('Driver WebSocket disconnected:', reason);
        this.emit('connection_status', { connected: false, reason });
        this.stopLocationUpdates();
      });

      this.socket.on('connect_error', (error) => {
        console.error('Driver WebSocket connection error:', error.message);
        this.isConnecting = false;
        this.reconnectAttempts++;

        if (this.reconnectAttempts >= this.maxReconnectAttempts) {
          reject(new Error('Failed to connect to server'));
        }
      });

      this.setupEventListeners();
    });
  }

  disconnect(): void {
    this.stopLocationUpdates();
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    this.listeners.clear();
    this.isConnecting = false;
  }

  isConnected(): boolean {
    return this.socket?.connected ?? false;
  }

  private setupEventListeners(): void {
    if (!this.socket) return;

    Object.values(WS_EVENTS).forEach((event) => {
      this.socket!.on(event, (data: any) => {
        this.emit(event, data);
      });
    });

    this.socket.on('pong', () => {
      this.emit('pong', { timestamp: Date.now() });
    });

    this.socket.on('status_updated', (data) => {
      this.emit('status_updated', data);
    });

    this.socket.on('ride_declined', (data) => {
      this.emit('ride_declined', data);
    });

    this.socket.on('rating_submitted', (data) => {
      this.emit('rating_submitted', data);
    });
  }

  // ============================================
  // EVENT SUBSCRIPTION
  // ============================================

  on<T = any>(event: string, callback: EventCallback<T>): () => void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(callback as EventCallback);

    return () => {
      this.listeners.get(event)?.delete(callback as EventCallback);
    };
  }

  off(event: string, callback?: EventCallback): void {
    if (callback) {
      this.listeners.get(event)?.delete(callback);
    } else {
      this.listeners.delete(event);
    }
  }

  private emit(event: string, data: any): void {
    const callbacks = this.listeners.get(event);
    if (callbacks) {
      callbacks.forEach((callback) => {
        try {
          callback(data);
        } catch (error) {
          console.error(`Error in ${event} callback:`, error);
        }
      });
    }
  }

  // ============================================
  // DRIVER OPERATIONS
  // ============================================

  goOnline(): void {
    if (!this.socket?.connected) return;
    this.socket.emit('set_status', { status: 'online' });
  }

  goOffline(): void {
    if (!this.socket?.connected) return;
    this.socket.emit('set_status', { status: 'offline' });
    this.stopLocationUpdates();
  }

  setBusy(): void {
    if (!this.socket?.connected) return;
    this.socket.emit('set_status', { status: 'busy' });
  }

  subscribeToArea(lat: number, lng: number, radius: number = 5): void {
    if (!this.socket?.connected) return;
    this.socket.emit('subscribe_area', { lat, lng, radius });
  }

  // ============================================
  // RIDE OPERATIONS
  // ============================================

  acceptRide(rideId: string): void {
    if (!this.socket?.connected) return;
    this.socket.emit('accept_ride', { rideId });
  }

  declineRide(rideId: string, reason?: string): void {
    if (!this.socket?.connected) return;
    this.socket.emit('decline_ride', { rideId, reason });
  }

  arrivedAtPickup(rideId: string): void {
    if (!this.socket?.connected) return;
    this.socket.emit('arrived_at_pickup', { rideId });
  }

  startRide(rideId: string): void {
    if (!this.socket?.connected) return;
    this.socket.emit('start_ride', { rideId });
  }

  completeRide(rideId: string, actualDistance?: number, actualDuration?: number): void {
    if (!this.socket?.connected) return;
    this.socket.emit('complete_ride', { rideId, actualDistance, actualDuration });
  }

  cancelRide(rideId: string, reason?: string): void {
    if (!this.socket?.connected) return;
    this.socket.emit('cancel_ride', { rideId, reason });
  }

  rateRider(rideId: string, rating: number, review?: string): void {
    if (!this.socket?.connected) return;
    this.socket.emit('rate_rider', { rideId, rating, review });
  }

  // ============================================
  // LOCATION UPDATES
  // ============================================

  sendLocationUpdate(
    location: { lat: number; lng: number },
    eta?: number,
    heading?: number,
    speed?: number
  ): void {
    if (!this.socket?.connected) return;
    this.socket.emit(WS_EVENTS.DRIVER_LOCATION, {
      location,
      eta,
      heading,
      speed,
      timestamp: Date.now(),
    });
  }

  startLocationUpdates(
    getLocation: () => Promise<{ lat: number; lng: number; heading?: number; speed?: number } | null>,
    intervalMs: number = 5000
  ): void {
    this.stopLocationUpdates();

    const sendUpdate = async () => {
      const location = await getLocation();
      if (location) {
        this.sendLocationUpdate(
          { lat: location.lat, lng: location.lng },
          undefined,
          location.heading,
          location.speed
        );
      }
    };

    // Send initial update
    sendUpdate();

    // Set up interval
    this.locationUpdateInterval = window.setInterval(sendUpdate, intervalMs);
  }

  stopLocationUpdates(): void {
    if (this.locationUpdateInterval) {
      clearInterval(this.locationUpdateInterval);
      this.locationUpdateInterval = null;
    }
  }

  // ============================================
  // CONNECTION HEALTH
  // ============================================

  ping(): void {
    if (!this.socket?.connected) return;
    this.socket.emit('ping');
  }

  startPingInterval(intervalMs: number = 30000): () => void {
    const interval = setInterval(() => {
      this.ping();
    }, intervalMs);

    return () => clearInterval(interval);
  }
}

// Singleton instance
export const driverSocketService = new DriverSocketService();
