/**
 * Driver Operations Load Test
 * Tests driver-specific operations including location updates
 * Target: 200 VUs, 15 minutes sustained load
 */

import http from 'k6/http';
import { sleep } from 'k6';
import { config, buildUrl } from '../k6.config.js';
import { registerUser, loginUser, getAuthHeaders } from '../helpers/auth.js';
import {
  generateDriver,
  generateLocation,
  generateLocationPath,
  getRandomCity,
} from '../helpers/data.js';
import {
  checkResponse,
  checkDriverStatus,
  checkLocationUpdate,
  checkRideCreation,
} from '../helpers/checks.js';

export const options = {
  scenarios: {
    driverOperations: config.scenarios.driverOperations,
  },
  thresholds: {
    ...config.thresholds,
    'http_req_duration{scenario:driver-ops}': ['p(95)<300'],
    'http_req_failed{scenario:driver-ops}': ['rate<0.01'],
    'http_req_duration{operation:location-update}': ['p(95)<100'],
  },
};

/**
 * Setup function
 */
export function setup() {
  console.log('Starting Driver Operations Load Test');
  console.log(`Target: ${config.scenarios.driverOperations.stages[2].target} VUs`);

  return {
    startTime: Date.now(),
  };
}

/**
 * Main test function
 */
export default function (data) {
  // Step 1: Setup driver account
  const driver = setupDriver();
  if (!driver || !driver.accessToken) {
    console.error('Failed to setup driver, skipping iteration');
    return;
  }

  sleep(1);

  // Step 2: Complete driver profile
  completeDriverProfile(driver);

  sleep(2);

  // Step 3: Go online
  goOnline(driver);

  sleep(1);

  // Step 4: Start sending location updates (simulate driving)
  const city = getRandomCity();
  const drivingDuration = 60; // 60 seconds of driving
  simulateDriving(driver, city, drivingDuration);

  sleep(2);

  // Step 5: Check for ride requests
  const rideRequest = checkForRideRequests(driver);

  if (rideRequest) {
    // Step 6: Accept and complete ride
    handleRideRequest(driver, rideRequest);
  }

  sleep(3);

  // Step 7: Continue location updates
  simulateDriving(driver, city, 30);

  sleep(2);

  // Step 8: Go offline
  goOffline(driver);

  sleep(1);

  // Step 9: View earnings
  viewEarnings(driver);

  sleep(2);
}

/**
 * Setup driver account
 */
function setupDriver() {
  const driverData = generateDriver();
  const registerResult = registerUser(driverData);

  if (!registerResult.success) {
    // Try to login if registration fails
    const loginResult = loginUser(driverData.email, driverData.password);
    if (loginResult.success) {
      return {
        ...driverData,
        accessToken: loginResult.accessToken,
        refreshToken: loginResult.refreshToken,
        userId: loginResult.userId,
      };
    }
    return null;
  }

  return {
    ...driverData,
    accessToken: registerResult.accessToken,
    refreshToken: registerResult.refreshToken,
    userId: registerResult.userId,
  };
}

/**
 * Complete driver profile with vehicle and license info
 */
function completeDriverProfile(driver) {
  const payload = JSON.stringify({
    licenseNumber: driver.licenseNumber,
    vehicle: {
      type: driver.vehicleType,
      make: driver.vehicleMake,
      model: driver.vehicleModel,
      year: driver.vehicleYear,
      color: driver.vehicleColor,
      licensePlate: driver.licensePlate,
    },
    insurance: {
      provider: 'State Farm',
      policyNumber: driver.insuranceNumber,
      expiryDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
    },
  });

  const params = {
    headers: getAuthHeaders(driver.accessToken),
    tags: { endpoint: 'driver', operation: 'complete-profile' },
  };

  const response = http.put(buildUrl('/api/drivers/profile'), payload, params);

  const result = checkResponse(response, 200, 'driver profile update');

  if (result) {
    console.log(`✓ Driver profile completed: ${driver.email}`);
  }

  return result;
}

