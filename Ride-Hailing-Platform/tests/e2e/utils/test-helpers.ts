import { v4 as uuidv4 } from 'uuid';
import { config } from '../config';
import { apiClient } from './api-client';

/**
 * Test Helper Functions
 */

// Generate unique test email
export function generateTestEmail(prefix: string = 'test'): string {
  return `${prefix}.${uuidv4().slice(0, 8)}@rideflow-test.com`;
}

// Generate unique test phone
export function generateTestPhone(): string {
  const random = Math.floor(Math.random() * 90000000) + 10000000;
  return `+234${random}`;
}

// Sleep utility
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Retry utility for flaky operations
export async function retry<T>(
  fn: () => Promise<T>,
  retries: number = 3,
  delay: number = 1000
): Promise<T> {
  let lastError: Error | null = null;

  for (let i = 0; i < retries; i++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error as Error;
      if (i < retries - 1) {
        await sleep(delay);
      }
    }
  }

  throw lastError;
}

// Wait for condition with timeout
export async function waitFor(
  condition: () => Promise<boolean>,
  timeout: number = config.timeouts.medium,
  interval: number = 500
): Promise<void> {
  const startTime = Date.now();

  while (Date.now() - startTime < timeout) {
    if (await condition()) {
      return;
    }
    await sleep(interval);
  }

  throw new Error(`Condition not met within ${timeout}ms`);
}

// Create test rider and get token
export async function createTestRider(): Promise<{
  user: any;
  token: string;
}> {
  const email = generateTestEmail('rider');
  const phone = generateTestPhone();

  const response = await apiClient.post('/auth/register', {
    email,
    phone,
    password: 'TestPassword123!',
    firstName: 'Test',
    lastName: 'Rider',
    role: 'rider',
  });

  return {
    user: response.data.data.user,
    token: response.data.data.accessToken,
  };
}

// Create test driver and get token
export async function createTestDriver(): Promise<{
  user: any;
  driver: any;
  token: string;
}> {
  const email = generateTestEmail('driver');
  const phone = generateTestPhone();

  // Register user
  const registerResponse = await apiClient.post('/auth/register', {
    email,
    phone,
    password: 'TestPassword123!',
    firstName: 'Test',
    lastName: 'Driver',
    role: 'driver',
  });

  const token = registerResponse.data.data.accessToken;
  apiClient.setToken(token);

  // Register as driver with vehicle
  const driverResponse = await apiClient.post('/drivers/register', {
    vehicle: config.testVehicle,
    licenseNumber: `LIC-${uuidv4().slice(0, 8)}`,
    licenseExpiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
  });

  return {
    user: registerResponse.data.data.user,
    driver: driverResponse.data.data,
    token,
  };
}

// Login as test user
export async function loginAs(
  email: string,
  password: string
): Promise<{ user: any; token: string }> {
  const response = await apiClient.post('/auth/login', { email, password });
  return {
    user: response.data.data.user,
    token: response.data.data.accessToken,
  };
}

// Generate random location within Lagos
export function generateRandomLocation(): { lat: number; lng: number } {
  const baseLat = 6.5;
  const baseLng = 3.38;
  const variance = 0.05;

  return {
    lat: baseLat + (Math.random() - 0.5) * variance * 2,
    lng: baseLng + (Math.random() - 0.5) * variance * 2,
  };
}

// Calculate distance between two points (Haversine formula)
export function calculateDistance(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371; // Earth's radius in km
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function toRad(deg: number): number {
  return deg * (Math.PI / 180);
}

// Format response for logging
export function formatResponse(response: any): string {
  return JSON.stringify(response.data, null, 2);
}

// Assert response status
export function assertStatus(response: any, expectedStatus: number): void {
  if (response.status !== expectedStatus) {
    throw new Error(
      `Expected status ${expectedStatus}, got ${response.status}: ${JSON.stringify(response.data)}`
    );
  }
}

// Assert response has data
export function assertHasData(response: any): void {
  if (!response.data || !response.data.data) {
    throw new Error(`Response missing data: ${JSON.stringify(response.data)}`);
  }
}
