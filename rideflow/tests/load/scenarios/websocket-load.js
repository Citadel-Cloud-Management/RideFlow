/**
 * WebSocket Load Test
 * Tests real-time communication and location streaming
 * Target: 500 concurrent connections
 */

import ws from 'k6/ws';
import { sleep, check } from 'k6';
import { config, buildWsUrl } from '../k6.config.js';
import { registerUser, loginUser } from '../helpers/auth.js';
import { generateDriver, generateLocation, getRandomCity } from '../helpers/data.js';
import { checkWebSocket, checkWebSocketMessage } from '../helpers/checks.js';

export const options = {
  scenarios: {
    websocketLoad: config.scenarios.websocketLoad,
  },
  thresholds: {
    ...config.thresholds,
    'ws_connecting{scenario:websocket}': ['p(95)<1000'],
    'ws_session_duration{scenario:websocket}': ['avg>30000'],
  },
};

/**
 * Setup function
 */
export function setup() {
  console.log('Starting WebSocket Load Test');
  console.log(`Target: ${config.scenarios.websocketLoad.stages[2].target} connections`);

  return {
    startTime: Date.now(),
  };
}

/**
 * Main test function
 */
export default function (data) {
  // Setup driver or rider
  const isDriver = Math.random() > 0.3; // 70% drivers, 30% riders
  const user = isDriver ? setupDriver() : setupRider();

  if (!user || !user.accessToken) {
    console.error('Failed to setup user, skipping WebSocket test');
    return;
  }

  // Connect to WebSocket
  const wsUrl = buildWsUrl('/ws') + `?token=${user.accessToken}`;

  const response = ws.connect(wsUrl, { tags: { scenario: 'websocket' } }, function (socket) {
    socket.on('open', () => {
      console.log(`✓ WebSocket connected for ${user.email}`);

      // Subscribe to relevant channels
      subscribeToChannels(socket, user, isDriver);

      socket.setInterval(() => {
        // Send periodic heartbeat
        socket.send(JSON.stringify({ type: 'ping', timestamp: Date.now() }));
      }, 30000); // Every 30 seconds

      if (isDriver) {
        // Drivers send location updates every 3 seconds
        socket.setInterval(() => {
          sendLocationUpdate(socket, user);
        }, 3000);
      }
    });

    socket.on('message', (message) => {
      handleWebSocketMessage(socket, message, user, isDriver);
    });

    socket.on('close', () => {
      console.log(`✓ WebSocket closed for ${user.email}`);
    });

    socket.on('error', (e) => {
      console.error(`✗ WebSocket error for ${user.email}:`, e.error());
    });

    // Keep connection open for 60 seconds
    socket.setTimeout(() => {
      console.log(`Closing WebSocket for ${user.email}`);
      socket.close();
    }, 60000);
  });

  checkWebSocket(response);
}

/**
 * Setup driver
 */
function setupDriver() {
  const driverData = generateDriver();
  const registerResult = registerUser(driverData);

  if (!registerResult.success) {
    const loginResult = loginUser(driverData.email, driverData.password);
    if (loginResult.success) {
      return {
        ...driverData,
        accessToken: loginResult.accessToken,
        userId: loginResult.userId,
      };
    }
    return null;
  }

  return {
    ...driverData,
    accessToken: registerResult.accessToken,
    userId: registerResult.userId,
  };
}

/**
 * Setup rider
 */
function setupRider() {
  const userData = {
    email: `rider_${Date.now()}_${Math.random().toString(36).substr(2, 9)}@loadtest.com`,
    password: 'TestPassword123!',
    firstName: 'Test',
    lastName: 'Rider',
    phoneNumber: `+1${Math.floor(1000000000 + Math.random() * 9000000000)}`,
    role: 'rider',
  };

  const registerResult = registerUser(userData);

  if (!registerResult.success) {
    const loginResult = loginUser(userData.email, userData.password);
    if (loginResult.success) {
      return {
        ...userData,
        accessToken: loginResult.accessToken,
        userId: loginResult.userId,
      };
    }
    return null;
  }

  return {
    ...userData,
    accessToken: registerResult.accessToken,
    userId: registerResult.userId,
  };
}

/**
 * Subscribe to relevant channels
 */
function subscribeToChannels(socket, user, isDriver) {
  if (isDriver) {
    // Driver subscriptions
    socket.send(
      JSON.stringify({
        type: 'subscribe',
        channels: ['driver:ride-requests', 'driver:notifications', `driver:${user.userId}`],
      })
    );
    console.log(`✓ Driver subscribed to channels`);
  } else {
    // Rider subscriptions
    socket.send(
      JSON.stringify({
        type: 'subscribe',
        channels: ['rider:driver-location', 'rider:notifications', `rider:${user.userId}`],
      })
    );
    console.log(`✓ Rider subscribed to channels`);
  }
}

/**
 * Send location update via WebSocket
 */
