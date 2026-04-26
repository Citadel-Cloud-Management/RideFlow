/**
 * Payment Flow Load Test
 * Tests: Payment processing, refunds, payment methods management
 */

import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Trend, Rate, Counter } from 'k6/metrics';
import { getEnvironment, getProfile, testDataConfig } from '../config.js';
import { getThresholds } from '../thresholds.js';
import {
  createHeaders,
  parseJsonResponse,
  successChecks,
  sleepWithJitter,
  randomBetween,
  randomItem,
} from '../lib/helpers.js';
import { generateUser, generatePaymentMethod } from '../lib/data-generator.js';

// Custom metrics
const paymentProcessingDuration = new Trend('payment_processing_duration', true);
const paymentSuccessRate = new Rate('payment_success_rate');
const refundProcessingDuration = new Trend('refund_processing_duration', true);
const paymentErrors = new Counter('payment_errors');

// Test configuration
const env = getEnvironment();
const profile = getProfile();

export const options = {
  scenarios: {
    paymentFlow: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: profile.stages || [
        { duration: '1m', target: 40 },
        { duration: '3m', target: 40 },
        { duration: '1m', target: 0 },
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: getThresholds('paymentFlow'),
};

/**
 * Setup function
 */
export function setup() {
  console.log('Starting Payment Flow Load Test');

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

  return { users };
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

  let paymentMethodId = null;

  // Step 1: Add payment method
  group('Add Payment Method', () => {
    const paymentMethod = generatePaymentMethod(user.id);

    const addPaymentPayload = {
      type: paymentMethod.type,
      isDefault: true,
    };

    // Add card details if credit/debit card
    if (paymentMethod.type === 'credit_card' || paymentMethod.type === 'debit_card') {
      addPaymentPayload.cardNumber = '4242424242424242'; // Test card
      addPaymentPayload.expiryMonth = paymentMethod.expiryMonth;
      addPaymentPayload.expiryYear = paymentMethod.expiryYear;
      addPaymentPayload.cvv = '123';
      addPaymentPayload.cardholderName = `${user.firstName} ${user.lastName}`;
    }

    const addPaymentRes = http.post(
      `${env.paymentService}/api/payment-methods`,
      JSON.stringify(addPaymentPayload),
      { headers: createHeaders(user.token) }
    );

    const addPaymentSuccess = check(addPaymentRes, successChecks({
      'payment method added': (r) => r.status === 201 || r.status === 200,
      'has payment method id': (r) => {
        const body = parseJsonResponse(r);
        return body && body.id;
      },
    }));

    if (addPaymentSuccess) {
      const paymentBody = parseJsonResponse(addPaymentRes);
      paymentMethodId = paymentBody.id;
    } else {
      paymentErrors.add(1);
    }

    sleepWithJitter(1, 0.2);
  });

  // Step 2: List payment methods
  group('List Payment Methods', () => {
    const listRes = http.get(
      `${env.paymentService}/api/payment-methods`,
      { headers: createHeaders(user.token) }
    );

    check(listRes, successChecks({
      'payment methods listed': (r) => r.status === 200,
      'has methods': (r) => {
        const body = parseJsonResponse(r);
        return body && Array.isArray(body.paymentMethods);
      },
    }));

    sleepWithJitter(0.5, 0.1);
  });

  // Step 3: Process payment
  group('Process Payment', () => {
    const processStart = Date.now();

    const amount = randomBetween(10, 100);
    const paymentPayload = {
      amount: Math.round(amount * 100) / 100,
      currency: 'USD',
      paymentMethodId: paymentMethodId || 'pm_default',
      description: 'Ride fare',
      metadata: {
        rideId: `ride_${Math.random().toString(36).substring(7)}`,
        userId: user.id,
      },
    };

    const paymentRes = http.post(
      `${env.paymentService}/api/payments/process`,
      JSON.stringify(paymentPayload),
      { headers: createHeaders(user.token) }
    );

    const paymentSuccess = check(paymentRes, successChecks({
      'payment processed': (r) => r.status === 200 || r.status === 201,
      'has transaction id': (r) => {
        const body = parseJsonResponse(r);
        return body && body.transactionId;
      },
      'payment status confirmed': (r) => {
        const body = parseJsonResponse(r);
        return body && (body.status === 'succeeded' || body.status === 'completed');
      },
    }));

    if (paymentSuccess) {
      paymentProcessingDuration.add(Date.now() - processStart);
      paymentSuccessRate.add(1);
    } else {
      console.error(`Payment failed: ${paymentRes.status}`);
      paymentErrors.add(1);
      paymentSuccessRate.add(0);
    }

    sleepWithJitter(1, 0.2);
  });

  // Step 4: Get payment history
  group('Get Payment History', () => {
    const historyRes = http.get(
      `${env.paymentService}/api/payments/history?limit=10`,
      { headers: createHeaders(user.token) }
    );

    check(historyRes, successChecks({
      'history retrieved': (r) => r.status === 200,
      'has payments': (r) => {
        const body = parseJsonResponse(r);
        return body && Array.isArray(body.payments);
      },
    }));

    sleepWithJitter(0.5, 0.1);
  });

  // Step 5: Process refund (10% of payments)
  if (Math.random() < 0.1) {
    group('Process Refund', () => {
      const refundStart = Date.now();

      // First, get a recent transaction
      const historyRes = http.get(
        `${env.paymentService}/api/payments/history?limit=1`,
        { headers: createHeaders(user.token) }
      );

      if (historyRes.status === 200) {
        const historyBody = parseJsonResponse(historyRes);

        if (historyBody.payments && historyBody.payments.length > 0) {
          const transaction = historyBody.payments[0];

          const refundPayload = {
            transactionId: transaction.id,
            amount: transaction.amount,
            reason: randomItem([
              'Rider cancelled',
              'Service issue',
              'Wrong charge',
              'Duplicate charge',
            ]),
          };

          const refundRes = http.post(
            `${env.paymentService}/api/payments/refund`,
            JSON.stringify(refundPayload),
            { headers: createHeaders(user.token) }
          );

          const refundSuccess = check(refundRes, successChecks({
            'refund processed': (r) => r.status === 200 || r.status === 201,
            'has refund id': (r) => {
              const body = parseJsonResponse(r);
              return body && body.refundId;
            },
          }));

          if (refundSuccess) {
            refundProcessingDuration.add(Date.now() - refundStart);
          } else {
            paymentErrors.add(1);
          }
        }
      }

      sleepWithJitter(1, 0.2);
    });
  }

  // Step 6: Verify payment method (tokenization)
  if (paymentMethodId) {
    group('Verify Payment Method', () => {
      const verifyRes = http.post(
        `${env.paymentService}/api/payment-methods/${paymentMethodId}/verify`,
        JSON.stringify({ amount: 0.01 }), // Micro-charge verification
        { headers: createHeaders(user.token) }
      );

      check(verifyRes, {
        'verification initiated': (r) => r.status === 200 || r.status === 202,
      });

      sleepWithJitter(0.5, 0.1);
    });
  }

  // Step 7: Update default payment method (20% chance)
  if (Math.random() < 0.2 && paymentMethodId) {
    group('Update Default Payment Method', () => {
      const updateRes = http.put(
        `${env.paymentService}/api/payment-methods/${paymentMethodId}/default`,
        null,
        { headers: createHeaders(user.token) }
      );

      check(updateRes, {
        'default updated': (r) => r.status === 200,
      });

      sleepWithJitter(0.5, 0.1);
    });
  }

  // Step 8: Handle payment webhooks simulation
  group('Get Payment Status', () => {
    const statusRes = http.get(
      `${env.paymentService}/api/payments/status?limit=5`,
      { headers: createHeaders(user.token) }
    );

    check(statusRes, successChecks({
      'status retrieved': (r) => r.status === 200,
    }));
  });

  sleepWithJitter(randomBetween(10, 30), 0.4);
}

/**
 * Teardown function
 */
export function teardown(data) {
  console.log('Payment Flow Load Test completed');
  console.log(`Total users tested: ${data.users.length}`);
}
