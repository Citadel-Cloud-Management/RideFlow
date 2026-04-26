import http from 'k6/http';
import { check, sleep } from 'k6';
import {
  getConfig,
  getAuthHeaders,
  parseJsonResponse,
  paymentSuccessRate,
  paymentDuration,
  totalPaymentsProcessed,
  generateTestCreditCard,
  randomSleep,
} from './helpers.js';

const config = getConfig();

/**
 * Add a new payment method
 * @param {string} accessToken - Access token
 * @param {object} cardDetails - Card details
 * @returns {object|null} - Payment method or null on failure
 */
export function addPaymentMethod(accessToken, cardDetails = null) {
  const card = cardDetails || generateTestCreditCard();

  const payload = JSON.stringify({
    type: 'card',
    card: {
      number: card.number,
      expMonth: card.exp_month,
      expYear: card.exp_year,
      cvc: card.cvc,
    },
    billingAddress: {
      line1: '123 Test Street',
      city: 'New York',
      state: 'NY',
      postalCode: '10001',
      country: 'US',
    },
    setAsDefault: true,
  });

  const response = http.post(`${config.baseUrl}/api/v1/payments/methods`, payload, {
    headers: getAuthHeaders(accessToken),
    tags: { name: 'add_payment_method' },
  });

  const success = check(response, {
    'add payment method status is 201': (r) => r.status === 201,
    'add payment method has ID': (r) => {
      const body = parseJsonResponse(r);
      return body && (body.paymentMethodId || body.id);
    },
  });

  if (success) {
    const body = parseJsonResponse(response);
    return {
      paymentMethodId: body.paymentMethodId || body.id,
      last4: body.last4,
      brand: body.brand,
    };
  }

  return null;
}

/**
 * Get payment methods
 * @param {string} accessToken - Access token
 * @returns {array|null} - Payment methods or null
 */
export function getPaymentMethods(accessToken) {
  const response = http.get(`${config.baseUrl}/api/v1/payments/methods`, {
    headers: getAuthHeaders(accessToken),
    tags: { name: 'get_payment_methods' },
  });

  const success = check(response, {
    'get payment methods status is 200': (r) => r.status === 200,
  });

  if (success) {
    const body = parseJsonResponse(response);
    return body.paymentMethods || body;
  }

  return null;
}

/**
 * Delete a payment method
 * @param {string} accessToken - Access token
 * @param {string} paymentMethodId - Payment method ID
 * @returns {boolean} - Success status
 */
export function deletePaymentMethod(accessToken, paymentMethodId) {
  const response = http.del(`${config.baseUrl}/api/v1/payments/methods/${paymentMethodId}`, null, {
    headers: getAuthHeaders(accessToken),
    tags: { name: 'delete_payment_method' },
  });

  const success = check(response, {
    'delete payment method status is 200 or 204': (r) => r.status === 200 || r.status === 204,
  });

  return success;
}

/**
 * Process a payment for a ride
 * @param {string} accessToken - Access token
 * @param {object} paymentDetails - Payment details
 * @returns {object|null} - Payment result or null on failure
 */
export function processPayment(accessToken, paymentDetails) {
  const startTime = Date.now();

  const payload = JSON.stringify({
    rideId: paymentDetails.rideId,
    paymentMethodId: paymentDetails.paymentMethodId,
    amount: paymentDetails.amount,
    currency: paymentDetails.currency || 'USD',
    tip: paymentDetails.tip || 0,
    metadata: {
      source: 'load-test',
      timestamp: new Date().toISOString(),
    },
  });

  const response = http.post(`${config.baseUrl}/api/v1/payments/charge`, payload, {
    headers: getAuthHeaders(accessToken),
    tags: { name: 'process_payment' },
  });

  paymentDuration.add(Date.now() - startTime);

  const success = check(response, {
    'payment status is 200 or 201': (r) => r.status === 200 || r.status === 201,
    'payment has transaction ID': (r) => {
      const body = parseJsonResponse(r);
      return body && (body.transactionId || body.paymentId || body.id);
    },
    'payment status is succeeded': (r) => {
      const body = parseJsonResponse(r);
      return body && (body.status === 'succeeded' || body.status === 'completed');
    },
  });

  paymentSuccessRate.add(success);

  if (success) {
    totalPaymentsProcessed.add(1);
    const body = parseJsonResponse(response);
    return {
      transactionId: body.transactionId || body.paymentId || body.id,
      status: body.status,
      amount: body.amount,
    };
  }

  return null;
}

/**
 * Request a refund for a payment
 * @param {string} accessToken - Access token
 * @param {string} paymentId - Payment/transaction ID
 * @param {number} amount - Refund amount (optional, full refund if not specified)
 * @param {string} reason - Refund reason
 * @returns {object|null} - Refund result or null on failure
 */
