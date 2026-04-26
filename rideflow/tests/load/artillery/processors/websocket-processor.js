/**
 * Artillery WebSocket Processor
 * Custom functions for WebSocket testing
 */

const crypto = require('crypto');

/**
 * Generate auth token for WebSocket connection
 */
function generateAuthToken(context, events, done) {
  const randomId = Math.floor(Math.random() * 100000);
  context.vars.userId = `user_${randomId}`;
  context.vars.email = `wstest${randomId}@rideflow.test`;

  // Generate mock JWT
  context.vars.authToken = generateMockJWT(context.vars.userId, 'rider');

  return done();
}

/**
 * Generate driver token for WebSocket connection
 */
function generateDriverToken(context, events, done) {
  const randomId = Math.floor(Math.random() * 100000);
  context.vars.driverId = `driver_${randomId}`;
  context.vars.driverEmail = `wsdriver${randomId}@rideflow.test`;

  context.vars.driverToken = generateMockJWT(context.vars.driverId, 'driver');

  return done();
}

/**
 * Generate mock JWT token
 */
function generateMockJWT(userId, role) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64');
  const payload = Buffer.from(JSON.stringify({
    userId,
    role,
    exp: Math.floor(Date.now() / 1000) + 3600,
  })).toString('base64');
  const signature = crypto.createHash('sha256').update(`${header}.${payload}`).digest('base64');

  return `${header}.${payload}.${signature}`;
}

/**
 * Track WebSocket message latency
 */
function trackMessageLatency(context, events, done) {
  const receivedTime = Date.now();
  const message = context.ws.message;

  try {
    const data = JSON.parse(message);
    if (data.timestamp) {
      const sentTime = new Date(data.timestamp).getTime();
      const latency = receivedTime - sentTime;

      events.emit('histogram', 'ws_message_latency', latency);

      if (latency > 1000) {
        events.emit('counter', 'high_latency_messages', 1);
      }
    }
  } catch (e) {
    // Ignore parsing errors
  }

  return done();
}

/**
 * Handle connection establishment
 */
function onConnect(context, events, done) {
  events.emit('counter', 'ws_connections_established', 1);
  console.log(`WebSocket connected for user ${context.vars.userId || context.vars.driverId}`);
  return done();
}

/**
 * Handle connection close
 */
function onClose(context, events, done) {
  events.emit('counter', 'ws_connections_closed', 1);
  return done();
}

/**
 * Handle WebSocket errors
 */
function onError(context, events, done) {
  events.emit('counter', 'ws_errors', 1);
  console.error('WebSocket error occurred');
  return done();
}

/**
 * Track message types
 */
function trackMessageType(context, events, done) {
  try {
    const message = context.ws.message;
    const data = JSON.parse(message);

    if (data.type) {
      events.emit('counter', `ws_message_type_${data.type}`, 1);
    }
  } catch (e) {
    events.emit('counter', 'ws_message_parse_errors', 1);
  }

  return done();
}

/**
 * Simulate location update
 */
function generateLocationUpdate(context, events, done) {
  context.vars.latitude = (Math.random() * 0.1 + 37.7).toFixed(6);
  context.vars.longitude = (Math.random() * 0.1 - 122.5).toFixed(6);
  context.vars.heading = Math.floor(Math.random() * 360);
  context.vars.speed = (Math.random() * 60).toFixed(2);

  return done();
}

/**
 * Validate WebSocket response
 */
function validateWebSocketMessage(context, events, done) {
  try {
    const message = context.ws.message;
    const data = JSON.parse(message);

    // Track acknowledgments
    if (data.type === 'ack') {
      events.emit('counter', 'ws_acks_received', 1);
    }

    // Track ride updates
    if (data.type === 'ride_update') {
      events.emit('counter', 'ride_updates_received', 1);
    }

    // Track driver location updates
    if (data.type === 'driver_location') {
      events.emit('counter', 'driver_locations_received', 1);
    }

    // Track notifications
    if (data.type === 'notification') {
      events.emit('counter', 'notifications_received', 1);
    }

  } catch (e) {
    console.error('Error validating WebSocket message:', e.message);
  }

  return done();
}

/**
 * Generate random ride request
 */
function generateRideRequest(context, events, done) {
  const pickupLat = Math.random() * 0.1 + 37.7;
  const pickupLng = Math.random() * 0.1 - 122.5;

  context.vars.rideRequest = {
    type: 'ride_request',
    userId: context.vars.userId,
    pickupLocation: {
      latitude: pickupLat.toFixed(6),
      longitude: pickupLng.toFixed(6),
    },
    dropoffLocation: {
      latitude: (pickupLat + Math.random() * 0.05).toFixed(6),
      longitude: (pickupLng + Math.random() * 0.05).toFixed(6),
    },
    vehicleType: ['economy', 'comfort', 'premium'][Math.floor(Math.random() * 3)],
    timestamp: new Date().toISOString(),
  };

  return done();
}

/**
 * Track connection duration
 */
function trackConnectionDuration(context, events, done) {
  if (context.vars._wsConnectTime) {
    const duration = Date.now() - context.vars._wsConnectTime;
    events.emit('histogram', 'ws_connection_duration', duration);
  } else {
    context.vars._wsConnectTime = Date.now();
  }

  return done();
}

/**
 * Simulate heartbeat/ping
 */
function generateHeartbeat(context, events, done) {
  context.vars.heartbeat = {
    type: 'ping',
    timestamp: new Date().toISOString(),
  };

  events.emit('counter', 'ws_heartbeats_sent', 1);

  return done();
}

module.exports = {
  generateAuthToken,
  generateDriverToken,
  trackMessageLatency,
  onConnect,
  onClose,
  onError,
  trackMessageType,
  generateLocationUpdate,
  validateWebSocketMessage,
  generateRideRequest,
  trackConnectionDuration,
  generateHeartbeat,
};
