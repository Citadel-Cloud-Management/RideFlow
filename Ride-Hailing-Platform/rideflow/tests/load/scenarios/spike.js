/**
 * Spike Test Scenario
 * Sudden traffic spike simulation
 * Purpose: Test system behavior during sudden traffic surges (e.g., concert ends, bad weather)
 */

import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Counter, Rate, Trend, Gauge } from 'k6/metrics';
import { randomIntBetween, randomItem } from 'https://jslib.k6.io/k6-utils/1.4.0/index.js';
import { config, endpoints, headers, getAuthHeaders, stressThresholds } from '../config.js';
import { setupAuth } from '../utils/auth.js';
import { generateRideRequest, getRandomLocation } from '../utils/data.js';

// Custom metrics
const spikeSuccessRate = new Rate('spike_success_rate');
const spikeResponseTime = new Trend('spike_response_time', true);
const spikeErrorRate = new Rate('spike_error_rate');
const activeVUs = new Gauge('active_vus');
const recoveryTime = new Trend('recovery_time', true);
const preSpikeLatency = new Trend('pre_spike_latency', true);
const duringSpikeLatency = new Trend('during_spike_latency', true);
const postSpikeLatency = new Trend('post_spike_latency', true);

// Spike test configuration
export const options = {
  scenarios: {
    // Spike pattern: normal -> sudden spike -> normal
    spike_test: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '1m', target: 50 },    // Normal operation
        { duration: '30s', target: 500 },  // SPIKE! Sudden surge
        { duration: '1m', target: 500 },   // Hold spike
        { duration: '30s', target: 50 },   // Rapid decrease
        { duration: '2m', target: 50 },    // Recovery period
        { duration: '30s', target: 0 },    // Cool down
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: {
    spike_success_rate: ['rate>0.70'], // 70% success during spikes
    spike_error_rate: ['rate<0.30'],
    spike_response_time: ['p(95)<5000'],
    http_req_failed: ['rate<0.15'], // Allow up to 15% failure during spikes
    pre_spike_latency: ['p(95)<500'],
    post_spike_latency: ['p(95)<1000'], // Allow some degradation post-spike
  },
};

// Store tokens
const vuTokens = {};

// Track test phase
let testPhase = 'warmup';
let spikeStartTime = 0;
let spikeEndTime = 0;

// Setup
export function setup() {
  console.log('==========================================');
  console.log('SPIKE TEST - Sudden Traffic Surge');
  console.log('==========================================');
  console.log(`Target: ${config.apiGatewayUrl}`);
  console.log(`Duration: ~6 minutes`);
  console.log(`Pattern: 50 VUs -> 500 VUs -> 50 VUs`);
  console.log('');
  console.log('This simulates sudden demand surges like:');
  console.log('- Concert/event ending');
  console.log('- Sudden weather change');
  console.log('- Flash sales/promotions');
  console.log('');

  // Baseline health check
  const healthResponse = http.get(`${config.apiGatewayUrl}${endpoints.health}`);

  return {
    startTime: new Date().toISOString(),
    baselineHealth: healthResponse.status,
    phaseTimings: {
      warmup: { start: Date.now(), end: Date.now() + 60000 },
      spike: { start: Date.now() + 60000, end: Date.now() + 150000 },
      recovery: { start: Date.now() + 150000, end: Date.now() + 330000 },
    },
  };
}

// Helper to get token
function getVuToken() {
  const vuId = __VU;
  if (!vuTokens[vuId]) {
    const auth = setupAuth(vuId, 'rider');
    if (auth && auth.accessToken) {
      vuTokens[vuId] = auth.accessToken;
    }
  }
  return vuTokens[vuId];
}

// Determine current phase based on VU count patterns
function getCurrentPhase() {
  const vuCount = __VU;
  // This is a rough estimate based on scenario stages
  if (vuCount <= 50) {
    return spikeEndTime > 0 ? 'recovery' : 'warmup';
  } else if (vuCount > 200) {
    if (spikeStartTime === 0) {
      spikeStartTime = Date.now();
    }
    return 'spike';
  } else {
    if (spikeStartTime > 0 && spikeEndTime === 0) {
      spikeEndTime = Date.now();
    }
    return spikeEndTime > 0 ? 'recovery' : 'warmup';
  }
}

// Main spike test
export default function () {
  activeVUs.add(1);
  const phase = getCurrentPhase();

  // Simulate ride hailing surge behavior
  const operation = randomItem([
    'ride_request',
    'ride_request',
    'ride_request',
    'ride_estimate',
    'ride_estimate',
    'health_check',
  ]);

  switch (operation) {
    case 'ride_request':
      spikeRideRequest(phase);
      break;
    case 'ride_estimate':
      spikeRideEstimate(phase);
      break;
    case 'health_check':
      spikeHealthCheck(phase);
      break;
  }

  activeVUs.add(-1);

  // Minimal think time during spike
  const thinkTime = phase === 'spike' ? randomIntBetween(1, 2) : randomIntBetween(2, 5);
  sleep(thinkTime);
}

