/**
 * Artillery Authentication Processor
 * Custom functions for authentication and test data generation
 */

const crypto = require('crypto');

/**
 * Generate random user credentials and login
 */
function generateAuthToken(context, events, done) {
  const randomId = Math.floor(Math.random() * 100000);
  context.vars.email = `loadtest${randomId}@rideflow.test`;
  context.vars.password = 'Test@123456';
  context.vars.userId = `user_${randomId}`;

  // Generate a mock token for scenarios that don't require real auth
  if (process.env.USE_MOCK_AUTH === 'true') {
    context.vars.authToken = generateMockJWT(context.vars.userId, 'rider');
  }

  return done();
}

/**
 * Generate driver credentials and token
 */
function generateDriverToken(context, events, done) {
  const randomId = Math.floor(Math.random() * 100000);
  context.vars.driverEmail = `driver${randomId}@rideflow.test`;
  context.vars.driverPassword = 'Driver@123456';
  context.vars.driverId = `driver_${randomId}`;

  if (process.env.USE_MOCK_AUTH === 'true') {
    context.vars.driverToken = generateMockJWT(context.vars.driverId, 'driver');
  }

  return done();
}

/**
 * Generate mock JWT token (for testing without real auth)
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
 * Log pricing response for analysis
 */
function logPricingResponse(req, res, context, events, done) {
  if (res.statusCode === 200 && res.body) {
    try {
      const body = JSON.parse(res.body);
      if (body.surgeMultiplier && body.surgeMultiplier > 1.5) {
        console.log(`High surge detected: ${body.surgeMultiplier}x at ${new Date().toISOString()}`);
        events.emit('counter', 'high_surge_events', 1);
      }
    } catch (e) {
      // Ignore parsing errors
    }
  }
  return done();
}

/**
 * Generate random location within bounds
 */
function generateLocation(context, events, done) {
  context.vars.latitude = (Math.random() * 0.1 + 37.7).toFixed(6);
  context.vars.longitude = (Math.random() * 0.1 - 122.5).toFixed(6);
  return done();
}

/**
 * Generate realistic ride request data
 */
function generateRideRequest(context, events, done) {
  const pickupLat = Math.random() * 0.1 + 37.7;
  const pickupLng = Math.random() * 0.1 - 122.5;
  const dropoffLat = pickupLat + (Math.random() * 0.05 - 0.025);
  const dropoffLng = pickupLng + (Math.random() * 0.05 - 0.025);

  context.vars.pickupLocation = {
    latitude: pickupLat.toFixed(6),
    longitude: pickupLng.toFixed(6),
  };
  context.vars.dropoffLocation = {
    latitude: dropoffLat.toFixed(6),
    longitude: dropoffLng.toFixed(6),
  };

  const vehicleTypes = ['economy', 'comfort', 'premium', 'xl', 'pool'];
  context.vars.vehicleType = vehicleTypes[Math.floor(Math.random() * vehicleTypes.length)];
  context.vars.passengers = Math.floor(Math.random() * 4) + 1;

  return done();
}

/**
 * Track request duration
 */
function beforeRequest(req, context, events, done) {
  context.vars._startTime = Date.now();
  return done();
}

function afterResponse(req, res, context, events, done) {
  if (context.vars._startTime) {
    const duration = Date.now() - context.vars._startTime;
    events.emit('histogram', 'request_duration', duration);

    // Track slow requests
    if (duration > 1000) {
      events.emit('counter', 'slow_requests', 1);
    }
  }
  return done();
}

/**
 * Validate response data
 */
function validateResponse(req, res, context, events, done) {
  if (res.statusCode >= 500) {
    events.emit('counter', 'server_errors', 1);
    console.error(`Server error: ${res.statusCode} on ${req.url}`);
  } else if (res.statusCode >= 400) {
    events.emit('counter', 'client_errors', 1);
  } else if (res.statusCode >= 200 && res.statusCode < 300) {
    events.emit('counter', 'successful_requests', 1);
  }

  return done();
}

/**
 * Simulate payment processing delay
 */
function simulatePaymentDelay(context, events, done) {
  // Simulate external payment provider latency
  const delay = Math.random() * 500 + 200; // 200-700ms
  setTimeout(() => done(), delay);
}

/**
 * Generate test payment method
 */
function generatePaymentMethod(context, events, done) {
  const cardNumbers = [
    '4242424242424242', // Visa
    '5555555555554444', // Mastercard
    '378282246310005',  // Amex
  ];

  context.vars.cardNumber = cardNumbers[Math.floor(Math.random() * cardNumbers.length)];
  context.vars.expiryMonth = Math.floor(Math.random() * 12) + 1;
  context.vars.expiryYear = 2025 + Math.floor(Math.random() * 5);
  context.vars.cvv = String(Math.floor(Math.random() * 900) + 100);

  return done();
}

/**
 * Custom metric tracking
 */
function trackCustomMetric(metricName, value) {
  return function(context, events, done) {
    events.emit('histogram', metricName, value);
    return done();
  };
}

module.exports = {
  generateAuthToken,
  generateDriverToken,
  logPricingResponse,
  generateLocation,
  generateRideRequest,
  beforeRequest,
  afterResponse,
  validateResponse,
  simulatePaymentDelay,
  generatePaymentMethod,
  trackCustomMetric,
};