/**
 * Set driver status to online
 */
function goOnline(driver) {
  const currentLocation = generateLocation(getRandomCity());

  const payload = JSON.stringify({
    status: 'available',
    currentLocation,
  });

  const params = {
    headers: getAuthHeaders(driver.accessToken),
    tags: { endpoint: 'driver', operation: 'go-online' },
  };

  const response = http.post(buildUrl('/api/drivers/status'), payload, params);

  const result = checkDriverStatus(response);

  if (result) {
    console.log(`✓ Driver online: ${driver.email}`);
    driver.currentLocation = currentLocation;
  }

  return result;
}

/**
 * Set driver status to offline
 */
function goOffline(driver) {
  const payload = JSON.stringify({
    status: 'offline',
  });

  const params = {
    headers: getAuthHeaders(driver.accessToken),
    tags: { endpoint: 'driver', operation: 'go-offline' },
  };

  const response = http.post(buildUrl('/api/drivers/status'), payload, params);

  const result = checkDriverStatus(response);

  if (result) {
    console.log(`✓ Driver offline: ${driver.email}`);
  }

  return result;
}

/**
 * Simulate driving with location updates every 3 seconds
 */
function simulateDriving(driver, city, durationSeconds) {
  const startLocation = driver.currentLocation || generateLocation(city);
  const endLocation = generateLocation(city);

  const updates = Math.floor(durationSeconds / 3);
  const path = generateLocationPath(startLocation, endLocation, updates);

  console.log(`Simulating ${durationSeconds}s of driving with ${path.length} location updates`);

  path.forEach((location, index) => {
    updateLocation(driver, location);

    // Update driver's current location
    driver.currentLocation = location;

    // Wait 3 seconds between updates (or remaining time)
    if (index < path.length - 1) {
      sleep(3);
    }
  });
}

/**
 * Update driver location
 */
function updateLocation(driver, location) {
  const payload = JSON.stringify({
    latitude: location.latitude,
    longitude: location.longitude,
    timestamp: location.timestamp || Date.now(),
    heading: Math.random() * 360, // Random heading
    speed: 10 + Math.random() * 30, // 10-40 km/h
  });

  const params = {
    headers: getAuthHeaders(driver.accessToken),
    tags: { endpoint: 'location', operation: 'location-update' },
  };

  const response = http.post(buildUrl('/api/drivers/location'), payload, params);

  return checkLocationUpdate(response);
}

/**
 * Check for available ride requests
 */
function checkForRideRequests(driver) {
  const params = {
    headers: getAuthHeaders(driver.accessToken),
    tags: { endpoint: 'driver', operation: 'check-requests' },
  };

  const response = http.get(buildUrl('/api/drivers/ride-requests'), params);

  const result = checkResponse(response, 200, 'check ride requests');

  if (result) {
    try {
      const body = response.json();
      if (body.requests && body.requests.length > 0) {
        const rideRequest = body.requests[0];
        console.log(`✓ Ride request found: ${rideRequest.id}`);
        return rideRequest;
      }
    } catch (e) {
      console.error('Error parsing ride requests:', e.message);
    }
  }

  return null;
}

/**
 * Handle ride request (accept and complete)
 */
function handleRideRequest(driver, rideRequest) {
  // Accept ride
  const accepted = acceptRideRequest(driver, rideRequest.id);

  if (!accepted) {
    console.error('Failed to accept ride request');
    return;
  }

  sleep(2);

  // Navigate to pickup
  console.log('Navigating to pickup...');
  const pickupLocation = {
    latitude: rideRequest.pickupLocation.latitude,
    longitude: rideRequest.pickupLocation.longitude,
  };
  simulateDriving(driver, getRandomCity(), 30);

  sleep(1);

  // Arrive at pickup
  arriveAtPickup(driver, rideRequest.id);

  sleep(2);

  // Start ride
  startRide(driver, rideRequest.id);

  sleep(5);

  // Drive to destination
  console.log('Driving to destination...');
  simulateDriving(driver, getRandomCity(), 60);

  sleep(1);

  // Complete ride
  completeRide(driver, rideRequest.id);

  sleep(1);
}

