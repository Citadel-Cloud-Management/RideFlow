/**
 * Test Data Generators for K6 Load Tests
 * Provides random and realistic test data for load testing scenarios
 */

import { randomIntBetween, randomItem } from 'https://jslib.k6.io/k6-utils/1.4.0/index.js';

// Sample locations for testing (latitude, longitude pairs)
const locations = {
  // New York City area
  nyc: [
    { lat: 40.7128, lng: -74.006, name: 'Manhattan' },
    { lat: 40.7614, lng: -73.9776, name: 'Midtown' },
    { lat: 40.7484, lng: -73.9857, name: 'Empire State' },
    { lat: 40.7527, lng: -73.9772, name: 'Grand Central' },
    { lat: 40.7589, lng: -73.9851, name: 'Times Square' },
    { lat: 40.7794, lng: -73.9632, name: 'Central Park' },
    { lat: 40.7061, lng: -74.0089, name: 'Wall Street' },
    { lat: 40.7282, lng: -73.7949, name: 'JFK Airport' },
    { lat: 40.7769, lng: -73.8739, name: 'LaGuardia' },
    { lat: 40.6892, lng: -74.0445, name: 'Statue of Liberty' },
  ],
  // San Francisco area
  sf: [
    { lat: 37.7749, lng: -122.4194, name: 'Downtown SF' },
    { lat: 37.7955, lng: -122.3937, name: 'Financial District' },
    { lat: 37.8024, lng: -122.4058, name: 'Fishermans Wharf' },
    { lat: 37.8199, lng: -122.4783, name: 'Golden Gate' },
    { lat: 37.7694, lng: -122.4862, name: 'Golden Gate Park' },
    { lat: 37.7879, lng: -122.4074, name: 'Union Square' },
    { lat: 37.6213, lng: -122.379, name: 'SFO Airport' },
  ],
  // Los Angeles area
  la: [
    { lat: 34.0522, lng: -118.2437, name: 'Downtown LA' },
    { lat: 34.0928, lng: -118.3287, name: 'Hollywood' },
    { lat: 34.0195, lng: -118.4912, name: 'Santa Monica' },
    { lat: 33.942, lng: -118.408, name: 'LAX Airport' },
    { lat: 34.1381, lng: -118.3534, name: 'Universal Studios' },
  ],
};

// Vehicle types
const vehicleTypes = ['economy', 'comfort', 'premium', 'xl', 'pool'];

// Payment methods
const paymentMethods = ['card', 'wallet', 'cash', 'paypal', 'apple_pay', 'google_pay'];

// Card brands for testing
const cardBrands = ['visa', 'mastercard', 'amex', 'discover'];

/**
 * Generate a random location within a city
 * @param {string} city - City code (nyc, sf, la)
 * @returns {object} - Location with lat/lng
 */
export function getRandomLocation(city = 'nyc') {
  const cityLocations = locations[city] || locations.nyc;
  return randomItem(cityLocations);
}

/**
 * Generate pickup and dropoff locations
 * @param {string} city - City code
 * @returns {object} - Pickup and dropoff locations
 */
export function getRouteLocations(city = 'nyc') {
  const cityLocations = locations[city] || locations.nyc;
  let pickup = randomItem(cityLocations);
  let dropoff = randomItem(cityLocations);

  // Ensure pickup and dropoff are different
  while (pickup.name === dropoff.name) {
    dropoff = randomItem(cityLocations);
  }

  return { pickup, dropoff };
}

/**
 * Generate random coordinates with slight variation
 * @param {number} baseLat - Base latitude
 * @param {number} baseLng - Base longitude
 * @param {number} variance - Variance in degrees
 * @returns {object} - Coordinates
 */
export function getVariedCoordinates(baseLat, baseLng, variance = 0.01) {
  return {
    lat: baseLat + (Math.random() - 0.5) * variance,
    lng: baseLng + (Math.random() - 0.5) * variance,
  };
}

/**
 * Generate a random vehicle type
 * @returns {string} - Vehicle type
 */
export function getRandomVehicleType() {
  return randomItem(vehicleTypes);
}

/**
 * Generate a random payment method
 * @returns {string} - Payment method
 */
export function getRandomPaymentMethod() {
  return randomItem(paymentMethods);
}

/**
 * Generate ride request payload
 * @param {string} city - City code
 * @returns {object} - Ride request data
 */
export function generateRideRequest(city = 'nyc') {
  const route = getRouteLocations(city);
  return {
    pickup: {
      latitude: route.pickup.lat,
      longitude: route.pickup.lng,
      address: `${route.pickup.name}, ${city.toUpperCase()}`,
    },
    dropoff: {
      latitude: route.dropoff.lat,
      longitude: route.dropoff.lng,
      address: `${route.dropoff.name}, ${city.toUpperCase()}`,
    },
    vehicleType: getRandomVehicleType(),
    paymentMethod: getRandomPaymentMethod(),
    passengers: randomIntBetween(1, 4),
    scheduledTime: null, // Immediate ride
  };
}

/**
 * Generate scheduled ride request
 * @param {string} city - City code
 * @param {number} hoursFromNow - Hours from now to schedule
 * @returns {object} - Scheduled ride request data
 */
