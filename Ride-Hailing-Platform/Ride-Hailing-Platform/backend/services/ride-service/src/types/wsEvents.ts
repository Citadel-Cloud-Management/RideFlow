// WebSocket Event Names - constants for use in code
export const WS_EVENTS = {
  // Client events
  SUBSCRIBE_RIDE: 'subscribe_ride',
  UNSUBSCRIBE_RIDE: 'unsubscribe_ride',
  LOCATION_UPDATE: 'location_update',
  CANCEL_RIDE: 'cancel_ride',
  RATE_RIDE: 'rate_ride',
  ACCEPT_RIDE: 'accept_ride',
  DECLINE_RIDE: 'decline_ride',
  START_RIDE: 'start_ride',
  COMPLETE_RIDE: 'complete_ride',
  ARRIVED: 'arrived',

  // Server events
  RIDE_UPDATE: 'ride_update',
  DRIVER_LOCATION: 'driver_location',
  RIDE_REQUEST: 'ride_request',
  ERROR: 'error',
  CONNECTED: 'connected',
  DRIVER_ASSIGNED: 'driver_assigned',
  DRIVER_ARRIVED: 'driver_arrived',
  RIDE_STARTED: 'ride_started',
  RIDE_COMPLETED: 'ride_completed',
  RIDE_CANCELLED: 'ride_cancelled',
  RIDE_ACCEPTED: 'ride_accepted',
} as const;

export type WSEventName = typeof WS_EVENTS[keyof typeof WS_EVENTS];
