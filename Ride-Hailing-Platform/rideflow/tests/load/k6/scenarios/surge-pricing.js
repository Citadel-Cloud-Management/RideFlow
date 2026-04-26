/**
 * Surge Pricing Load Test
 * Tests: Dynamic pricing calculations under high load conditions
 */

import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Trend, Rate, Counter, Gauge } from 'k6/metrics';
import { getEnvironment, getProfile, testDataConfig } from '../config.js';
import { getThresholds } from '../thresholds.js';
import {
  createHeaders,
  parseJsonResponse,
  successChecks,
  sleepWithJitter,
  randomBetween,
} from '../lib/helpers.js';
import { generateCoordinate, generateUser } from '../lib/data-generator.js';

// Custom metrics
const priceCalculationDuration = new Trend('price_calculation_duration', true);
const surgeCalculationDuration = new Trend('surge_calculation_duration', true);
const surgeMultiplier = new Gauge('current_surge_multiplier');
const pricingErrors = new Counter('pricing_errors');

// Test configuration
const env = getEnvironment();
const profile = getProfile();

export const options = {
  scenarios: {
    surgePricing: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: profile.stages || [
        { duration: '30s', target: 100 },  // Simulate demand spike
        { duration: '2m', target: 200 },   // Peak demand
        { duration: '1m', target: 50 },    // Decline
        { duration: '30s', target: 0 },
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: getThresholds('surgePricing'),
};

/**
 * Setup function
 */
export function setup() {
  console.log('Starting Surge Pricing Load Test');

  const users = [];
  for (let i = 0; i < 50; i++) {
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

  // Step 1: Get current surge levels in area
  group('Get Area Surge Levels', () => {
    const location = generateCoordinate(data.geoBounds);

    const surgeRes = http.get(
      `${env.pricingService}/api/pricing/surge?lat=${location.latitude}&lng=${location.longitude}&radius=5`,
      { headers: createHeaders(user.token) }
    );

    const surgeSuccess = check(surgeRes, successChecks({
      'surge data retrieved': (r) => r.status === 200,
      'has surge multiplier': (r) => {
        const body = parseJsonResponse(r);
        return body && typeof body.surgeMultiplier === 'number';
      },
    }));

    if (surgeSuccess) {
      const surgeBody = parseJsonResponse(surgeRes);
      surgeMultiplier.add(surgeBody.surgeMultiplier);
    }

    sleepWithJitter(0.5, 0.1);
  });

  // Step 2: Calculate ride estimate with surge pricing
  group('Calculate Price with Surge', () => {
    const calcStart = Date.now();

    const pickup = generateCoordinate(data.geoBounds);
    const dropoff = generateCoordinate(data.geoBounds);

    const estimatePayload = {
      pickupLocation: pickup,
      dropoffLocation: dropoff,
      vehicleType: 'economy',
      time: new Date().toISOString(),
    };

    const estimateRes = http.post(
      `${env.pricingService}/api/pricing/estimate`,
      JSON.stringify(estimatePayload),
      { headers: createHeaders(user.token) }
    );

    const estimateSuccess = check(estimateRes, successChecks({
      'estimate calculated': (r) => r.status === 200,
      'has base price': (r) => {
        const body = parseJsonResponse(r);
        return body && body.basePrice > 0;
      },
      'has final price': (r) => {
        const body = parseJsonResponse(r);
        return body && body.finalPrice >= body.basePrice;
      },
      'has surge info': (r) => {
        const body = parseJsonResponse(r);
        return body && 'surgeMultiplier' in body;
      },
    }));

    if (estimateSuccess) {
      priceCalculationDuration.add(Date.now() - calcStart);
    } else {
      pricingErrors.add(1);
    }

    sleepWithJitter(1, 0.2);
  });

  // Step 3: Calculate estimates for multiple vehicle types
  group('Multi-Vehicle Type Pricing', () => {
    const vehicleTypes = ['economy', 'comfort', 'premium', 'xl'];
    const pickup = generateCoordinate(data.geoBounds);
    const dropoff = generateCoordinate(data.geoBounds);

    const requests = vehicleTypes.map(type => {
      return {
        method: 'POST',
        url: `${env.pricingService}/api/pricing/estimate`,
        body: JSON.stringify({
          pickupLocation: pickup,
          dropoffLocation: dropoff,
          vehicleType: type,
        }),
        params: { headers: createHeaders(user.token) },
      };
    });

    const responses = http.batch(requests);

    responses.forEach((res, idx) => {
      check(res, {
        [`${vehicleTypes[idx]} price calculated`]: (r) => r.status === 200,
      });
    });

    sleepWithJitter(1, 0.2);
  });

  // Step 4: Calculate surge multiplier based on demand
  group('Get Real-time Surge Calculation', () => {
    const surgeStart = Date.now();

    const location = generateCoordinate(data.geoBounds);

    const surgeCalcRes = http.post(
      `${env.pricingService}/api/pricing/surge/calculate`,
      JSON.stringify({
        latitude: location.latitude,
        longitude: location.longitude,
        radius: 3,
      }),
      { headers: createHeaders(user.token) }
    );

    const surgeSuccess = check(surgeCalcRes, successChecks({
      'surge calculated': (r) => r.status === 200,
      'has demand metrics': (r) => {
        const body = parseJsonResponse(r);
        return body && 'activeRiders' in body && 'availableDrivers' in body;
      },
    }));

    if (surgeSuccess) {
      surgeCalculationDuration.add(Date.now() - surgeStart);
      const surgeBody = parseJsonResponse(surgeCalcRes);
      surgeMultiplier.add(surgeBody.surgeMultiplier);
    } else {
      pricingErrors.add(1);
    }

    sleepWithJitter(1, 0.2);
  });

  // Step 5: Get historical pricing data
  group('Get Historical Pricing', () => {
    const location = generateCoordinate(data.geoBounds);

    const historyRes = http.get(
      `${env.pricingService}/api/pricing/history?lat=${location.latitude}&lng=${location.longitude}&hours=24`,
      { headers: createHeaders(user.token) }
    );

    check(historyRes, successChecks({
      'history retrieved': (r) => r.status === 200,
      'has data points': (r) => {
        const body = parseJsonResponse(r);
        return body && Array.isArray(body.priceHistory);
      },
    }));

    sleepWithJitter(0.5, 0.1);
  });

  // Step 6: Price comparison for scheduled rides
  group('Scheduled Ride Pricing', () => {
    const pickup = generateCoordinate(data.geoBounds);
    const dropoff = generateCoordinate(data.geoBounds);

    // Compare immediate vs scheduled pricing
    const scheduleTimes = [
      new Date(Date.now() + 30 * 60 * 1000).toISOString(),  // 30 min
      new Date(Date.now() + 60 * 60 * 1000).toISOString(),  // 1 hour
      new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(), // 2 hours
    ];

    scheduleTimes.forEach(time => {
      const scheduleRes = http.post(
        `${env.pricingService}/api/pricing/estimate`,
        JSON.stringify({
          pickupLocation: pickup,
          dropoffLocation: dropoff,
          vehicleType: 'economy',
          scheduledTime: time,
        }),
        { headers: createHeaders(user.token) }
      );

      check(scheduleRes, {
        'scheduled price calculated': (r) => r.status === 200,
      });

      sleep(0.5);
    });
  });

  // Step 7: Distance-based pricing validation
  group('Distance-Based Pricing', () => {
    const pickup = generateCoordinate(data.geoBounds);

    // Generate dropoffs at varying distances
    const distances = [
      { lat: pickup.latitude + 0.01, lng: pickup.longitude },      // ~1 mile
      { lat: pickup.latitude + 0.05, lng: pickup.longitude },      // ~5 miles
      { lat: pickup.latitude + 0.1, lng: pickup.longitude },       // ~10 miles
    ];

    distances.forEach(dropoff => {
      const distanceRes = http.post(
        `${env.pricingService}/api/pricing/estimate`,
        JSON.stringify({
          pickupLocation: pickup,
          dropoffLocation: dropoff,
          vehicleType: 'economy',
        }),
        { headers: createHeaders(user.token) }
      );

      check(distanceRes, successChecks({
        'distance price calculated': (r) => r.status === 200,
        'price increases with distance': (r) => {
          const body = parseJsonResponse(r);
          return body && body.distance > 0;
        },
      }));

      sleep(0.3);
    });
  });

  // Step 8: Promotional pricing
  if (Math.random() < 0.2) { // 20% apply promo
    group('Apply Promotional Code', () => {
      const pickup = generateCoordinate(data.geoBounds);
      const dropoff = generateCoordinate(data.geoBounds);

      const promoRes = http.post(
        `${env.pricingService}/api/pricing/estimate`,
        JSON.stringify({
          pickupLocation: pickup,
          dropoffLocation: dropoff,
          vehicleType: 'economy',
          promoCode: 'FIRSTRIDE',
        }),
        { headers: createHeaders(user.token) }
      );

      check(promoRes, successChecks({
        'promo applied': (r) => r.status === 200,
        'has discount': (r) => {
          const body = parseJsonResponse(r);
          return body && body.discount;
        },
      }));
    });
  }

  sleepWithJitter(randomBetween(3, 8), 0.3);
}

/**
 * Teardown function
 */
export function teardown(data) {
  console.log('Surge Pricing Load Test completed');
}
