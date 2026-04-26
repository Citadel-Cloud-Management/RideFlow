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
  DRIVER_APPROACHING: 'driver_approaching',
  RIDE_STARTED: 'ride_started',
  RIDE_COMPLETED: 'ride_completed',
  RIDE_CANCELLED: 'ride_cancelled',
  ERROR: 'error',
  CONNECTED: 'connected',
} as const;

export interface DriverLocation {
  location: {
    lat: number;
    lng: number;
  };
  eta: number;
  heading?: number;
  speed?: number;
  timestamp: number;
}

export interface RideUpdate {
  ride: {
    id: string;
    status: string;
    pickup: { lat: number; lng: number; address: string };
    dropoff: { lat: number; lng: number; address: string };
    driverId?: string;
    driver?: {
      id: string;
      firstName: string;
      lastName: string;
      phone: string;
      rating: number;
      vehicle: {
        make: string;
        model: string;
        color: string;
        licensePlate: string;
      };
    };
    fare?: number;
    estimatedDuration?: number;
    estimatedDistance?: number;
  };
}

type EventCallback<T = any> = (data: T) => void;

class SocketService {
  private socket: Socket | null = null;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;
  private listeners: Map<string, Set<EventCallback>> = new Map();
  private isConnecting = false;

  connect(token: string): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.socket?.connected) {
        resolve();
        return;
      }

      if (this.isConnecting) {
        // Wait for existing connection attempt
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
        console.log('WebSocket connected');
        this.isConnecting = false;
        this.reconnectAttempts = 0;
        this.emit('connection_status', { connected: true });
        resolve();
      });

      this.socket.on('disconnect', (reason) => {
        console.log('WebSocket disconnected:', reason);
        this.emit('connection_status', { connected: false, reason });
      });

      this.socket.on('connect_error', (error) => {
        console.error('WebSocket connection error:', error.message);
        this.isConnecting = false;
        this.reconnectAttempts++;

        if (this.reconnectAttempts >= this.maxReconnectAttempts) {
          reject(new Error('Failed to connect to server'));
        }
      });

      // Set up all event listeners
      this.setupEventListeners();
    });
  }

  disconnect(): void {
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

    // Forward all WebSocket events to registered listeners
    Object.values(WS_EVENTS).forEach((event) => {
      this.socket!.on(event, (data: any) => {
        this.emit(event, data);
      });
    });

    // Handle pong for connection health
    this.socket.on('pong', () => {
      this.emit('pong', { timestamp: Date.now() });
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

    // Return unsubscribe function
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
  // RIDE TRACKING
  // ============================================

  subscribeToRide(rideId: string): void {
    if (!this.socket?.connected) {
      console.warn('Socket not connected, cannot subscribe to ride');
      return;
    }
    this.socket.emit(WS_EVENTS.SUBSCRIBE_RIDE, { rideId });
  }

  unsubscribeFromRide(rideId: string): void {
    if (!this.socket?.connected) return;
    this.socket.emit(WS_EVENTS.UNSUBSCRIBE_RIDE, { rideId });
  }

  cancelRide(rideId: string, reason?: string): void {
    if (!this.socket?.connected) return;
    this.socket.emit('cancel_ride', { rideId, reason });
  }

  rateRide(rideId: string, rating: number, review?: string): void {
    if (!this.socket?.connected) return;
    this.socket.emit('rate_ride', { rideId, rating, review });
  }

  getRideStatus(rideId: string): void {
    if (!this.socket?.connected) return;
    this.socket.emit('get_ride_status', { rideId });
  }

  // ============================================
  // CONNECTION HEALTH
  // ============================================

  ping(): void {
    if (!this.socket?.connected) return;
    this.socket.emit('ping');
  }

  // Start periodic ping
  startPingInterval(intervalMs: number = 30000): () => void {
    const interval = setInterval(() => {
      this.ping();
    }, intervalMs);

    return () => clearInterval(interval);
  }
}

// Singleton instance
export const socketService = new SocketService();
