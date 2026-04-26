/**
 * Test Data Generator
 * Generates realistic test data for load testing
 */

import { randomBetween, randomItem, generateUUID } from './helpers.js';

/**
 * Generate random coordinate within bounds
 */
export function generateCoordinate(bounds) {
  return {
    latitude: randomBetween(bounds.minLat, bounds.maxLat),
    longitude: randomBetween(bounds.minLng, bounds.maxLng),
  };
}

/**
 * Generate realistic phone number
 */
export function generatePhoneNumber() {
  const areaCode = Math.floor(randomBetween(200, 999));
  const prefix = Math.floor(randomBetween(200, 999));
  const lineNumber = Math.floor(randomBetween(1000, 9999));
  return `+1${areaCode}${prefix}${lineNumber}`;
}

/**
 * Generate random email
 */
export function generateEmail(prefix = 'loadtest') {
  const randomStr = Math.random().toString(36).substring(7);
  return `${prefix}.${randomStr}@rideflow-test.com`;
}

/**
 * Generate random name
 */
export function generateName() {
  const firstNames = ['John', 'Jane', 'Michael', 'Sarah', 'David', 'Emma', 'Robert', 'Lisa', 'William', 'Maria'];
  const lastNames = ['Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Garcia', 'Miller', 'Davis', 'Rodriguez', 'Martinez'];

  return {
    firstName: randomItem(firstNames),
    lastName: randomItem(lastNames),
  };
}

/**
 * Generate random user data
 */
export function generateUser(includeAuth = true) {
  const name = generateName();
  const userId = generateUUID();

  const user = {
    id: userId,
    email: generateEmail('user'),
    firstName: name.firstName,
    lastName: name.lastName,
    phoneNumber: generatePhoneNumber(),
    role: 'rider',
  };

  if (includeAuth) {
    user.password = 'Test@123456';
  }

  return user;
}

/**
 * Generate random driver data
 */
export function generateDriver(bounds) {
  const name = generateName();
  const driverId = generateUUID();

  return {
    id: driverId,
    email: generateEmail('driver'),
    firstName: name.firstName,
    lastName: name.lastName,
    phoneNumber: generatePhoneNumber(),
    role: 'driver',
    vehicleInfo: {
      make: randomItem(['Toyota', 'Honda', 'Ford', 'Chevrolet', 'Tesla', 'BMW']),
      model: randomItem(['Camry', 'Accord', 'F-150', 'Malibu', 'Model 3', 'X5']),
      year: Math.floor(randomBetween(2018, 2024)),
      color: randomItem(['Black', 'White', 'Silver', 'Blue', 'Red', 'Gray']),
      licensePlate: generateLicensePlate(),
      vehicleType: randomItem(['economy', 'comfort', 'premium', 'xl']),
    },
    currentLocation: generateCoordinate(bounds),
    isAvailable: true,
    rating: randomBetween(4.5, 5.0),
    totalRides: Math.floor(randomBetween(100, 5000)),
  };
}

/**
 * Generate license plate
 */
export function generateLicensePlate() {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const numbers = '0123456789';

  let plate = '';
  for (let i = 0; i < 3; i++) {
    plate += letters.charAt(Math.floor(Math.random() * letters.length));
  }
  for (let i = 0; i < 4; i++) {
    plate += numbers.charAt(Math.floor(Math.random() * numbers.length));
  }

  return plate;
}

/**
 * Generate ride request
 */
export function generateRideRequest(bounds, userId, vehicleType = null) {
  const pickup = generateCoordinate(bounds);
  const dropoff = generateCoordinate(bounds);

  return {
    userId,
    pickupLocation: pickup,
    dropoffLocation: dropoff,
    vehicleType: vehicleType || randomItem(['economy', 'comfort', 'premium', 'xl', 'pool']),
    passengers: Math.floor(randomBetween(1, 4)),
    scheduledTime: null, // Immediate ride
    paymentMethodId: generateUUID(),
    specialRequests: randomItem([null, 'Quiet ride please', 'Help with luggage', 'Pet friendly']),
  };
}

/**
 * Generate payment method
 */