/**
 * Accept ride request
 */
function acceptRideRequest(driver, rideId) {
  const params = {
    headers: getAuthHeaders(driver.accessToken),
    tags: { endpoint: 'driver', operation: 'accept-ride' },
  };

  const response = http.post(buildUrl(`/api/drivers/rides/${rideId}/accept`), null, params);

  const result = checkResponse(response, 200, 'accept ride');

  if (result) {
    console.log(`✓ Ride accepted: ${rideId}`);
  }

  return result;
}

/**
 * Arrive at pickup location
 */
function arriveAtPickup(driver, rideId) {
  const params = {
    headers: getAuthHeaders(driver.accessToken),
    tags: { endpoint: 'driver', operation: 'arrive-pickup' },
  };

  const response = http.post(buildUrl(`/api/drivers/rides/${rideId}/arrive`), null, params);

  const result = checkResponse(response, 200, 'arrive at pickup');

  if (result) {
    console.log(`✓ Arrived at pickup: ${rideId}`);
  }

  return result;
}

/**
 * Start ride
 */
function startRide(driver, rideId) {
  const params = {
    headers: getAuthHeaders(driver.accessToken),
    tags: { endpoint: 'driver', operation: 'start-ride' },
  };

  const response = http.post(buildUrl(`/api/drivers/rides/${rideId}/start`), null, params);

  const result = checkResponse(response, 200, 'start ride');

  if (result) {
    console.log(`✓ Ride started: ${rideId}`);
  }

  return result;
}

/**
 * Complete ride
 */
function completeRide(driver, rideId) {
  const payload = JSON.stringify({
    endLocation: driver.currentLocation,
  });

  const params = {
    headers: getAuthHeaders(driver.accessToken),
    tags: { endpoint: 'driver', operation: 'complete-ride' },
  };

  const response = http.post(buildUrl(`/api/drivers/rides/${rideId}/complete`), payload, params);

  const result = checkResponse(response, 200, 'complete ride');

  if (result) {
    console.log(`✓ Ride completed: ${rideId}`);
  }

  return result;
}

/**
 * View driver earnings
 */
function viewEarnings(driver) {
  const params = {
    headers: getAuthHeaders(driver.accessToken),
    tags: { endpoint: 'driver', operation: 'view-earnings' },
  };

  const response = http.get(buildUrl('/api/drivers/earnings'), params);

  const result = checkResponse(response, 200, 'view earnings');

  if (result) {
    try {
      const body = response.json();
      console.log(`✓ Earnings: $${body.totalEarnings || 0}`);
    } catch (e) {
      console.error('Error parsing earnings:', e.message);
    }
  }

  return result;
}

/**
 * Get driver statistics
 */
function getDriverStats(driver) {
  const params = {
    headers: getAuthHeaders(driver.accessToken),
    tags: { endpoint: 'driver', operation: 'get-stats' },
  };

  const response = http.get(buildUrl('/api/drivers/stats'), params);

  return checkResponse(response, 200, 'get driver stats');
}

/**
 * Teardown function
 */
export function teardown(data) {
  const duration = (Date.now() - data.startTime) / 1000;
  console.log(`Driver Operations Load Test completed in ${duration}s`);
}

/**
 * High-frequency location update scenario
 */
export function highFrequencyLocationScenario() {
  const driver = setupDriver();
  if (!driver) return;

  goOnline(driver);

  // Send location updates every second for 1 minute
  const city = getRandomCity();
  for (let i = 0; i < 60; i++) {
    const location = generateLocation(city);
    updateLocation(driver, location);
    sleep(1);
  }

  goOffline(driver);
}