// Ride request during spike
function spikeRideRequest(phase) {
  const token = getVuToken();
  if (!token) {
    spikeSuccessRate.add(0);
    spikeErrorRate.add(1);
    return;
  }

  const authHeaders = getAuthHeaders(token);
  const rideRequest = generateRideRequest('nyc');

  group(`Spike ${phase} - Ride Request`, () => {
    const startTime = Date.now();

    // First get estimate
    const estimateResponse = http.post(
      `${config.apiGatewayUrl}${endpoints.ride.estimate}`,
      JSON.stringify({
        pickup: rideRequest.pickup,
        dropoff: rideRequest.dropoff,
        vehicleType: rideRequest.vehicleType,
      }),
      {
        headers: authHeaders,
        tags: { name: `spike_${phase}_estimate` },
        timeout: '15s',
      }
    );

    const estimateLatency = Date.now() - startTime;
    spikeResponseTime.add(estimateLatency);

    // Record latency by phase
    switch (phase) {
      case 'warmup':
        preSpikeLatency.add(estimateLatency);
        break;
      case 'spike':
        duringSpikeLatency.add(estimateLatency);
        break;
      case 'recovery':
        postSpikeLatency.add(estimateLatency);
        break;
    }

    if (estimateResponse.status === 0) {
      spikeSuccessRate.add(0);
      spikeErrorRate.add(1);
      return;
    }

    const estimateSuccess = check(estimateResponse, {
      'spike estimate succeeds': (r) =>
        r.status === 200 || r.status === 429 || r.status === 503,
    });

    // Rate limiting or service unavailable is acceptable during spikes
    if (estimateResponse.status === 429 || estimateResponse.status === 503) {
      spikeSuccessRate.add(1); // System is protecting itself
      spikeErrorRate.add(0);
      return;
    }

    if (!estimateSuccess) {
      spikeSuccessRate.add(0);
      spikeErrorRate.add(1);
      return;
    }

    sleep(1);

    // Try to book
    const bookStartTime = Date.now();
    const bookingResponse = http.post(
      `${config.apiGatewayUrl}${endpoints.ride.create}`,
      JSON.stringify(rideRequest),
      {
        headers: authHeaders,
        tags: { name: `spike_${phase}_book` },
        timeout: '20s',
      }
    );

    const bookLatency = Date.now() - bookStartTime;
    spikeResponseTime.add(bookLatency);

    if (bookingResponse.status === 0) {
      spikeSuccessRate.add(0);
      spikeErrorRate.add(1);
      return;
    }

    const bookingSuccess = check(bookingResponse, {
      'spike booking succeeds': (r) =>
        r.status === 200 || r.status === 201 || r.status === 429 || r.status === 503,
    });

    if (bookingSuccess) {
      spikeSuccessRate.add(1);
      spikeErrorRate.add(0);
    } else {
      spikeSuccessRate.add(0);
      spikeErrorRate.add(1);
    }
  });
}

// Ride estimate during spike
function spikeRideEstimate(phase) {
  const token = getVuToken();
  if (!token) {
    spikeSuccessRate.add(0);
    spikeErrorRate.add(1);
    return;
  }

  const authHeaders = getAuthHeaders(token);
  const rideRequest = generateRideRequest('nyc');

  group(`Spike ${phase} - Ride Estimate`, () => {
    const startTime = Date.now();

    const response = http.post(
      `${config.apiGatewayUrl}${endpoints.ride.estimate}`,
      JSON.stringify({
        pickup: rideRequest.pickup,
        dropoff: rideRequest.dropoff,
        vehicleType: rideRequest.vehicleType,
      }),
      {
        headers: authHeaders,
        tags: { name: `spike_${phase}_estimate_only` },
        timeout: '10s',
      }
    );

    const latency = Date.now() - startTime;
    spikeResponseTime.add(latency);

    switch (phase) {
      case 'warmup':
        preSpikeLatency.add(latency);
        break;
      case 'spike':
        duringSpikeLatency.add(latency);
        break;
      case 'recovery':
        postSpikeLatency.add(latency);
        break;
    }

    if (response.status === 0) {
      spikeSuccessRate.add(0);
      spikeErrorRate.add(1);
      return;
    }

    const success = check(response, {
      'spike estimate only succeeds': (r) =>
        r.status === 200 || r.status === 429 || r.status === 503,
    });

    if (success) {
      spikeSuccessRate.add(1);
      spikeErrorRate.add(0);
    } else {
      spikeSuccessRate.add(0);
      spikeErrorRate.add(1);
    }
  });
}

// Health check during spike
function spikeHealthCheck(phase) {
  const startTime = Date.now();

  const response = http.get(`${config.apiGatewayUrl}${endpoints.health}`, {
    tags: { name: `spike_${phase}_health` },
    timeout: '5s',
  });

  const latency = Date.now() - startTime;
  spikeResponseTime.add(latency);

  switch (phase) {
    case 'warmup':
      preSpikeLatency.add(latency);
      break;
    case 'spike':
      duringSpikeLatency.add(latency);
      break;
    case 'recovery':
      postSpikeLatency.add(latency);
      // Track recovery time
      if (latency < 100) {
        recoveryTime.add(latency);
      }
      break;
  }

  if (response.status === 0) {
    spikeSuccessRate.add(0);
    spikeErrorRate.add(1);
    return;
  }

  const success = check(response, {
    'spike health succeeds': (r) => r.status === 200 || r.status === 503,
  });

  if (success) {
    spikeSuccessRate.add(1);
    spikeErrorRate.add(0);
  } else {
    spikeSuccessRate.add(0);
    spikeErrorRate.add(1);
  }
}

// Teardown
export function teardown(data) {
  console.log('');
  console.log('==========================================');
  console.log('SPIKE TEST COMPLETE');
  console.log('==========================================');
  console.log(`Started: ${data.startTime}`);
  console.log(`Finished: ${new Date().toISOString()}`);
  console.log(`Baseline Health: ${data.baselineHealth}`);
  console.log('');
  console.log('Key metrics to analyze:');
  console.log('- pre_spike_latency: Normal operation baseline');
  console.log('- during_spike_latency: Performance during surge');
  console.log('- post_spike_latency: Recovery performance');
  console.log('- spike_success_rate: Overall success during test');
  console.log('');
  console.log('Expected behaviors:');
  console.log('- Rate limiting should activate during spike');
  console.log('- System should gracefully degrade');
  console.log('- Post-spike latency should return to normal');
}
