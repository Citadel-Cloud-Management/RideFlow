/**
 * Real-time Location Updates Load Test
 * Tests WebSocket connections and location update streaming under load
 */

import { check, sleep, group } from 'k6';
import { Counter, Rate, Trend, Gauge } from 'k6/metrics';
import ws from 'k6/ws';
import http from 'k6/http';
import { randomIntBetween } from 'https://jslib.k6.io/k6-utils/1.4.0/index.js';
import { config, endpoints, headers, getAuthHeaders } from './config.js';
import { setupAuth } from './utils/auth.js';
import { generateLocationUpdate, generateLocationPath, getRandomLocation, getRouteLocations } from './utils/data.js';

// Custom metrics
const wsConnectDuration = new Trend('ws_connect_duration', true);
const wsMessageLatency = new Trend('ws_message_latency', true);
const locationUpdateLatency = new Trend('location_update_latency', true);
const wsConnectionsActive = new Gauge('ws_connections_active');
const wsMessagesReceived = new Counter('ws_messages_received');
const wsMessagesSent = new Counter('ws_messages_sent');
const wsConnectionErrors = new Counter('ws_connection_errors');
const wsSuccessRate = new Rate('ws_success_rate');
const httpLocationUpdates = new Counter('http_location_updates');

// Test configuration
export const options = {
  scenarios: {
    // WebSocket connection test
    websocket_connections: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '1m', target: 50 },
        { duration: '3m', target: 200 },
        { duration: '2m', target: 200 },
        { duration: '2m', target: 100 },
        { duration: '1m', target: 0 },
      ],
      exec: 'websocketConnectionTest',
      gracefulRampDown: '30s',
    },
    // HTTP location updates (fallback or mobile clients)
    http_location_updates: {
      executor: 'constant-arrival-rate',
      rate: 100,
      timeUnit: '1s',
      duration: '8m',
      preAllocatedVUs: 200,
      exec: 'httpLocationUpdateTest',
      startTime: '30s',
    },
    // Location tracking subscription
    location_tracking: {
      executor: 'constant-vus',
      vus: 30,
      duration: '7m',
      exec: 'locationTrackingTest',
      startTime: '1m',
    },
    // High-frequency updates (simulating driver movement)
    high_frequency_updates: {
      executor: 'constant-vus',
      vus: 50,
      duration: '5m',
      exec: 'highFrequencyUpdateTest',
      startTime: '2m',
    },
  },
  thresholds: {
    ws_connect_duration: ['p(95)<2000', 'p(99)<5000'],
    ws_message_latency: ['p(95)<100', 'p(99)<200'],
    location_update_latency: ['p(95)<300', 'p(99)<500'],
    ws_success_rate: ['rate>0.90'],
    ws_messages_sent: ['count>0'],
    ws_messages_received: ['count>0'],
  },
};

// Store tokens per VU
const vuTokens = {};

// Setup function
export function setup() {
  console.log('Starting Real-time Location Updates Load Test');
  console.log(`Target WebSocket: ${config.wsUrl}`);
  console.log(`Target HTTP: ${config.apiGatewayUrl}`);

  // Verify HTTP fallback is available
  const healthCheck = http.get(`${config.apiGatewayUrl}${endpoints.health}`);
  console.log(`Health check: ${healthCheck.status}`);

  return {
    startTime: new Date().toISOString(),
    wsUrl: config.wsUrl,
    locationWsUrl: config.locationWsUrl,
  };
}

// Helper to get auth token for driver
function getDriverToken() {
  const vuId = __VU;
  const key = `driver_${vuId}`;
  if (!vuTokens[key]) {
    const auth = setupAuth(vuId + 10000, 'driver');
    if (auth && auth.accessToken) {
      vuTokens[key] = auth.accessToken;
    }
  }
  return vuTokens[key];
}

// Helper to get auth token for rider
function getRiderToken() {
  const vuId = __VU;
  const key = `rider_${vuId}`;
  if (!vuTokens[key]) {
    const auth = setupAuth(vuId, 'rider');
    if (auth && auth.accessToken) {
      vuTokens[key] = auth.accessToken;
    }
  }
  return vuTokens[key];
}

