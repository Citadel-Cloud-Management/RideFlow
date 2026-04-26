/**
 * Test Data Generator for K6 Load Tests
 * Provides realistic test data for various scenarios
 */

import { randomString, randomIntBetween, randomItem } from 'k6';

/**
 * Generate random email address
 * @param {string} prefix - Email prefix
 * @returns {string} Email address
 */
export function generateEmail(prefix = 'user') {
  const timestamp = Date.now();
  const random = randomString(8);
  return `${prefix}_${timestamp}_${random}@loadtest.rideflow.com`;
}

/**
 * Generate random phone number
 * @returns {string} Phone number in E.164 format
 */
export function generatePhoneNumber() {
  const areaCode = randomIntBetween(200, 999);
  const prefix = randomIntBetween(200, 999);
  const lineNumber = randomIntBetween(1000, 9999);
  return `+1${areaCode}${prefix}${lineNumber}`;
}

/**
 * Generate random password
 * @returns {string} Secure password
 */
export function generatePassword() {
  const upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const lower = 'abcdefghijklmnopqrstuvwxyz';
  const numbers = '0123456789';
  const special = '!@#$%^&*()_+-=[]{}|;:,.<>?';

  const chars = upper + lower + numbers + special;
  let password = '';

  // Ensure at least one of each type
  password += upper[randomIntBetween(0, upper.length - 1)];
  password += lower[randomIntBetween(0, lower.length - 1)];
  password += numbers[randomIntBetween(0, numbers.length - 1)];
  password += special[randomIntBetween(0, special.length - 1)];

  // Fill the rest (total 12-16 characters)
  const length = randomIntBetween(12, 16);
  for (let i = password.length; i < length; i++) {
    password += chars[randomIntBetween(0, chars.length - 1)];
  }

  return password;
}

/**
 * Generate user data
 * @param {string} role - User role (rider/driver)
 * @returns {Object} User data
 */
export function generateUser(role = 'rider') {
  const firstNames = [
    'James', 'Mary', 'John', 'Patricia', 'Robert', 'Jennifer', 'Michael', 'Linda',
    'William', 'Elizabeth', 'David', 'Barbara', 'Richard', 'Susan', 'Joseph', 'Jessica',
    'Thomas', 'Sarah', 'Charles', 'Karen', 'Christopher', 'Nancy', 'Daniel', 'Lisa',
  ];

  const lastNames = [
    'Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Garcia', 'Miller', 'Davis',
    'Rodriguez', 'Martinez', 'Hernandez', 'Lopez', 'Gonzalez', 'Wilson', 'Anderson', 'Thomas',
    'Taylor', 'Moore', 'Jackson', 'Martin', 'Lee', 'Perez', 'Thompson', 'White',
  ];

  return {
    email: generateEmail(role),
    password: generatePassword(),
    firstName: randomItem(firstNames),
    lastName: randomItem(lastNames),
    phoneNumber: generatePhoneNumber(),
    role: role,
  };
}

/**
 * Generate driver data with additional fields
 * @returns {Object} Driver data
 */
export function generateDriver() {
  const vehicleTypes = ['sedan', 'suv', 'van', 'luxury'];
  const vehicleMakes = ['Toyota', 'Honda', 'Ford', 'Chevrolet', 'BMW', 'Mercedes', 'Tesla'];
  const vehicleColors = ['Black', 'White', 'Silver', 'Blue', 'Red', 'Gray'];

  const baseData = generateUser('driver');

  return {
    ...baseData,
    licenseNumber: `DL${randomString(10, '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ')}`,
    vehicleType: randomItem(vehicleTypes),
    vehicleMake: randomItem(vehicleMakes),
    vehicleModel: `Model ${randomIntBetween(1, 10)}`,
    vehicleYear: randomIntBetween(2015, 2024),
    vehicleColor: randomItem(vehicleColors),
    licensePlate: `${randomString(3, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ')}${randomIntBetween(100, 999)}`,
    insuranceNumber: `INS-${randomString(12, '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ')}`,
  };
}

/**
 * Generate random location within a city bounds
 * @param {string} city - City name
 * @returns {Object} Location coordinates
 */
export function generateLocation(city = 'default') {
  // City bounds (approximate)
  const cityBounds = {
    default: { lat: [40.7, 40.8], lng: [-74.0, -73.9] }, // New York
    newyork: { lat: [40.7, 40.8], lng: [-74.0, -73.9] },
    lagos: { lat: [6.4, 6.6], lng: [3.3, 3.5] },
    london: { lat: [51.4, 51.6], lng: [-0.2, 0.0] },
    toronto: { lat: [43.6, 43.8], lng: [-79.5, -79.3] },
  };

  const bounds = cityBounds[city.toLowerCase()] || cityBounds.default;

  const lat = bounds.lat[0] + Math.random() * (bounds.lat[1] - bounds.lat[0]);
  const lng = bounds.lng[0] + Math.random() * (bounds.lng[1] - bounds.lng[0]);

  return {
    latitude: parseFloat(lat.toFixed(6)),
    longitude: parseFloat(lng.toFixed(6)),
  };
}

/**
 * Generate ride request data
 * @param {string} city - City name
 * @returns {Object} Ride request data
 */
