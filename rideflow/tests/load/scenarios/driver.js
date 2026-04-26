import http from 'k6/http';
import { check, sleep } from 'k6';
import ws from 'k6/ws';
import {
  getConfig,
  getAuthHeaders,
  parseJsonResponse,
  wsConnectionSuccessRate,
  wsMessageLatency,
  totalLocationUpdates,
  randomSleep,
} from './helpers.js';

const config = getConfig();

/**
 * Update driver location via HTTP
 * @param {string} accessToken - Access token
 * @param {object} location - Location {lat, lng, heading, speed}
 * @returns {boolean} - Success status
 */
export function updateLocation(accessToken, location) {
  const payload = JSON.stringify({
    latitude: location.lat,
    longitude: location.lng,
    heading: location.heading || 0,
    speed: location.speed || 0,
    accuracy: location.accuracy || 10,
    timestamp: new Date().toISOString(),
  });

  const response = http.post(`${config.baseUrl}/api/v1/drivers/location`, payload, {
    headers: getAuthHeaders(accessToken),
    tags: { name: 'driver_location_update' },
  });

  const success = check(response, {
    'location update status is 200 or 204': (r) => r.status === 200 || r.status === 204,
  });

  if (success) {
    totalLocationUpdates.add(1);
  }

  return success;
}

/**
 * Set driver availability status
 * @param {string} accessToken - Access token
 * @param {boolean} available - Availability status
 * @returns {boolean} - Success status
 */
export function setAvailability(accessToken, available) {
  const payload = JSON.stringify({
    available: available,
    vehicleId: __ENV.TEST_VEHICLE_ID || 'test-vehicle-001',
  });

  const response = http.post(`${config.baseUrl}/api/v1/drivers/availability`, payload, {
    headers: getAuthHeaders(accessToken),
    tags: { name: 'driver_availability' },
  });

  const success = check(response, {
    'availability update status is 200': (r) => r.status === 200,
  });

  return success;
}

/**
 * Accept a ride request
 * @param {string} accessToken - Access token
 * @param {string} rideId - Ride ID
 * @returns {boolean} - Success status
 */
export function acceptRide(accessToken, rideId) {
  const response = http.post(`${config.baseUrl}/api/v1/drivers/rides/${rideId}/accept`, null, {
    headers: getAuthHeaders(accessToken),
    tags: { name: 'driver_accept_ride' },
  });

  const success = check(response, {
    'accept ride status is 200': (r) => r.status === 200,
  });

  return success;
}

/**
 * Decline a ride request
 * @param {string} accessToken - Access token
 * @param {string} rideId - Ride ID
 * @param {string} reason - Decline reason
 * @returns {boolean} - Success status
 */
export function declineRide(accessToken, rideId, reason = 'Too far') {
  const payload = JSON.stringify({
    reason: reason,
  });

  const response = http.post(`${config.baseUrl}/api/v1/drivers/rides/${rideId}/decline`, payload, {
    headers: getAuthHeaders(accessToken),
    tags: { name: 'driver_decline_ride' },
  });

  const success = check(response, {
    'decline ride status is 200 or 204': (r) => r.status === 200 || r.status === 204,
  });

  return success;
}

/**
 * Start a ride (arrived at pickup)
 * @param {string} accessToken - Access token
 * @param {string} rideId - Ride ID
 * @returns {boolean} - Success status
 */
export function startRide(accessToken, rideId) {
  const response = http.post(`${config.baseUrl}/api/v1/drivers/rides/${rideId}/start`, null, {
    headers: getAuthHeaders(accessToken),
    tags: { name: 'driver_start_ride' },
  });

  const success = check(response, {
    'start ride status is 200': (r) => r.status === 200,
  });

  return success;
}

/**
 * Complete a ride
 * @param {string} accessToken - Access token
 * @param {string} rideId - Ride ID
 * @returns {boolean} - Success status
 */
export function completeRide(accessToken, rideId) {
  const response = http.post(`${config.baseUrl}/api/v1/drivers/rides/${rideId}/complete`, null, {
    headers: getAuthHeaders(accessToken),
    tags: { name: 'driver_complete_ride' },
  });

  const success = check(response, {
    'complete ride status is 200': (r) => r.status === 200,
  });

  return success;
}

/**
 * Get pending ride requests
 * @param {string} accessToken - Access token
 * @returns {array|null} - Pending rides or null
 */
export function getPendingRides(accessToken) {
  const response = http.get(`${config.baseUrl}/api/v1/drivers/rides/pending`, {
    headers: getAuthHeaders(accessToken),
    tags: { name: 'driver_pending_rides' },
  });

  const success = check(response, {
    'pending rides status is 200': (r) => r.status === 200,
  });

  if (success) {
    const body = parseJsonResponse(response);
    return body.rides || body;
  }

  return null;
}

/**
 * WebSocket connection for real-time location updates
 * @param {string} accessToken - Access token
 * @param {number} duration - Duration in seconds
 */