// WebSocket connection test
export function websocketConnectionTest() {
  const token = getDriverToken();
  if (!token) {
    console.error(`VU ${__VU}: Could not obtain auth token`);
    return;
  }

  const wsUrl = `${config.wsUrl}?token=${token}`;
  const startLocation = getRandomLocation('nyc');

  group('WebSocket Connection Test', () => {
    const startTime = Date.now();

    const res = ws.connect(wsUrl, {}, function (socket) {
      wsConnectDuration.add(Date.now() - startTime);
      wsConnectionsActive.add(1);

      socket.on('open', () => {
        wsSuccessRate.add(1);

        // Send authentication message
        const authMessage = JSON.stringify({
          type: 'auth',
          token: token,
        });
        socket.send(authMessage);
        wsMessagesSent.add(1);

        // Subscribe to location updates channel
        const subscribeMessage = JSON.stringify({
          type: 'subscribe',
          channel: 'driver_location',
          driverId: `driver_${__VU}`,
        });
        socket.send(subscribeMessage);
        wsMessagesSent.add(1);
      });

      socket.on('message', (data) => {
        const receiveTime = Date.now();
        wsMessagesReceived.add(1);

        try {
          const message = JSON.parse(data);
          if (message.timestamp) {
            const latency = receiveTime - new Date(message.timestamp).getTime();
            wsMessageLatency.add(Math.abs(latency));
          }

          // Handle different message types
          switch (message.type) {
            case 'auth_success':
              // Authentication successful
              break;
            case 'location_update':
              // Location update received
              break;
            case 'ping':
              // Respond to ping
              socket.send(JSON.stringify({ type: 'pong' }));
              wsMessagesSent.add(1);
              break;
          }
        } catch (e) {
          // Non-JSON message
        }
      });

      socket.on('error', (e) => {
        wsConnectionErrors.add(1);
        wsSuccessRate.add(0);
        console.error(`WebSocket error: ${e.error()}`);
      });

      socket.on('close', () => {
        wsConnectionsActive.add(-1);
      });

      // Send location updates periodically
      const updateInterval = setInterval(() => {
        const locationData = generateLocationUpdate(startLocation.lat, startLocation.lng);
        const updateMessage = JSON.stringify({
          type: 'location_update',
          ...locationData,
          timestamp: new Date().toISOString(),
        });
        socket.send(updateMessage);
        wsMessagesSent.add(1);
      }, 5000);

      // Keep connection alive for random duration
      socket.setTimeout(() => {
        clearInterval(updateInterval);
        socket.close();
      }, randomIntBetween(30000, 60000));
    });

    check(res, {
      'WebSocket connected successfully': (r) => r && r.status === 101,
    });
  });

  sleep(randomIntBetween(5, 10));
}

// HTTP location update test (fallback mechanism)
export function httpLocationUpdateTest() {
  const token = getDriverToken();
  if (!token) {
    return;
  }

  const authHeaders = getAuthHeaders(token);
  const location = getRandomLocation('nyc');

  group('HTTP Location Update', () => {
    const locationData = generateLocationUpdate(location.lat, location.lng);
    const startTime = Date.now();

    const response = http.post(
      `${config.apiGatewayUrl}${endpoints.location.update}`,
      JSON.stringify(locationData),
      {
        headers: authHeaders,
        tags: { name: 'httpLocationUpdate' },
      }
    );

    locationUpdateLatency.add(Date.now() - startTime);

    const success = check(response, {
      'location update returns success': (r) =>
        r.status === 200 || r.status === 201 || r.status === 204,
      'location update response time < 300ms': (r) => r.timings.duration < 300,
    });

    if (success) {
      httpLocationUpdates.add(1);
    }
  });

  sleep(randomIntBetween(3, 8));
}

// Location tracking test (rider tracking driver)
export function locationTrackingTest() {
  const riderToken = getRiderToken();
  if (!riderToken) {
    return;
  }

  const wsUrl = `${config.wsUrl}?token=${riderToken}`;
  // Simulate tracking a random ride
  const rideId = `ride_${__VU}_${__ITER}`;

  group('Location Tracking Test', () => {
    const startTime = Date.now();

    const res = ws.connect(wsUrl, {}, function (socket) {
      wsConnectDuration.add(Date.now() - startTime);

      socket.on('open', () => {
        // Subscribe to ride location updates
        const subscribeMessage = JSON.stringify({
          type: 'subscribe',
          channel: 'ride_location',
          rideId: rideId,
        });
        socket.send(subscribeMessage);
        wsMessagesSent.add(1);
      });

      let updatesReceived = 0;

      socket.on('message', (data) => {
        wsMessagesReceived.add(1);
        updatesReceived++;

        try {
          const message = JSON.parse(data);
          if (message.type === 'location_update') {
            check(message, {
              'location update has coordinates': (m) =>
                m.latitude !== undefined && m.longitude !== undefined,
              'location update has timestamp': (m) => m.timestamp !== undefined,
            });
          }
        } catch (e) {
          // Non-JSON message
        }
      });

      socket.on('error', (e) => {
        wsConnectionErrors.add(1);
      });

      // Track for 20-40 seconds
      socket.setTimeout(() => {
        check(null, {
          'received location updates': () => updatesReceived > 0,
        });
        socket.close();
      }, randomIntBetween(20000, 40000));
    });

    check(res, {
      'tracking WebSocket connected': (r) => r && r.status === 101,
    });
  });

  sleep(randomIntBetween(10, 20));
}

