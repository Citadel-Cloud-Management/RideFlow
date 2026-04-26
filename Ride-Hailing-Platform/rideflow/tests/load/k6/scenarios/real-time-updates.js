/**
 * Real-Time Updates Load Test
 * Tests: WebSocket connections and message throughput for live updates
 */

import ws from 'k6/ws';
import { check, sleep, group } from 'k6';
import { Trend, Rate, Counter } from 'k6/metrics';
import http from 'k6/http';
import { getEnvironment, getProfile } from '../config.js';
import { getThresholds } from '../thresholds.js';
import {
  createHeaders,
  parseJsonResponse,
  randomBetween,
  sleepWithJitter,
} from '../lib/helpers.js';
import { generateUser, generateCoordinate } from '../lib/data-generator.js';
import { testDataConfig } from '../config.js';

// Custom metrics
const wsConnectionDuration = new Trend('ws_connection_duration', true);
const wsMessageLatency = new Trend('ws_message_latency', true);
const notificationDeliveryDuration = new Trend('notification_delivery_duration', true);
const locationUpdateLatency = new Trend('location_update_latency', true);
const wsConnectionSuccess = new Rate('ws_connection_success');
const wsErrors = new Counter('ws_errors');
const messagesReceived = new Counter('ws_messages_received');
const messagesSent = new Counter('ws_messages_sent');

// Test configuration
const env = getEnvironment();
const profile = getProfile();