export function generateRideRequest(city = 'default') {
  const vehicleTypes = ['economy', 'comfort', 'premium', 'xl'];
  const paymentMethods = ['card', 'wallet', 'cash'];

  const pickup = generateLocation(city);
  const dropoff = generateLocation(city);

  return {
    pickupLocation: {
      latitude: pickup.latitude,
      longitude: pickup.longitude,
      address: `${randomIntBetween(1, 999)} Main St, ${city}`,
    },
    dropoffLocation: {
      latitude: dropoff.latitude,
      longitude: dropoff.longitude,
      address: `${randomIntBetween(1, 999)} Second Ave, ${city}`,
    },
    vehicleType: randomItem(vehicleTypes),
    paymentMethod: randomItem(paymentMethods),
    scheduledTime: null, // Immediate ride
    passengers: randomIntBetween(1, 4),
    notes: Math.random() > 0.7 ? 'Please wait at the entrance' : '',
  };
}

/**
 * Generate payment data
 * @returns {Object} Payment data
 */
export function generatePaymentMethod() {
  const cardTypes = ['visa', 'mastercard', 'amex'];

  return {
    type: 'card',
    cardNumber: `4${randomString(15, '0123456789')}`, // Test Visa card
    expiryMonth: randomIntBetween(1, 12),
    expiryYear: randomIntBetween(2024, 2030),
    cvv: randomString(3, '0123456789'),
    cardholderName: 'Test User',
    cardType: randomItem(cardTypes),
  };
}

/**
 * Generate rating and review
 * @returns {Object} Rating data
 */
export function generateRating() {
  const comments = [
    'Great ride!',
    'Very professional driver',
    'Clean car, smooth ride',
    'Arrived on time',
    'Excellent service',
    'Safe driver',
    'Would recommend',
    '',
  ];

  const rating = randomIntBetween(3, 5); // Bias towards positive ratings

  return {
    rating,
    comment: rating >= 4 ? randomItem(comments) : 'Could be better',
    tip: rating === 5 && Math.random() > 0.5 ? randomIntBetween(2, 10) : 0,
  };
}

/**
 * Generate realistic location update path
 * @param {Object} start - Start location
 * @param {Object} end - End location
 * @param {number} steps - Number of steps
 * @returns {Array} Array of location points
 */
export function generateLocationPath(start, end, steps = 10) {
  const path = [];

  for (let i = 0; i <= steps; i++) {
    const progress = i / steps;
    const lat = start.latitude + (end.latitude - start.latitude) * progress;
    const lng = start.longitude + (end.longitude - start.longitude) * progress;

    // Add some randomness to simulate real movement
    const noise = 0.0001;
    const noisyLat = lat + (Math.random() - 0.5) * noise;
    const noisyLng = lng + (Math.random() - 0.5) * noise;

    path.push({
      latitude: parseFloat(noisyLat.toFixed(6)),
      longitude: parseFloat(noisyLng.toFixed(6)),
      timestamp: Date.now() + (i * 3000), // 3 seconds between updates
    });
  }

  return path;
}

/**
 * Generate scheduled ride time
 * @param {number} hoursAhead - Hours in the future
 * @returns {string} ISO timestamp
 */
export function generateScheduledTime(hoursAhead = null) {
  const hours = hoursAhead || randomIntBetween(1, 24);
  const scheduledTime = new Date(Date.now() + hours * 60 * 60 * 1000);
  return scheduledTime.toISOString();
}

/**
 * Generate promo code
 * @returns {string} Promo code
 */
export function generatePromoCode() {
  const codes = [
    'WELCOME10',
    'RIDE20',
    'NEWUSER',
    'SAVE15',
    'FIRSTRIDE',
  ];

  return Math.random() > 0.5 ? randomItem(codes) : null;
}

/**
 * Generate driver status data
 * @returns {Object} Driver status
 */
export function generateDriverStatus() {
  const statuses = ['available', 'busy', 'offline'];
  const weights = [0.6, 0.3, 0.1]; // 60% available, 30% busy, 10% offline

  const random = Math.random();
  let cumulative = 0;

  for (let i = 0; i < statuses.length; i++) {
    cumulative += weights[i];
    if (random <= cumulative) {
      return statuses[i];
    }
  }

  return 'available';
}

/**
 * Create batch of test users
 * @param {number} count - Number of users to generate
 * @param {string} role - User role
 * @returns {Array} Array of user data
 */
export function generateUserBatch(count, role = 'rider') {
  const users = [];
  for (let i = 0; i < count; i++) {
    users.push(role === 'driver' ? generateDriver() : generateUser(role));
  }
  return users;
}

/**
 * Get random city for testing
 * @returns {string} City name
 */
export function getRandomCity() {
  const cities = ['newyork', 'lagos', 'london', 'toronto'];
  return randomItem(cities);
}

export default {
  generateEmail,
  generatePhoneNumber,
  generatePassword,
  generateUser,
  generateDriver,
  generateLocation,
  generateRideRequest,
  generatePaymentMethod,
  generateRating,
  generateLocationPath,
  generateScheduledTime,
  generatePromoCode,
  generateDriverStatus,
  generateUserBatch,
  getRandomCity,
};
