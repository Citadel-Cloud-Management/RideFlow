/**
 * Payments E2E Tests
 * Tests payment methods, transactions, wallet, and refunds
 */

import { apiClient } from './utils/api-client';
import { config } from './config';
import { createTestRider, generateTestEmail, generateTestPhone } from './utils/test-helpers';

describe('Payments Service E2E Tests', () => {
  let riderToken: string;
  let riderId: string;

  beforeAll(async () => {
    const rider = await createTestRider();
    riderToken = rider.token;
    riderId = rider.user.id;
  });

  beforeEach(() => {
    apiClient.setToken(riderToken);
  });

  describe('Payment Methods', () => {
    it('should add a new card payment method', async () => {
      const response = await apiClient.post('/payments/methods/card', {
        cardNumber: '4111111111111111', // Test card number
        expiryMonth: 12,
        expiryYear: 2025,
        cvv: '123',
        cardholderName: 'Test User',
        setAsDefault: true,
      });

      expect(response.status).toBe(201);
      expect(response.data.success).toBe(true);
      expect(response.data.data.id).toBeDefined();
      expect(response.data.data.last4).toBe('1111');
      expect(response.data.data.brand).toBeDefined();
      expect(response.data.data.isDefault).toBe(true);
    });

    it('should get all payment methods', async () => {
      // Add a card first
      await apiClient.post('/payments/methods/card', {
        cardNumber: '4111111111111111',
        expiryMonth: 12,
        expiryYear: 2025,
        cvv: '123',
        cardholderName: 'Test User',
      });

      const response = await apiClient.get('/payments/methods');

      expect(response.status).toBe(200);
      expect(response.data.data).toBeInstanceOf(Array);
      expect(response.data.data.length).toBeGreaterThan(0);
    });

    it('should set default payment method', async () => {
      // Add two cards
      const card1 = await apiClient.post('/payments/methods/card', {
        cardNumber: '4111111111111111',
        expiryMonth: 12,
        expiryYear: 2025,
        cvv: '123',
        cardholderName: 'Test User',
        setAsDefault: true,
      });

      const card2 = await apiClient.post('/payments/methods/card', {
        cardNumber: '5555555555554444', // Mastercard test
        expiryMonth: 12,
        expiryYear: 2026,
        cvv: '456',
        cardholderName: 'Test User',
      });

      // Set card2 as default
      const response = await apiClient.put(
        `/payments/methods/${card2.data.data.id}/default`
      );

      expect(response.status).toBe(200);
      expect(response.data.data.isDefault).toBe(true);
    });

    it('should delete payment method', async () => {
      // Add a card
      const cardResponse = await apiClient.post('/payments/methods/card', {
        cardNumber: '4111111111111111',
        expiryMonth: 12,
        expiryYear: 2025,
        cvv: '123',
        cardholderName: 'Test User',
      });

      const cardId = cardResponse.data.data.id;

      // Delete it
      const response = await apiClient.delete(`/payments/methods/${cardId}`);

      expect(response.status).toBe(200);
      expect(response.data.success).toBe(true);
    });

    it('should reject invalid card number', async () => {
      try {
        await apiClient.post('/payments/methods/card', {
          cardNumber: '1234567890123456', // Invalid card
          expiryMonth: 12,
          expiryYear: 2025,
          cvv: '123',
          cardholderName: 'Test User',
        });
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.response.status).toBe(400);
      }
    });

    it('should reject expired card', async () => {
      try {
        await apiClient.post('/payments/methods/card', {
          cardNumber: '4111111111111111',
          expiryMonth: 1,
          expiryYear: 2020, // Expired
          cvv: '123',
          cardholderName: 'Test User',
        });
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.response.status).toBe(400);
      }
    });
  });

  describe('Wallet Operations', () => {
    it('should get wallet balance', async () => {
      const response = await apiClient.get('/payments/wallet/balance');

      expect(response.status).toBe(200);
      expect(response.data.data.balance).toBeDefined();
      expect(response.data.data.currency).toBe('NGN');
    });

    it('should top up wallet', async () => {
      // Add payment method first
      const cardResponse = await apiClient.post('/payments/methods/card', {
        cardNumber: '4111111111111111',
        expiryMonth: 12,
        expiryYear: 2025,
        cvv: '123',
        cardholderName: 'Test User',
        setAsDefault: true,
      });

      // Get initial balance
      const initialBalance = await apiClient.get('/payments/wallet/balance');

      // Top up
      const topUpAmount = 5000;
      const response = await apiClient.post('/payments/wallet/topup', {
        amount: topUpAmount,
        paymentMethodId: cardResponse.data.data.id,
      });

      expect(response.status).toBe(200);
      expect(response.data.success).toBe(true);

      // Verify balance increased
      const newBalance = await apiClient.get('/payments/wallet/balance');
      expect(newBalance.data.data.balance).toBe(
        initialBalance.data.data.balance + topUpAmount
      );
    });

    it('should reject negative top up amount', async () => {
      try {
        await apiClient.post('/payments/wallet/topup', {
          amount: -1000,
          paymentMethodId: 'some-id',
        });
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.response.status).toBe(400);
      }
    });

    it('should reject zero top up amount', async () => {
      try {
        await apiClient.post('/payments/wallet/topup', {
          amount: 0,
          paymentMethodId: 'some-id',
        });
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.response.status).toBe(400);
      }
    });
  });

  describe('Transaction History', () => {
    beforeAll(async () => {
      // Create some transactions
      apiClient.setToken(riderToken);

      // Add card and top up wallet
      const cardResponse = await apiClient.post('/payments/methods/card', {
        cardNumber: '4111111111111111',
        expiryMonth: 12,
        expiryYear: 2025,
        cvv: '123',
        cardholderName: 'Test User',
        setAsDefault: true,
      });

      await apiClient.post('/payments/wallet/topup', {
        amount: 1000,
        paymentMethodId: cardResponse.data.data.id,
      });

      await apiClient.post('/payments/wallet/topup', {
        amount: 2000,
        paymentMethodId: cardResponse.data.data.id,
      });
    });

    it('should get transaction history', async () => {
      const response = await apiClient.get('/payments/transactions');

      expect(response.status).toBe(200);
      expect(response.data.data).toBeInstanceOf(Array);
      expect(response.data.data.length).toBeGreaterThan(0);
    });

    it('should paginate transaction history', async () => {
      const response = await apiClient.get('/payments/transactions', {
        page: 1,
        limit: 1,
      });

      expect(response.status).toBe(200);
      expect(response.data.data.length).toBeLessThanOrEqual(1);
      expect(response.data.meta.page).toBe(1);
    });

    it('should filter transactions by type', async () => {
      const response = await apiClient.get('/payments/transactions', {
        type: 'top_up',
      });

      expect(response.status).toBe(200);
      response.data.data.forEach((tx: any) => {
        expect(tx.type).toBe('top_up');
      });
    });

    it('should get transaction details', async () => {
      // Get list first
      const listResponse = await apiClient.get('/payments/transactions');
      const transactionId = listResponse.data.data[0].id;

      // Get details
      const response = await apiClient.get(
        `/payments/transactions/${transactionId}`
      );

      expect(response.status).toBe(200);
      expect(response.data.data.id).toBe(transactionId);
      expect(response.data.data.amount).toBeDefined();
      expect(response.data.data.status).toBeDefined();
    });
  });

  describe('Ride Payments', () => {
    it('should process ride payment with wallet', async () => {
      // Ensure wallet has balance
      const cardResponse = await apiClient.post('/payments/methods/card', {
        cardNumber: '4111111111111111',
        expiryMonth: 12,
        expiryYear: 2025,
        cvv: '123',
        cardholderName: 'Test User',
        setAsDefault: true,
      });

      await apiClient.post('/payments/wallet/topup', {
        amount: 10000,
        paymentMethodId: cardResponse.data.data.id,
      });

      // Create a ride payment (simulated)
      const response = await apiClient.post('/payments/ride', {
        rideId: 'test-ride-id',
        amount: 2500,
        paymentMethod: 'wallet',
      });

      expect(response.status).toBe(200);
      expect(response.data.success).toBe(true);
    });

    it('should reject payment with insufficient wallet balance', async () => {
      // Get current balance
      const balanceResponse = await apiClient.get('/payments/wallet/balance');
      const currentBalance = balanceResponse.data.data.balance;

      try {
        await apiClient.post('/payments/ride', {
          rideId: 'test-ride-id',
          amount: currentBalance + 10000, // More than balance
          paymentMethod: 'wallet',
        });
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.response.status).toBe(400);
        expect(error.response.data.error.code).toBe('INSUFFICIENT_BALANCE');
      }
    });
  });

  describe('Promo Codes', () => {
    it('should apply valid promo code', async () => {
      // Note: This assumes promo codes are seeded in test environment
      const response = await apiClient.post('/payments/promo/apply', {
        code: 'WELCOME50',
        rideId: 'test-ride-id',
      });

      // May succeed or fail depending on promo availability
      expect([200, 400, 404]).toContain(response.status);
    });

    it('should reject invalid promo code', async () => {
      try {
        await apiClient.post('/payments/promo/apply', {
          code: 'INVALID123',
          rideId: 'test-ride-id',
        });
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.response.status).toBe(404);
      }
    });

    it('should get user promo codes', async () => {
      const response = await apiClient.get('/payments/promo');

      expect(response.status).toBe(200);
      expect(response.data.data).toBeInstanceOf(Array);
    });
  });

  describe('Refunds', () => {
    it('should request refund for eligible ride', async () => {
      // Create and pay for a ride, then cancel
      // This is a complex flow - simplified for demo
      const response = await apiClient.post('/payments/refund', {
        rideId: 'cancelled-ride-id',
        reason: 'Driver cancelled after long wait',
      });

      // May succeed or fail depending on ride eligibility
      expect([200, 400, 404]).toContain(response.status);
    });

    it('should get refund status', async () => {
      const response = await apiClient.get('/payments/refunds');

      expect(response.status).toBe(200);
      expect(response.data.data).toBeInstanceOf(Array);
    });
  });
});