export const options = {
  scenarios: {
    realTimeUpdates: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: profile.stages || [
        { duration: '1m', target: 100 },
        { duration: '5m', target: 100 },
        { duration: '1m', target: 0 },
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: getThresholds('realTimeUpdates'),
};

/**
 * Setup function
 */
export function setup() {
  console.log('Starting Real-Time Updates Load Test');

  const users = [];
  for (let i = 0; i < 100; i++) {
    const user = generateUser(true);

    // Register and login
    http.post(
      `${env.authService}/api/auth/register`,
      JSON.stringify({
        email: user.email,
        password: user.password,
        firstName: user.firstName,
        lastName: user.lastName,
        phoneNumber: user.phoneNumber,
        role: 'rider',
      }),
      { headers: createHeaders() }
    );

    const loginRes = http.post(
      `${env.authService}/api/auth/login`,
      JSON.stringify({ email: user.email, password: user.password }),
      { headers: createHeaders() }
    );

    if (loginRes.status === 200) {
      const loginBody = parseJsonResponse(loginRes);
      user.token = loginBody.accessToken;
      users.push(user);
    }
  }

  return { users, geoBounds: testDataConfig.geoBounds };
}

/**
 * Main test function
 */
export default function(data) {
  const user = data.users[__VU % data.users.length];

  if (!user.token) {
    console.error('User token not available');
    return;
  }

  const wsUrl = `${env.wsEndpoint}/ws?token=${user.token}`;
  const connectionStart = Date.now();

  // Establish WebSocket connection
  const res = ws.connect(wsUrl, { tags: { name: 'RealTimeUpdates' } }, function(socket) {
    const connectionTime = Date.now() - connectionStart;
    wsConnectionDuration.add(connectionTime);
    wsConnectionSuccess.add(1);

    console.log(`WebSocket connected in ${connectionTime}ms for user ${user.email}`);

    // Handle incoming messages
    socket.on('open', () => {
      console.log('WebSocket connection opened');

      // Subscribe to ride updates
      const subscribeMessage = JSON.stringify({
        type: 'subscribe',
        channels: ['ride_updates', 'driver_location', 'notifications'],
        userId: user.id,
      });

      socket.send(subscribeMessage);
      messagesSent.add(1);
    });

    socket.on('message', (message) => {
      messagesReceived.add(1);

      try {
        const data = JSON.parse(message);
        const messageLatency = Date.now() - new Date(data.timestamp || Date.now()).getTime();

        wsMessageLatency.add(messageLatency);

        // Handle different message types
        switch (data.type) {
          case 'driver_location':
            locationUpdateLatency.add(messageLatency);
            break;
          case 'notification':
            notificationDeliveryDuration.add(messageLatency);
            break;
          case 'ride_status':
            // Acknowledge ride status update
            socket.send(JSON.stringify({
              type: 'ack',
              messageId: data.messageId,
            }));
            messagesSent.add(1);
            break;
        }
      } catch (e) {
        console.error('Error parsing message:', e);
        wsErrors.add(1);
      }
    });

    socket.on('error', (e) => {
      console.error('WebSocket error:', e);
      wsErrors.add(1);
    });

    socket.on('close', () => {
      console.log('WebSocket connection closed');
    });

    // Simulate user activity
    const activityDuration = randomBetween(30, 180); // 30-180 seconds
    const activityEnd = Date.now() + activityDuration * 1000;

    // Send periodic location updates
    const locationUpdateInterval = setInterval(() => {
      if (Date.now() >= activityEnd) {
        clearInterval(locationUpdateInterval);
        socket.close();
        return;
      }

      const location = generateCoordinate(data.geoBounds);
      const locationMessage = JSON.stringify({
        type: 'location_update',
        userId: user.id,
        latitude: location.latitude,
        longitude: location.longitude,
        timestamp: new Date().toISOString(),
      });

      socket.send(locationMessage);
      messagesSent.add(1);
    }, randomBetween(3, 5) * 1000);

    // Send periodic heartbeat
    const heartbeatInterval = setInterval(() => {
      if (Date.now() >= activityEnd) {
        clearInterval(heartbeatInterval);
        return;
      }

      socket.send(JSON.stringify({
        type: 'ping',
        timestamp: new Date().toISOString(),
      }));
      messagesSent.add(1);
    }, 30000); // Every 30 seconds

    // Simulate ride request
    sleep(randomBetween(5, 15));

    if (socket.readyState === ws.READY_STATE_OPEN) {
      const rideRequestMessage = JSON.stringify({
        type: 'ride_request',
        userId: user.id,
        pickupLocation: generateCoordinate(data.geoBounds),
        dropoffLocation: generateCoordinate(data.geoBounds),
        vehicleType: 'economy',
        timestamp: new Date().toISOString(),
      });

      socket.send(rideRequestMessage);
      messagesSent.add(1);
    }

    // Wait for activity duration
    while (Date.now() < activityEnd) {
      sleep(1);

      // Randomly send status check
      if (Math.random() < 0.1 && socket.readyState === ws.READY_STATE_OPEN) {
        socket.send(JSON.stringify({
          type: 'status_check',
          timestamp: new Date().toISOString(),
        }));
        messagesSent.add(1);
      }
    }

    // Clean up intervals
    clearInterval(locationUpdateInterval);
    clearInterval(heartbeatInterval);

    // Close connection gracefully
    socket.close();
  });

  // Check WebSocket response
  check(res, {
    'WebSocket connection established': (r) => r && r.status === 101,
  });

  if (!res || res.status !== 101) {
    wsConnectionSuccess.add(0);
    wsErrors.add(1);
  }

  sleepWithJitter(randomBetween(5, 15), 0.3);
}

/**
 * Test HTTP-based real-time updates (polling fallback)
 */
export function testPollingFallback(user, env) {
  group('Polling Fallback', () => {
    // Simulate clients that can't use WebSocket
    for (let i = 0; i < 10; i++) {
      const pollRes = http.get(
        `${env.rideService}/api/rides/updates?userId=${user.id}&since=${Date.now() - 5000}`,
        { headers: createHeaders(user.token) }
      );

      check(pollRes, {
        'polling successful': (r) => r.status === 200,
      });

      sleep(randomBetween(3, 5));
    }
  });
}

/**
 * Teardown function
 */
export function teardown(data) {
  console.log('Real-Time Updates Load Test completed');
  console.log(`Total users tested: ${data.users.length}`);
}
