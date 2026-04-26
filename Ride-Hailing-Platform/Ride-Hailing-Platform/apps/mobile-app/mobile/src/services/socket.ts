import { io, Socket } from 'socket.io-client';
import Config from 'react-native-config';
import { useRideStore } from '../store/rideStore';

const SOCKET_URL = Config.SOCKET_URL || 'http://localhost:3010';

class SocketService {
  private socket: Socket | null = null;

  connect(token: string) {
    if (this.socket?.connected) return;

    this.socket = io(SOCKET_URL, {
      auth: { token },
      transports: ['websocket'],
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
    });

    this.socket.on('connect', () => {
      console.log('Socket connected');
    });

    this.socket.on('disconnect', (reason) => {
      console.log('Socket disconnected:', reason);
    });

    this.socket.on('error', (error) => {
      console.error('Socket error:', error);
    });

    // Ride events
    this.socket.on('ride:update', (data) => {
      useRideStore.getState().setCurrentRide(data.ride);
    });

    this.socket.on('driver:assigned', (data) => {
      useRideStore.getState().setCurrentRide(data.ride);
    });

    this.socket.on('driver:arrived', (data) => {
      useRideStore.getState().setCurrentRide(data.ride);
    });

    this.socket.on('ride:started', (data) => {
      useRideStore.getState().setCurrentRide(data.ride);
    });

    this.socket.on('ride:completed', (data) => {
      useRideStore.getState().setCurrentRide(data.ride);
    });

    this.socket.on('ride:cancelled', (data) => {
      useRideStore.getState().setCurrentRide(null);
    });

    this.socket.on('driver:location', (data) => {
      useRideStore.getState().updateDriverLocation(data.location, data.eta);
    });
  }

  disconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  }

  subscribeToRide(rideId: string) {
    this.socket?.emit('subscribe_ride', { rideId });
  }

  unsubscribeFromRide(rideId: string) {
    this.socket?.emit('unsubscribe_ride', { rideId });
  }

  // Driver methods
  updateLocation(location: { lat: number; lng: number }, eta?: number) {
    this.socket?.emit('driver:location', { location, eta });
  }

  acceptRide(rideId: string) {
    this.socket?.emit('accept_ride', { rideId });
  }

  declineRide(rideId: string, reason?: string) {
    this.socket?.emit('decline_ride', { rideId, reason });
  }

  arrivedAtPickup(rideId: string) {
    this.socket?.emit('arrived_at_pickup', { rideId });
  }

  startRide(rideId: string) {
    this.socket?.emit('start_ride', { rideId });
  }

  completeRide(rideId: string) {
    this.socket?.emit('complete_ride', { rideId });
  }

  goOnline() {
    this.socket?.emit('set_status', { status: 'online' });
  }

  goOffline() {
    this.socket?.emit('set_status', { status: 'offline' });
  }

  // Chat methods
  sendMessage(rideId: string, message: string) {
    this.socket?.emit('chat:send', { rideId, message });
  }

  // Event listener helpers
  on(event: string, callback: (...args: any[]) => void) {
    this.socket?.on(event, callback);
  }

  off(event: string, callback?: (...args: any[]) => void) {
    if (callback) {
      this.socket?.off(event, callback);
    } else {
      this.socket?.off(event);
    }
  }
}

export const socketService = new SocketService();