function sendLocationUpdate(socket, user) {
  const city = getRandomCity();
  const location = generateLocation(city);

  const message = JSON.stringify({
    type: 'location:update',
    data: {
      userId: user.userId,
      latitude: location.latitude,
      longitude: location.longitude,
      timestamp: Date.now(),
      heading: Math.random() * 360,
      speed: 10 + Math.random() * 30,
    },
  });

  socket.send(message);
}

/**
 * Handle incoming WebSocket messages
 */
function handleWebSocketMessage(socket, message, user, isDriver) {
  try {
    const data = JSON.parse(message);
    const sentTime = data.timestamp;

    checkWebSocketMessage(data, sentTime);

    switch (data.type) {
      case 'pong':
        console.log(`✓ Heartbeat acknowledged`);
        break;

      case 'ride:request':
        if (isDriver) {
          console.log(`✓ Ride request received: ${data.data.rideId}`);
          // Simulate driver decision
          if (Math.random() > 0.5) {
            socket.send(
              JSON.stringify({
                type: 'ride:accept',
                data: { rideId: data.data.rideId },
              })
            );
          }
        }
        break;

      case 'ride:matched':
        console.log(`✓ Ride matched: ${data.data.rideId}`);
        break;

      case 'driver:location':
        if (!isDriver) {
          console.log(
            `✓ Driver location update: ${data.data.latitude}, ${data.data.longitude}`
          );
        }
        break;

      case 'ride:status':
        console.log(`✓ Ride status update: ${data.data.status}`);
        break;

      case 'notification':
        console.log(`✓ Notification received: ${data.data.message}`);
        break;

      case 'error':
        console.error(`✗ WebSocket error: ${data.message}`);
        break;

      default:
        console.log(`✓ Message received: ${data.type}`);
    }
  } catch (e) {
    console.error(`✗ Failed to parse WebSocket message: ${e.message}`);
  }
}

/**
 * Teardown function
 */
export function teardown(data) {
  const duration = (Date.now() - data.startTime) / 1000;
  console.log(`WebSocket Load Test completed in ${duration}s`);
}

/**
 * Stress test: Rapid message sending
 */
export function rapidMessageScenario() {
  const user = setupDriver();
  if (!user) return;

  const wsUrl = buildWsUrl('/ws') + `?token=${user.accessToken}`;

  const response = ws.connect(wsUrl, function (socket) {
    socket.on('open', () => {
      console.log('Starting rapid message test...');

      // Send 100 messages as fast as possible
      for (let i = 0; i < 100; i++) {
        socket.send(
          JSON.stringify({
            type: 'test:rapid',
            sequenceNumber: i,
            timestamp: Date.now(),
          })
        );
      }

      socket.setTimeout(() => {
        socket.close();
      }, 5000);
    });

    socket.on('message', (message) => {
      try {
        const data = JSON.parse(message);
        console.log(`Message ${data.sequenceNumber} acknowledged`);
      } catch (e) {
        // Ignore parse errors
      }
    });
  });

  checkWebSocket(response);
}

/**
 * Connection stability test
 */
export function connectionStabilityScenario() {
  const user = setupDriver();
  if (!user) return;

  const wsUrl = buildWsUrl('/ws') + `?token=${user.accessToken}`;

  const response = ws.connect(wsUrl, function (socket) {
    let messageCount = 0;
    let reconnectCount = 0;

    socket.on('open', () => {
      console.log(`✓ Connection established (attempt ${reconnectCount + 1})`);
    });

    socket.on('message', (message) => {
      messageCount++;
      if (messageCount % 100 === 0) {
        console.log(`Received ${messageCount} messages`);
      }
    });

    socket.on('close', () => {
      console.log(`Connection closed after ${messageCount} messages`);
    });

    socket.on('error', (e) => {
      console.error(`Connection error: ${e.error()}`);
      reconnectCount++;
    });

    // Send location updates continuously
    socket.setInterval(() => {
      sendLocationUpdate(socket, user);
    }, 3000);

    // Keep connection open for 5 minutes
    socket.setTimeout(() => {
      console.log(`Closing stable connection. Received ${messageCount} messages total.`);
      socket.close();
    }, 300000);
  });

  checkWebSocket(response);
}

/**
 * Multi-channel subscription test
 */
export function multiChannelScenario() {
  const user = setupDriver();
  if (!user) return;

  const wsUrl = buildWsUrl('/ws') + `?token=${user.accessToken}`;

  const response = ws.connect(wsUrl, function (socket) {
    socket.on('open', () => {
      // Subscribe to multiple channels
      const channels = [
        'driver:ride-requests',
        'driver:notifications',
        `driver:${user.userId}`,
        'system:announcements',
        'system:updates',
      ];

      socket.send(
        JSON.stringify({
          type: 'subscribe',
          channels: channels,
        })
      );

      console.log(`✓ Subscribed to ${channels.length} channels`);

      // Listen for messages from all channels
      socket.on('message', (message) => {
        try {
          const data = JSON.parse(message);
          console.log(`Message from channel: ${data.channel || 'unknown'}`);
        } catch (e) {
          // Ignore
        }
      });

      socket.setTimeout(() => {
        socket.close();
      }, 60000);
    });
  });

  checkWebSocket(response);
}