export function generateScheduledRideRequest(city = 'nyc', hoursFromNow = 2) {
  const rideRequest = generateRideRequest(city);
  const scheduledTime = new Date();
  scheduledTime.setHours(scheduledTime.getHours() + hoursFromNow);
  rideRequest.scheduledTime = scheduledTime.toISOString();
  return rideRequest;
}

/**
 * Generate driver location update
 * @param {number} baseLat - Base latitude
 * @param {number} baseLng - Base longitude
 * @returns {object} - Location update data
 */
export function generateLocationUpdate(baseLat, baseLng) {
  const coords = getVariedCoordinates(baseLat, baseLng, 0.001);
  return {
    latitude: coords.lat,
    longitude: coords.lng,
    heading: randomIntBetween(0, 360),
    speed: randomIntBetween(0, 60),
    accuracy: randomIntBetween(5, 20),
    timestamp: new Date().toISOString(),
  };
}

/**
 * Generate a sequence of location updates simulating movement
 * @param {object} start - Starting coordinates
 * @param {object} end - Ending coordinates
 * @param {number} steps - Number of updates
 * @returns {array} - Array of location updates
 */
export function generateLocationPath(start, end, steps = 10) {
  const locations = [];
  const latStep = (end.lat - start.lat) / steps;
  const lngStep = (end.lng - start.lng) / steps;

  for (let i = 0; i <= steps; i++) {
    locations.push({
      latitude: start.lat + latStep * i + (Math.random() - 0.5) * 0.0001,
      longitude: start.lng + lngStep * i + (Math.random() - 0.5) * 0.0001,
      heading: randomIntBetween(0, 360),
      speed: randomIntBetween(10, 40),
      accuracy: randomIntBetween(5, 15),
      timestamp: new Date(Date.now() + i * 5000).toISOString(),
    });
  }

  return locations;
}

/**
 * Generate payment data
 * @param {number} amount - Payment amount
 * @returns {object} - Payment data
 */
export function generatePaymentData(amount) {
  const method = getRandomPaymentMethod();
  const data = {
    amount: amount || randomIntBetween(10, 100),
    currency: 'USD',
    method,
  };

  if (method === 'card') {
    data.card = {
      brand: randomItem(cardBrands),
      last4: String(randomIntBetween(1000, 9999)),
      expiryMonth: randomIntBetween(1, 12),
      expiryYear: randomIntBetween(2025, 2030),
    };
  }

  return data;
}

/**
 * Generate test credit card for payment testing
 * @returns {object} - Test card data
 */
export function generateTestCard() {
  const cards = [
    { number: '4242424242424242', brand: 'visa' },
    { number: '5555555555554444', brand: 'mastercard' },
    { number: '378282246310005', brand: 'amex' },
  ];
  const card = randomItem(cards);
  return {
    number: card.number,
    brand: card.brand,
    expiryMonth: randomIntBetween(1, 12),
    expiryYear: randomIntBetween(2025, 2030),
    cvc: String(randomIntBetween(100, 999)),
    holderName: `Test User ${randomIntBetween(1, 1000)}`,
  };
}

/**
 * Generate random rating
 * @returns {object} - Rating data
 */
export function generateRating() {
  return {
    rating: randomIntBetween(3, 5), // Mostly positive ratings
    comment: randomItem([
      'Great ride!',
      'Very professional driver',
      'Clean car, smooth ride',
      'On time pickup',
      'Pleasant experience',
      '',
      '',
    ]),
    categories: randomItem([
      ['navigation', 'cleanliness'],
      ['safety', 'professionalism'],
      ['punctuality'],
      [],
    ]),
  };
}

/**
 * Generate driver profile data
 * @param {number} vuId - Virtual user ID
 * @returns {object} - Driver profile data
 */
export function generateDriverProfile(vuId) {
  const vehicleModels = [
    'Toyota Camry',
    'Honda Accord',
    'Ford Fusion',
    'Chevrolet Malibu',
    'Hyundai Sonata',
    'Tesla Model 3',
    'BMW 3 Series',
  ];
  const colors = ['Black', 'White', 'Silver', 'Blue', 'Red', 'Gray'];

  return {
    vehicle: {
      make: vehicleModels[vuId % vehicleModels.length].split(' ')[0],
      model: vehicleModels[vuId % vehicleModels.length].split(' ')[1],
      year: randomIntBetween(2018, 2024),
      color: randomItem(colors),
      licensePlate: `TEST${String(vuId).padStart(4, '0')}`,
      type: getRandomVehicleType(),
    },
    documents: {
      driversLicense: `DL${String(vuId).padStart(8, '0')}`,
      insurance: `INS${String(vuId).padStart(8, '0')}`,
      registration: `REG${String(vuId).padStart(8, '0')}`,
    },
  };
}

/**
 * Generate unique ID
 * @returns {string} - Unique ID
 */
export function generateUniqueId() {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

export default {
  getRandomLocation,
  getRouteLocations,
  getVariedCoordinates,
  getRandomVehicleType,
  getRandomPaymentMethod,
  generateRideRequest,
  generateScheduledRideRequest,
  generateLocationUpdate,
  generateLocationPath,
  generatePaymentData,
  generateTestCard,
  generateRating,
  generateDriverProfile,
  generateUniqueId,
  locations,
  vehicleTypes,
  paymentMethods,
};