export function locationWebSocketScenario(accessToken, duration = 60) {
  const wsUrl = `${config.wsUrl}/drivers/location?token=${accessToken}`;

  const response = ws.connect(wsUrl, { tags: { name: 'driver_ws_location' } }, function (socket) {
    const connectionStart = Date.now();
    let messageCount = 0;

    socket.on('open', function () {
      const connectionTime = Date.now() - connectionStart;
      wsConnectionSuccessRate.add(true);

      check(null, {
        'WebSocket connection established': () => true,
        'WebSocket connection time < 1s': () => connectionTime < 1000,
      });

      // Send initial location
      socket.send(
        JSON.stringify({
          type: 'location_update',
          data: {
            latitude: 40.7128 + Math.random() * 0.01,
            longitude: -74.006 + Math.random() * 0.01,
            heading: Math.random() * 360,
            speed: Math.random() * 60,
            timestamp: new Date().toISOString(),
          },
        })
      );
    });

    socket.on('message', function (message) {
      const messageStart = Date.now();
      messageCount++;

      try {
        const data = JSON.parse(message);

        check(data, {
          'WebSocket message has type': (d) => d.type !== undefined,
        });

        // Handle different message types
        if (data.type === 'ride_request') {
          // Simulate driver decision time
          sleep(randomSleep(1000, 3000));

          // Randomly accept or decline (80% accept rate)
          if (Math.random() < 0.8) {
            socket.send(
              JSON.stringify({
                type: 'ride_accept',
                rideId: data.rideId,
              })
            );
          } else {
            socket.send(
              JSON.stringify({
                type: 'ride_decline',
                rideId: data.rideId,
                reason: 'Too far',
              })
            );
          }
        } else if (data.type === 'ack') {
          wsMessageLatency.add(Date.now() - messageStart);
        }
      } catch (e) {
        console.error('Failed to parse WebSocket message:', e.message);
      }
    });

    socket.on('error', function (e) {
      wsConnectionSuccessRate.add(false);
      console.error('WebSocket error:', e.error());
    });

    socket.on('close', function () {
      check(null, {
        'WebSocket received messages': () => messageCount > 0,
      });
    });

    // Simulate driver location updates every 3 seconds
    const intervalId = setInterval(function () {
      socket.send(
        JSON.stringify({
          type: 'location_update',
          data: {
            latitude: 40.7128 + Math.random() * 0.01,
            longitude: -74.006 + Math.random() * 0.01,
            heading: Math.random() * 360,
            speed: Math.random() * 60,
            timestamp: new Date().toISOString(),
          },
        })
      );
      totalLocationUpdates.add(1);
    }, 3000);

    // Keep connection open for specified duration
    socket.setTimeout(function () {
      clearInterval(intervalId);
      socket.close();
    }, duration * 1000);
  });

  check(response, {
    'WebSocket connection status is 101': (r) => r && r.status === 101,
  });
}

/**
 * HTTP-based location update scenario (for environments without WebSocket)
 * @param {string} accessToken - Access token
 * @param {number} updateCount - Number of location updates
 */
export function httpLocationUpdateScenario(accessToken, updateCount = 20) {
  // Set driver as available
  setAvailability(accessToken, true);
  sleep(randomSleep(500, 1000));

  // Simulate location updates over time
  let currentLat = 40.7128;
  let currentLng = -74.006;

  for (let i = 0; i < updateCount; i++) {
    // Simulate movement
    currentLat += (Math.random() - 0.5) * 0.001;
    currentLng += (Math.random() - 0.5) * 0.001;

    updateLocation(accessToken, {
      lat: currentLat,
      lng: currentLng,
      heading: Math.random() * 360,
      speed: 20 + Math.random() * 40,
    });

    sleep(randomSleep(2000, 4000)); // Update every 2-4 seconds
  }

  // Set driver as unavailable when done
  setAvailability(accessToken, false);
}

/**
 * Complete driver ride lifecycle scenario
 * @param {string} accessToken - Access token
 * @param {string} rideId - Ride ID to process
 */
export function driverRideLifecycleScenario(accessToken, rideId) {
  // Accept the ride
  if (!acceptRide(accessToken, rideId)) {
    console.error('Failed to accept ride');
    return false;
  }

  // Simulate driving to pickup (with location updates)
  for (let i = 0; i < 5; i++) {
    updateLocation(accessToken, {
      lat: 40.7128 + (Math.random() - 0.5) * 0.01,
      lng: -74.006 + (Math.random() - 0.5) * 0.01,
      heading: Math.random() * 360,
      speed: 30 + Math.random() * 20,
    });
    sleep(randomSleep(2000, 4000));
  }

  // Arrive at pickup and start ride
  if (!startRide(accessToken, rideId)) {
    console.error('Failed to start ride');
    return false;
  }

  // Simulate trip (with location updates)
  for (let i = 0; i < 10; i++) {
    updateLocation(accessToken, {
      lat: 40.7128 + (Math.random() - 0.5) * 0.02,
      lng: -74.006 + (Math.random() - 0.5) * 0.02,
      heading: Math.random() * 360,
      speed: 25 + Math.random() * 35,
    });
    sleep(randomSleep(2000, 4000));
  }

  // Complete the ride
  if (!completeRide(accessToken, rideId)) {
    console.error('Failed to complete ride');
    return false;
  }

  return true;
}
