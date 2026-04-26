import { useState, useEffect, useCallback, useRef } from 'react';
import { socketService, WS_EVENTS, DriverLocation, RideUpdate } from '../services/socket';
import { useAuthStore } from '../store/authStore';

export interface RideTrackingState {
  isConnected: boolean;
  isLoading: boolean;
  error: string | null;
  ride: RideUpdate['ride'] | null;
  driverLocation: DriverLocation | null;
  eta: number | null;
  rideStatus: string | null;
}

export interface UseRideTrackingReturn extends RideTrackingState {
  subscribeToRide: (rideId: string) => void;
  unsubscribeFromRide: () => void;
  cancelRide: (reason?: string) => void;
  rateRide: (rating: number, review?: string) => void;
  refreshStatus: () => void;
}

export function useRideTracking(rideId?: string): UseRideTrackingReturn {
  const { token } = useAuthStore();
  const [state, setState] = useState<RideTrackingState>({
    isConnected: false,
    isLoading: false,
    error: null,
    ride: null,
    driverLocation: null,
    eta: null,
    rideStatus: null,
  });

  const currentRideIdRef = useRef<string | null>(null);

  // Connect to WebSocket
  useEffect(() => {
    if (!token) return;

    const connect = async () => {
      try {
        setState(prev => ({ ...prev, isLoading: true, error: null }));
        await socketService.connect(token);
        setState(prev => ({ ...prev, isConnected: true, isLoading: false }));
      } catch (error: any) {
        setState(prev => ({
          ...prev,
          isLoading: false,
          error: error.message || 'Failed to connect',
        }));
      }
    };

    connect();

    return () => {
      if (currentRideIdRef.current) {
        socketService.unsubscribeFromRide(currentRideIdRef.current);
      }
    };
  }, [token]);

  // Set up event listeners
  useEffect(() => {
    const unsubscribers: Array<() => void> = [];

    // Connection status
    unsubscribers.push(
      socketService.on('connection_status', (data: { connected: boolean; reason?: string }) => {
        setState(prev => ({
          ...prev,
          isConnected: data.connected,
          error: data.connected ? null : data.reason || 'Disconnected',
        }));
      })
    );

    // Ride updates
    unsubscribers.push(
      socketService.on<RideUpdate>(WS_EVENTS.RIDE_UPDATE, (data) => {
        setState(prev => ({
          ...prev,
          ride: data.ride,
          rideStatus: data.ride.status,
        }));
      })
    );

    // Driver location updates
    unsubscribers.push(
      socketService.on<DriverLocation>(WS_EVENTS.DRIVER_LOCATION, (data) => {
        setState(prev => ({
          ...prev,
          driverLocation: data,
          eta: data.eta,
        }));
      })
    );

    // Driver assigned
    unsubscribers.push(
      socketService.on<{ ride: any; driver: any }>(WS_EVENTS.DRIVER_ASSIGNED, (data) => {
        setState(prev => ({
          ...prev,
          ride: { ...prev.ride, ...data.ride, driver: data.driver } as any,
          rideStatus: 'driver_assigned',
        }));
      })
    );

    // Driver approaching
    unsubscribers.push(
      socketService.on<{ distance: number }>(WS_EVENTS.DRIVER_APPROACHING, (data) => {
        // Notify user that driver is approaching
        console.log('Driver approaching:', data.distance, 'meters away');
      })
    );

    // Driver arrived
    unsubscribers.push(
      socketService.on<RideUpdate>(WS_EVENTS.DRIVER_ARRIVED, (data) => {
        setState(prev => ({
          ...prev,
          ride: data.ride,
          rideStatus: 'driver_arrived',
        }));
      })
    );

    // Ride started
    unsubscribers.push(
      socketService.on<RideUpdate>(WS_EVENTS.RIDE_STARTED, (data) => {
        setState(prev => ({
          ...prev,
          ride: data.ride,
          rideStatus: 'in_progress',
        }));
      })
    );

    // Ride completed
    unsubscribers.push(
      socketService.on<RideUpdate>(WS_EVENTS.RIDE_COMPLETED, (data) => {
        setState(prev => ({
          ...prev,
          ride: data.ride,
          rideStatus: 'completed',
        }));
      })
    );

    // Ride cancelled
    unsubscribers.push(
      socketService.on<{ ride: any; cancelledBy: string; reason?: string }>(
        WS_EVENTS.RIDE_CANCELLED,
        (data) => {
          setState(prev => ({
            ...prev,
            ride: data.ride,
            rideStatus: 'cancelled',
            error: `Ride cancelled by ${data.cancelledBy}${data.reason ? `: ${data.reason}` : ''}`,
          }));
        }
      )
    );

    // Errors
    unsubscribers.push(
      socketService.on<{ message: string }>(WS_EVENTS.ERROR, (data) => {
        setState(prev => ({
          ...prev,
          error: data.message,
        }));
      })
    );

    // Start ping interval for connection health
    const stopPing = socketService.startPingInterval(30000);
    unsubscribers.push(stopPing);

    return () => {
      unsubscribers.forEach(unsub => unsub());
    };
  }, []);

  // Auto-subscribe to ride if rideId provided
  useEffect(() => {
    if (rideId && state.isConnected) {
      subscribeToRide(rideId);
    }
  }, [rideId, state.isConnected]);

  // ============================================
  // ACTIONS
  // ============================================

  const subscribeToRide = useCallback((id: string) => {
    if (currentRideIdRef.current) {
      socketService.unsubscribeFromRide(currentRideIdRef.current);
    }
    currentRideIdRef.current = id;
    socketService.subscribeToRide(id);
    setState(prev => ({ ...prev, isLoading: true }));
  }, []);

  const unsubscribeFromRide = useCallback(() => {
    if (currentRideIdRef.current) {
      socketService.unsubscribeFromRide(currentRideIdRef.current);
      currentRideIdRef.current = null;
    }
    setState(prev => ({
      ...prev,
      ride: null,
      driverLocation: null,
      eta: null,
      rideStatus: null,
    }));
  }, []);

  const cancelRide = useCallback((reason?: string) => {
    if (currentRideIdRef.current) {
      socketService.cancelRide(currentRideIdRef.current, reason);
    }
  }, []);

  const rateRide = useCallback((rating: number, review?: string) => {
    if (currentRideIdRef.current) {
      socketService.rateRide(currentRideIdRef.current, rating, review);
    }
  }, []);

  const refreshStatus = useCallback(() => {
    if (currentRideIdRef.current) {
      socketService.getRideStatus(currentRideIdRef.current);
    }
  }, []);

  return {
    ...state,
    subscribeToRide,
    unsubscribeFromRide,
    cancelRide,
    rateRide,
    refreshStatus,
  };
}