// High-frequency location updates (simulating active ride)
export function highFrequencyUpdateTest() {
  const token = getDriverToken();
  if (!token) {
    return;
  }

  const route = getRouteLocations('nyc');
  const locationPath = generateLocationPath(
    { lat: route.pickup.lat, lng: route.pickup.lng },
    { lat: route.dropoff.lat, lng: route.dropoff.lng },
    20
  );

  group('High Frequency Update Test', () => {
    const wsUrl = `${config.wsUrl}?token=${token}`;
    const startTime = Date.now();

    const res = ws.connect(wsUrl, {}, function (socket) {
      wsConnectDuration.add(Date.now() - startTime);
      let locationIndex = 0;

      socket.on('open', () => {
        // Authenticate
        socket.send(JSON.stringify({
          type: 'auth',
          token: token,
        }));
        wsMessagesSent.add(1);

        // Start high-frequency updates (every 2 seconds)
        const updateInterval = setInterval(() => {
          if (locationIndex >= locationPath.length) {
            clearInterval(updateInterval);
            socket.close();
            return;
          }

          const location = locationPath[locationIndex];
          const updateMessage = JSON.stringify({
            type: 'location_update',
            latitude: location.latitude,
            longitude: location.longitude,
            heading: location.heading,
            speed: location.speed,
            accuracy: location.accuracy,
            timestamp: new Date().toISOString(),
          });

          const sendTime = Date.now();
          socket.send(updateMessage);
          wsMessagesSent.add(1);

          locationIndex++;
        }, 2000);
      });

      socket.on('message', (data) => {
        wsMessagesReceived.add(1);

        try {
          const message = JSON.parse(data);
          if (message.type === 'ack' && message.sentAt) {
            // Calculate round-trip latency
            const latency = Date.now() - new Date(message.sentAt).getTime();
            wsMessageLatency.add(latency);
          }
        } catch (e) {
          // Non-JSON message
        }
      });

      socket.on('error', (e) => {
        wsConnectionErrors.add(1);
      });

      // Timeout after path completion + buffer
      socket.setTimeout(() => {
        socket.close();
      }, (locationPath.length + 2) * 2000);
    });

    check(res, {
      'high-frequency WebSocket connected': (r) => r && r.status === 101,
    });
  });

  sleep(randomIntBetween(5, 10));
}

// Batch location update test (for offline sync)
export function batchLocationUpdateTest() {
  const token = getDriverToken();
  if (!token) {
    return;
  }

  const authHeaders = getAuthHeaders(token);
  const location = getRandomLocation('nyc');

  group('Batch Location Update Test', () => {
    // Generate batch of location updates (simulating offline queue)
    const batchSize = randomIntBetween(10, 50);
    const locations = [];
    const baseTime = Date.now() - batchSize * 5000; // Start from past

    for (let i = 0; i < batchSize; i++) {
      const loc = generateLocationUpdate(location.lat, location.lng);
      loc.timestamp = new Date(baseTime + i * 5000).toISOString();
      locations.push(loc);
    }

    const startTime = Date.now();

    const response = http.post(
      `${config.apiGatewayUrl}${endpoints.location.update}/batch`,
      JSON.stringify({ locations }),
      {
        headers: authHeaders,
        tags: { name: 'batchLocationUpdate' },
      }
    );

    locationUpdateLatency.add(Date.now() - startTime);

    check(response, {
      'batch update returns success': (r) =>
        r.status === 200 || r.status === 201 || r.status === 204,
      'batch update handles multiple locations': (r) => {
        try {
          const body = JSON.parse(r.body);
          return body.processed === batchSize || body.accepted === batchSize;
        } catch {
          return true; // Accept if no detailed response
        }
      },
    });
  });

  sleep(randomIntBetween(5, 10));
}

// Default function - mixed WebSocket and HTTP
export default function () {
  if (__VU % 3 === 0) {
    httpLocationUpdateTest();
  } else {
    websocketConnectionTest();
  }
}

// Teardown
export function teardown(data) {
  console.log('Real-time Location Updates Load Test Complete');
  console.log(`Started: ${data.startTime}`);
  console.log(`Finished: ${new Date().toISOString()}`);
  console.log(`WebSocket URL: ${data.wsUrl}`);
}
