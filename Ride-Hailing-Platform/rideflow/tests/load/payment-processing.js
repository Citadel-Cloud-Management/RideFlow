/**
 * Payment Processing Load Test
 * Tests payment flow including processing, methods management, and refunds
 */

import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';
import { randomIntBetween } from 'https://jslib.k6.io/k6-utils/1.4.0/index.js';
import { config, endpoints, headers, defaultThresholds, serviceThresholds, getAuthHeaders } from './config.js';
import { setupAuth } from './utils/auth.js';
import { generatePaymentData, generateTestCard, generateUniqueId } from './utils/data.js';

// Custom metrics
const paymentProcessingDuration = new Trend('payment_processing_duration', true);
const paymentMethodAddDuration = new Trend('payment_method_add_duration', true);
const refundProcessingDuration = new Trend('refund_processing_duration', true);
const paymentSuccessRate = new Rate('payment_success_rate');
const paymentFailures = new Counter('payment_failures');
const paymentsProcessed = new Counter('payments_processed');
const refundsProcessed = new Counter('refunds_processed');
const paymentMethodsAdded = new Counter('payment_methods_added');

// Test configuration
export const options = {
  scenarios: {
    // Payment processing flow
    payment_processing: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '1m', target: 30 },
        { duration: '5m', target: 100 },
        { duration: '3m', target: 100 },
        { duration: '1m', target: 0 },
      ],
      exec: 'paymentProcessingFlow',
      gracefulRampDown: '30s',
    },
    // Payment methods management
    payment_methods: {
      executor: 'constant-vus',
      vus: 20,
      duration: '8m',
      exec: 'paymentMethodsFlow',
      startTime: '30s',
    },
    // Payment history queries
    payment_history: {
      executor: 'constant-arrival-rate',
      rate: 30,
      timeUnit: '1s',
      duration: '8m',
      preAllocatedVUs: 50,
      exec: 'paymentHistoryFlow',
      startTime: '1m',
    },
    // Refund processing
    refund_processing: {
      executor: 'constant-vus',
      vus: 10,
      duration: '7m',
      exec: 'refundProcessingFlow',
      startTime: '2m',
    },
  },
  thresholds: {
    ...defaultThresholds,
    ...serviceThresholds.payment,
    payment_processing_duration: ['p(95)<2000', 'p(99)<5000'],
    payment_method_add_duration: ['p(95)<1000', 'p(99)<2000'],
    refund_processing_duration: ['p(95)<2000', 'p(99)<4000'],
    payment_success_rate: ['rate>0.95'],
    payments_processed: ['count>0'],
  },
};

// Store tokens per VU
const vuTokens = {};
// Store payment IDs for refund testing
const paymentIds = {};

// Setup function
export function setup() {
  console.log('Starting Payment Processing Load Test');
  console.log(`Target: ${config.apiGatewayUrl}`);

  const healthCheck = http.get(`${config.apiGatewayUrl}${endpoints.health}`);
  if (healthCheck.status !== 200) {
    console.warn(`Health check returned ${healthCheck.status}`);
  }

  return {
    startTime: new Date().toISOString(),
  };
}

// Helper to get auth token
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

// Main payment processing flow
export function paymentProcessingFlow() {
  const token = getVuToken();
  if (!token) {
    console.error(`VU ${__VU}: Could not obtain auth token`);
    return;
  }

  const authHeaders = getAuthHeaders(token);

  group('Payment Processing Flow', () => {
    // Generate payment data
    const paymentData = generatePaymentData(randomIntBetween(10, 150));
    const orderId = generateUniqueId();

    const payload = JSON.stringify({
      ...paymentData,
      orderId,
      description: `Ride payment - Load test ${orderId}`,
      idempotencyKey: `idem_${orderId}`,
    });

    const startTime = Date.now();

    const response = http.post(
      `${config.apiGatewayUrl}${endpoints.payment.process}`,
      payload,
      {
        headers: authHeaders,
        tags: { name: 'processPayment' },
        timeout: '30s',
      }
    );

    const duration = Date.now() - startTime;
    paymentProcessingDuration.add(duration);

    const success = check(response, {
      'payment returns success status': (r) =>
        r.status === 200 || r.status === 201 || r.status === 202,
      'payment response time < 3000ms': (r) => r.timings.duration < 3000,
      'payment has transaction ID': (r) => {
        try {
          const body = JSON.parse(r.body);
          return body.transactionId || body.paymentId || body.id;
        } catch {
          return false;
        }
      },
      'payment has status': (r) => {
        try {
          const body = JSON.parse(r.body);
          return body.status !== undefined;
        } catch {
          return false;
        }
      },
    });

    if (success) {
      paymentSuccessRate.add(1);
      paymentsProcessed.add(1);

      // Store payment ID for potential refund testing
      try {
        const body = JSON.parse(response.body);
        const paymentId = body.transactionId || body.paymentId || body.id;
        if (paymentId) {
          paymentIds[__VU] = paymentIds[__VU] || [];
          paymentIds[__VU].push({
            id: paymentId,
            amount: paymentData.amount,
            timestamp: Date.now(),
          });
          // Keep only last 5 payments per VU
          if (paymentIds[__VU].length > 5) {
            paymentIds[__VU].shift();
          }
        }
      } catch {
        // Payment ID extraction failed
      }
    } else {
      paymentSuccessRate.add(0);
      paymentFailures.add(1);
      console.error(
        `Payment failed: ${response.status} - ${response.body.substring(0, 200)}`
      );
    }
  });

  sleep(randomIntBetween(config.thinkTime.min, config.thinkTime.max));
}

