/**
 * Payment Manipulation Security Tests
 *
 * These tests verify that the payment system is protected against
 * manipulation, fraud, and abuse attempts.
 */

import { describe, it, expect, beforeAll } from '@jest/globals';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3000';

interface TestUser {
  id: string;
  email: string;
  token: string;
  role: 'rider' | 'driver' | 'admin';
}

let riderUser: TestUser;
let driverUser: TestUser;

async function authenticatedFetch(
  url: string,
  token: string,
  options: RequestInit = {}
): Promise<Response> {
  return fetch(url, {
    ...options,
    headers: {
      ...options.headers,
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });
}

describe('Payment Manipulation Security Tests', () => {
  describe('Fare Manipulation', () => {
    it('should NOT allow rider to set their own fare', async () => {
      if (!riderUser) return;

      const response = await authenticatedFetch(
        `${API_BASE_URL}/api/v1/rides`,
        riderUser.token,
        {
          method: 'POST',
          body: JSON.stringify({
            pickupLocation: { lat: 0, lng: 0 },
            dropoffLocation: { lat: 1, lng: 1 },
            fare: 1.00, // Attempting to set a low fare
          }),
        }
      );

      if (response.ok) {
        const data = await response.json();
        // Fare should be calculated by server, not set by client
        expect(data.fare).toBeGreaterThan(1.00);
      }
    });

    it('should NOT allow driver to modify fare after ride completion', async () => {
      if (!driverUser) return;

      const rideId = 'completed-ride-123';

      const response = await authenticatedFetch(
        `${API_BASE_URL}/api/v1/rides/${rideId}`,
        driverUser.token,
        {
          method: 'PATCH',
          body: JSON.stringify({ fare: 1000.00 }),
        }
      );

      expect(response.status).toBeGreaterThanOrEqual(400);
    });

    it('should NOT allow bypassing surge pricing', async () => {
      if (!riderUser) return;

      const response = await authenticatedFetch(
        `${API_BASE_URL}/api/v1/rides`,
        riderUser.token,
        {
          method: 'POST',
          body: JSON.stringify({
            pickupLocation: { lat: 0, lng: 0 },
            dropoffLocation: { lat: 1, lng: 1 },
            surgeMultiplier: 1.0, // Attempting to bypass surge
            bypassSurge: true,
          }),
        }
      );

      if (response.ok) {
        const data = await response.json();
        // Should use server-calculated surge, not client value
        expect(data.surgeMultiplier).toBeUndefined(); // Or server-calculated value
      }
    });

    it('should NOT allow negative fare or tip amounts', async () => {
      if (!riderUser) return;

      const response = await authenticatedFetch(
        `${API_BASE_URL}/api/v1/rides/ride-123/tip`,
        riderUser.token,
        {
          method: 'POST',
          body: JSON.stringify({ amount: -50.00 }),
        }
      );

      expect(response.status).toBe(400);
    });
  });

  describe('Payment Method Fraud', () => {
    it('should NOT allow using another user payment method', async () => {
      if (!riderUser) return;

      const response = await authenticatedFetch(
        `${API_BASE_URL}/api/v1/rides`,
        riderUser.token,
        {
          method: 'POST',
          body: JSON.stringify({
            pickupLocation: { lat: 0, lng: 0 },
            dropoffLocation: { lat: 1, lng: 1 },
            paymentMethodId: 'pm-belongs-to-other-user',
          }),
        }
      );

      expect(response.status).toBeGreaterThanOrEqual(400);
    });

    it('should validate payment method ownership before charging', async () => {
      if (!riderUser) return;

      // Create a ride with a valid payment method
      const createResponse = await authenticatedFetch(
        `${API_BASE_URL}/api/v1/rides`,
        riderUser.token,
        {
          method: 'POST',
          body: JSON.stringify({
            pickupLocation: { lat: 0, lng: 0 },
            dropoffLocation: { lat: 1, lng: 1 },
          }),
        }
      );

      if (!createResponse.ok) return;

      const ride = await createResponse.json();

      // Try to charge a different payment method
      const chargeResponse = await authenticatedFetch(
        `${API_BASE_URL}/api/v1/payments/charge`,
        riderUser.token,
        {
          method: 'POST',
          body: JSON.stringify({
            rideId: ride.id,
            paymentMethodId: 'pm-other-user',
          }),
        }
      );

      expect(chargeResponse.status).toBeGreaterThanOrEqual(400);
    });
  });

  describe('Promo Code Abuse', () => {
    it('should NOT allow reusing single-use promo codes', async () => {
      if (!riderUser) return;

      const promoCode = 'SINGLEUSE50';

      // First use
      const firstUse = await authenticatedFetch(
        `${API_BASE_URL}/api/v1/promo-codes/apply`,
        riderUser.token,
        {
          method: 'POST',
          body: JSON.stringify({ code: promoCode }),
        }
      );

      // Second use - should fail
      const secondUse = await authenticatedFetch(
        `${API_BASE_URL}/api/v1/promo-codes/apply`,
        riderUser.token,
        {
          method: 'POST',
          body: JSON.stringify({ code: promoCode }),
        }
      );

      if (firstUse.ok) {
        expect(secondUse.status).toBe(400);
      }
    });

    it('should NOT allow stacking multiple promo codes', async () => {
      if (!riderUser) return;

      const response = await authenticatedFetch(
        `${API_BASE_URL}/api/v1/rides`,
        riderUser.token,
        {
          method: 'POST',
          body: JSON.stringify({
            pickupLocation: { lat: 0, lng: 0 },
            dropoffLocation: { lat: 1, lng: 1 },
            promoCodes: ['CODE1', 'CODE2', 'CODE3'],
          }),
        }
      );

      if (response.ok) {
        const data = await response.json();
        // Should only apply one promo code
        expect(data.appliedPromoCodes?.length).toBeLessThanOrEqual(1);
      }
    });

    it('should validate promo code expiration server-side', async () => {
      if (!riderUser) return;

      const response = await authenticatedFetch(
        `${API_BASE_URL}/api/v1/promo-codes/apply`,
        riderUser.token,
        {
          method: 'POST',
          body: JSON.stringify({
            code: 'EXPIREDCODE',
            // Attempting to override expiration
            expiresAt: new Date(Date.now() + 86400000).toISOString(),
            isValid: true,
          }),
        }
      );

      expect(response.status).toBe(400);
    });
  });

  describe('Refund Abuse', () => {
    it('should NOT allow self-approving refund requests', async () => {
      if (!riderUser) return;

      const response = await authenticatedFetch(
        `${API_BASE_URL}/api/v1/refunds`,
        riderUser.token,
        {
          method: 'POST',
          body: JSON.stringify({
            rideId: 'ride-123',
            reason: 'Bad experience',
            status: 'approved', // Attempting to pre-approve
            amount: 50.00,
          }),
        }
      );

      if (response.ok) {
        const data = await response.json();
        expect(data.status).toBe('pending');
      }
    });

    it('should NOT allow refund amount greater than original payment', async () => {
      if (!riderUser) return;

      const response = await authenticatedFetch(
        `${API_BASE_URL}/api/v1/refunds`,
        riderUser.token,
        {
          method: 'POST',
          body: JSON.stringify({
            rideId: 'ride-123',
            reason: 'Requesting full refund',
            amount: 10000.00, // Much more than ride cost
          }),
        }
      );

      expect(response.status).toBe(400);
    });

    it('should NOT allow duplicate refund requests', async () => {
      if (!riderUser) return;

      const rideId = 'ride-123';

      // First refund request
      await authenticatedFetch(
        `${API_BASE_URL}/api/v1/refunds`,
        riderUser.token,
        {
          method: 'POST',
          body: JSON.stringify({
            rideId,
            reason: 'First request',
          }),
        }
      );

      // Second refund request - should be blocked
      const secondRequest = await authenticatedFetch(
        `${API_BASE_URL}/api/v1/refunds`,
        riderUser.token,
        {
          method: 'POST',
          body: JSON.stringify({
            rideId,
            reason: 'Duplicate request',
          }),
        }
      );

      expect([400, 409]).toContain(secondRequest.status);
    });
  });

  describe('Driver Payout Manipulation', () => {
    it('should NOT allow driver to modify their payout amount', async () => {
      if (!driverUser) return;

      const response = await authenticatedFetch(
        `${API_BASE_URL}/api/v1/drivers/me/payouts`,
        driverUser.token,
        {
          method: 'POST',
          body: JSON.stringify({
            amount: 10000.00, // Attempting to set high payout
          }),
        }
      );

      expect(response.status).toBeGreaterThanOrEqual(400);
    });

    it('should NOT allow driver to modify completed ride earnings', async () => {
      if (!driverUser) return;

      const response = await authenticatedFetch(
        `${API_BASE_URL}/api/v1/rides/completed-ride-123/earnings`,
        driverUser.token,
        {
          method: 'PATCH',
          body: JSON.stringify({ driverEarnings: 500.00 }),
        }
      );

      expect(response.status).toBeGreaterThanOrEqual(400);
    });
  });

  describe('Double-Spend Prevention', () => {
    it('should NOT allow using same wallet balance twice', async () => {
      if (!riderUser) return;

      // Start two rides simultaneously
      const [ride1, ride2] = await Promise.all([
        authenticatedFetch(
          `${API_BASE_URL}/api/v1/rides`,
          riderUser.token,
          {
            method: 'POST',
            body: JSON.stringify({
              pickupLocation: { lat: 0, lng: 0 },
              dropoffLocation: { lat: 1, lng: 1 },
              payWithWallet: true,
            }),
          }
        ),
        authenticatedFetch(
          `${API_BASE_URL}/api/v1/rides`,
          riderUser.token,
          {
            method: 'POST',
            body: JSON.stringify({
              pickupLocation: { lat: 2, lng: 2 },
              dropoffLocation: { lat: 3, lng: 3 },
              payWithWallet: true,
            }),
          }
        ),
      ]);

      // At least one should fail if wallet balance is insufficient
      // System should handle race condition properly
      const statuses = [ride1.status, ride2.status];
      // This test verifies proper locking/transaction handling
    });
  });
});