export function requestRefund(accessToken, paymentId, amount = null, reason = 'Customer request') {
  const payload = JSON.stringify({
    paymentId: paymentId,
    amount: amount,
    reason: reason,
  });

  const response = http.post(`${config.baseUrl}/api/v1/payments/refund`, payload, {
    headers: getAuthHeaders(accessToken),
    tags: { name: 'request_refund' },
  });

  const success = check(response, {
    'refund status is 200 or 201': (r) => r.status === 200 || r.status === 201,
    'refund has ID': (r) => {
      const body = parseJsonResponse(r);
      return body && (body.refundId || body.id);
    },
  });

  paymentSuccessRate.add(success);

  if (success) {
    const body = parseJsonResponse(response);
    return {
      refundId: body.refundId || body.id,
      status: body.status,
      amount: body.amount,
    };
  }

  return null;
}

/**
 * Get payment history
 * @param {string} accessToken - Access token
 * @param {number} limit - Number of payments to fetch
 * @returns {array|null} - Payment history or null
 */
export function getPaymentHistory(accessToken, limit = 20) {
  const response = http.get(`${config.baseUrl}/api/v1/payments/history?limit=${limit}`, {
    headers: getAuthHeaders(accessToken),
    tags: { name: 'get_payment_history' },
  });

  const success = check(response, {
    'payment history status is 200': (r) => r.status === 200,
  });

  if (success) {
    const body = parseJsonResponse(response);
    return body.payments || body;
  }

  return null;
}

/**
 * Get wallet balance (if applicable)
 * @param {string} accessToken - Access token
 * @returns {object|null} - Wallet balance or null
 */
export function getWalletBalance(accessToken) {
  const response = http.get(`${config.baseUrl}/api/v1/payments/wallet`, {
    headers: getAuthHeaders(accessToken),
    tags: { name: 'get_wallet' },
  });

  const success = check(response, {
    'wallet status is 200': (r) => r.status === 200,
  });

  if (success) {
    return parseJsonResponse(response);
  }

  return null;
}

/**
 * Add funds to wallet
 * @param {string} accessToken - Access token
 * @param {number} amount - Amount to add
 * @param {string} paymentMethodId - Payment method ID
 * @returns {object|null} - Transaction result or null
 */
export function addWalletFunds(accessToken, amount, paymentMethodId) {
  const payload = JSON.stringify({
    amount: amount,
    paymentMethodId: paymentMethodId,
    currency: 'USD',
  });

  const response = http.post(`${config.baseUrl}/api/v1/payments/wallet/topup`, payload, {
    headers: getAuthHeaders(accessToken),
    tags: { name: 'wallet_topup' },
  });

  const success = check(response, {
    'wallet topup status is 200 or 201': (r) => r.status === 200 || r.status === 201,
  });

  if (success) {
    return parseJsonResponse(response);
  }

  return null;
}

/**
 * Apply promo code
 * @param {string} accessToken - Access token
 * @param {string} promoCode - Promo code
 * @returns {object|null} - Promo details or null
 */
export function applyPromoCode(accessToken, promoCode) {
  const payload = JSON.stringify({
    code: promoCode,
  });

  const response = http.post(`${config.baseUrl}/api/v1/payments/promo/apply`, payload, {
    headers: getAuthHeaders(accessToken),
    tags: { name: 'apply_promo' },
  });

  const success = check(response, {
    'apply promo status is 200': (r) => r.status === 200,
  });

  if (success) {
    return parseJsonResponse(response);
  }

  return null;
}

/**
 * Complete payment flow scenario
 * @param {string} accessToken - Access token
 */
export function paymentFlowScenario(accessToken) {
  // Add a payment method
  const paymentMethod = addPaymentMethod(accessToken);
  if (!paymentMethod) {
    console.error('Failed to add payment method');
    return;
  }

  sleep(randomSleep(500, 1000));

  // Verify payment methods
  const methods = getPaymentMethods(accessToken);
  if (!methods || methods.length === 0) {
    console.error('No payment methods found');
    return;
  }

  sleep(randomSleep(500, 1000));

  // Simulate a payment (typically this would be linked to a ride)
  const payment = processPayment(accessToken, {
    rideId: `test-ride-${Date.now()}`,
    paymentMethodId: paymentMethod.paymentMethodId,
    amount: 15 + Math.random() * 50, // Random amount between $15-65
    currency: 'USD',
    tip: Math.random() < 0.7 ? Math.floor(Math.random() * 10) : 0, // 70% chance of tip
  });

  if (payment) {
    sleep(randomSleep(1000, 2000));

    // Check payment history
    getPaymentHistory(accessToken, 5);
  }
}

/**
 * Refund scenario
 * @param {string} accessToken - Access token
 * @param {string} paymentId - Payment ID to refund
 */
export function refundScenario(accessToken, paymentId) {
  // Request a refund
  const refund = requestRefund(accessToken, paymentId, null, 'Load test - automatic refund');

  if (refund) {
    sleep(randomSleep(500, 1000));

    // Verify in payment history
    getPaymentHistory(accessToken, 5);
  }
}