// Payment methods management flow
export function paymentMethodsFlow() {
  const token = getVuToken();
  if (!token) {
    return;
  }

  const authHeaders = getAuthHeaders(token);

  group('Payment Methods Flow', () => {
    // Step 1: List existing payment methods
    const listResponse = http.get(
      `${config.apiGatewayUrl}${endpoints.payment.methods}`,
      {
        headers: authHeaders,
        tags: { name: 'listPaymentMethods' },
      }
    );

    check(listResponse, {
      'list methods returns 200': (r) => r.status === 200,
      'list methods response time < 500ms': (r) => r.timings.duration < 500,
    });

    sleep(1);

    // Step 2: Add a new payment method
    const cardData = generateTestCard();
    const startTime = Date.now();

    const addPayload = JSON.stringify({
      type: 'card',
      card: {
        number: cardData.number,
        expiryMonth: cardData.expiryMonth,
        expiryYear: cardData.expiryYear,
        cvc: cardData.cvc,
        holderName: cardData.holderName,
      },
      setAsDefault: Math.random() > 0.7,
    });

    const addResponse = http.post(
      `${config.apiGatewayUrl}${endpoints.payment.addMethod}`,
      addPayload,
      {
        headers: authHeaders,
        tags: { name: 'addPaymentMethod' },
      }
    );

    paymentMethodAddDuration.add(Date.now() - startTime);

    const addSuccess = check(addResponse, {
      'add method returns success': (r) =>
        r.status === 200 || r.status === 201,
      'add method has ID': (r) => {
        try {
          const body = JSON.parse(r.body);
          return body.id || body.methodId || body.paymentMethodId;
        } catch {
          return false;
        }
      },
    });

    if (addSuccess) {
      paymentMethodsAdded.add(1);
    }

    sleep(1);

    // Step 3: Verify the method was added
    const verifyResponse = http.get(
      `${config.apiGatewayUrl}${endpoints.payment.methods}`,
      {
        headers: authHeaders,
        tags: { name: 'verifyPaymentMethod' },
      }
    );

    check(verifyResponse, {
      'verify methods returns 200': (r) => r.status === 200,
    });
  });

  sleep(randomIntBetween(2, 5));
}

// Payment history query flow
export function paymentHistoryFlow() {
  const token = getVuToken();
  if (!token) {
    return;
  }

  const authHeaders = getAuthHeaders(token);

  group('Payment History Flow', () => {
    // Get payment history
    const historyResponse = http.get(
      `${config.apiGatewayUrl}${endpoints.payment.history}?limit=20&page=1`,
      {
        headers: authHeaders,
        tags: { name: 'getPaymentHistory' },
      }
    );

    check(historyResponse, {
      'history returns 200': (r) => r.status === 200,
      'history response time < 500ms': (r) => r.timings.duration < 500,
      'history has payments array': (r) => {
        try {
          const body = JSON.parse(r.body);
          return (
            Array.isArray(body.payments) ||
            Array.isArray(body.data) ||
            Array.isArray(body.transactions) ||
            Array.isArray(body)
          );
        } catch {
          return false;
        }
      },
    });

    sleep(1);

    // Get history with date filter
    const lastMonth = new Date();
    lastMonth.setMonth(lastMonth.getMonth() - 1);

    const filteredResponse = http.get(
      `${config.apiGatewayUrl}${endpoints.payment.history}?startDate=${lastMonth.toISOString()}&limit=10`,
      {
        headers: authHeaders,
        tags: { name: 'getFilteredPaymentHistory' },
      }
    );

    check(filteredResponse, {
      'filtered history returns 200': (r) => r.status === 200,
    });
  });

  sleep(randomIntBetween(1, 3));
}