export function generatePaymentMethod(userId) {
  const types = ['credit_card', 'debit_card', 'paypal', 'apple_pay', 'google_pay'];
  const type = randomItem(types);

  const paymentMethod = {
    id: generateUUID(),
    userId,
    type,
    isDefault: true,
  };

  if (type === 'credit_card' || type === 'debit_card') {
    paymentMethod.last4 = String(Math.floor(randomBetween(1000, 9999)));
    paymentMethod.brand = randomItem(['Visa', 'Mastercard', 'Amex', 'Discover']);
    paymentMethod.expiryMonth = Math.floor(randomBetween(1, 12));
    paymentMethod.expiryYear = Math.floor(randomBetween(2024, 2030));
  }

  return paymentMethod;
}

/**
 * Generate ride location update
 */
export function generateLocationUpdate(bounds, rideId, driverId) {
  return {
    rideId,
    driverId,
    location: generateCoordinate(bounds),
    heading: Math.floor(randomBetween(0, 360)),
    speed: randomBetween(0, 60), // mph
    timestamp: new Date().toISOString(),
  };
}

/**
 * Generate rating and review
 */
export function generateRating(fromUserId, toUserId, rideId) {
  const rating = Math.floor(randomBetween(3, 6)); // 3-5 stars
  const comments = [
    'Great ride!',
    'Very professional driver',
    'Clean car, smooth ride',
    'On time and friendly',
    'Excellent service',
    null, // Some ratings have no comment
  ];

  return {
    rideId,
    fromUserId,
    toUserId,
    rating,
    comment: rating >= 4 ? randomItem(comments) : 'Could be better',
    timestamp: new Date().toISOString(),
  };
}

/**
 * Generate promotional code
 */
export function generatePromoCode() {
  const code = Math.random().toString(36).substring(2, 10).toUpperCase();

  return {
    code,
    discountType: randomItem(['percentage', 'fixed']),
    discountValue: randomItem([10, 15, 20, 25, 5.00, 10.00]),
    minRideAmount: 10.00,
    maxDiscount: 25.00,
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
  };
}

/**
 * Generate batch of users
 */
export function generateUsers(count) {
  const users = [];
  for (let i = 0; i < count; i++) {
    users.push(generateUser());
  }
  return users;
}

/**
 * Generate batch of drivers
 */
export function generateDrivers(count, bounds) {
  const drivers = [];
  for (let i = 0; i < count; i++) {
    drivers.push(generateDriver(bounds));
  }
  return drivers;
}

/**
 * Calculate realistic ride distance (in miles)
 */
export function calculateDistance(pickup, dropoff) {
  const R = 3959; // Earth radius in miles
  const dLat = (dropoff.latitude - pickup.latitude) * Math.PI / 180;
  const dLon = (dropoff.longitude - pickup.longitude) * Math.PI / 180;

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(pickup.latitude * Math.PI / 180) *
    Math.cos(dropoff.latitude * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Calculate estimated ride duration (in minutes)
 */
export function calculateDuration(distance) {
  const avgSpeed = randomBetween(15, 35); // mph, accounting for traffic
  return (distance / avgSpeed) * 60;
}

/**
 * Generate realistic ride pricing
 */
export function calculateRidePrice(distance, vehicleType, surgeMultiplier = 1.0) {
  const baseRates = {
    economy: { base: 2.50, perMile: 1.20, perMinute: 0.15 },
    comfort: { base: 5.00, perMile: 1.80, perMinute: 0.25 },
    premium: { base: 8.00, perMile: 2.50, perMinute: 0.35 },
    xl: { base: 6.00, perMile: 2.00, perMinute: 0.30 },
    pool: { base: 1.50, perMile: 0.90, perMinute: 0.10 },
  };

  const rate = baseRates[vehicleType] || baseRates.economy;
  const duration = calculateDuration(distance);

  const basePrice = rate.base + (distance * rate.perMile) + (duration * rate.perMinute);
  const finalPrice = basePrice * surgeMultiplier;

  return {
    basePrice: Math.round(basePrice * 100) / 100,
    surgeMultiplier,
    finalPrice: Math.round(finalPrice * 100) / 100,
    estimatedDuration: Math.round(duration),
    distance: Math.round(distance * 100) / 100,
  };
}

export default {
  generateCoordinate,
  generatePhoneNumber,
  generateEmail,
  generateName,
  generateUser,
  generateDriver,
  generateLicensePlate,
  generateRideRequest,
  generatePaymentMethod,
  generateLocationUpdate,
  generateRating,
  generatePromoCode,
  generateUsers,
  generateDrivers,
  calculateDistance,
  calculateDuration,
  calculateRidePrice,
};