// Refund processing flow
export function refundProcessingFlow() {
  const token = getVuToken();
  if (!token) {
    return;
  }

  const authHeaders = getAuthHeaders(token);

  group('Refund Processing Flow', () => {
    // First, process a payment to have something to refund
    const paymentData = generatePaymentData(randomIntBetween(20, 100));
    const orderId = generateUniqueId();

    const paymentPayload = JSON.stringify({
      ...paymentData,
      orderId,
      description: `Refund test payment - ${orderId}`,
      idempotencyKey: `idem_refund_${orderId}`,
    });

    const paymentResponse = http.post(
      `${config.apiGatewayUrl}${endpoints.payment.process}`,
      paymentPayload,
      {
        headers: authHeaders,
        tags: { name: 'processPaymentForRefund' },
        timeout: '30s',
      }
    );

    if (paymentResponse.status !== 200 && paymentResponse.status !== 201) {
      return;
    }

    let paymentId;
    try {
      const body = JSON.parse(paymentResponse.body);
      paymentId = body.transactionId || body.paymentId || body.id;
    } catch {
      return;
    }

    if (!paymentId) {
      return;
    }

    sleep(2); // Wait before refund

    // Process refund
    const refundAmount = paymentData.amount; // Full refund
    const startTime = Date.now();

    const refundPayload = JSON.stringify({
      amount: refundAmount,
      reason: 'Customer requested cancellation - Load test',
      idempotencyKey: `refund_${paymentId}_${Date.now()}`,
    });

    const refundResponse = http.post(
      `${config.apiGatewayUrl}${endpoints.payment.refund(paymentId)}`,
      refundPayload,
      {
        headers: authHeaders,
        tags: { name: 'refund' },
        timeout: '30s',
      }
    );

    refundProcessingDuration.add(Date.now() - startTime);

    const refundSuccess = check(refundResponse, {
      'refund returns success': (r) =>
        r.status === 200 || r.status === 201 || r.status === 202,
      'refund response time < 3000ms': (r) => r.timings.duration < 3000,
      'refund has ID': (r) => {
        try {
          const body = JSON.parse(r.body);
          return body.refundId || body.id || body.transactionId;
        } catch {
          return false;
        }
      },
    });

    if (refundSuccess) {
      refundsProcessed.add(1);
    }
  });

  sleep(randomIntBetween(5, 10));
}

// Concurrent payment stress test
export function concurrentPaymentTest() {
  const token = getVuToken();
  if (!token) {
    return;
  }

  const authHeaders = getAuthHeaders(token);

  group('Concurrent Payment Test', () => {
    // Simulate multiple rapid payment attempts (like double-click)
    const orderId = generateUniqueId();
    const paymentData = generatePaymentData(50);
    const idempotencyKey = `idem_${orderId}`;

    const payload = JSON.stringify({
      ...paymentData,
      orderId,
      description: `Concurrent test - ${orderId}`,
      idempotencyKey,
    });

    // Send multiple requests with same idempotency key
    const responses = http.batch([
      ['POST', `${config.apiGatewayUrl}${endpoints.payment.process}`, payload, { headers: authHeaders, tags: { name: 'concurrentPayment1' } }],
      ['POST', `${config.apiGatewayUrl}${endpoints.payment.process}`, payload, { headers: authHeaders, tags: { name: 'concurrentPayment2' } }],
    ]);

    // At least one should succeed, and they should have same result due to idempotency
    const successCount = responses.filter(
      (r) => r.status === 200 || r.status === 201
    ).length;

    check(null, {
      'at least one payment succeeds': () => successCount >= 1,
      'idempotency is respected': () => {
        if (successCount === 2) {
          try {
            const body1 = JSON.parse(responses[0].body);
            const body2 = JSON.parse(responses[1].body);
            const id1 = body1.transactionId || body1.paymentId || body1.id;
            const id2 = body2.transactionId || body2.paymentId || body2.id;
            return id1 === id2;
          } catch {
            return false;
          }
        }
        return true;
      },
    });
  });

  sleep(randomIntBetween(2, 5));
}

// Default function
export default function () {
  paymentProcessingFlow();
}

// Teardown
export function teardown(data) {
  console.log('Payment Processing Load Test Complete');
  console.log(`Started: ${data.startTime}`);
  console.log(`Finished: ${new Date().toISOString()}`);
}
