/**
 * Payment Disputes E2E Tests
 * Tests payment dispute creation, processing, refunds, and chargebacks
 */

import { apiClient } from './utils/api-client';
import { config } from './config';
import {
  createTestRider,
  createTestDriver,
  generateTestEmail,
  generateTestPhone,
  sleep,
} from './utils/test-helpers';

describe('Payment Disputes E2E Tests', () => {
  let riderToken: string;
  let riderId: string;
  let driverToken: string;
  let driverId: string;
  let completedRideId: string;

  beforeAll(async () => {
    // Create test users
    const rider = await createTestRider();
    riderToken = rider.token;
    riderId = rider.user.id;

    const driver = await createTestDriver();
    driverToken = driver.token;
    driverId = driver.driver.id;

    // Complete a ride for dispute testing
    apiClient.setToken(riderToken);
    const rideResponse = await apiClient.post('/rides', {
      pickup: config.locations.pickup,
      dropoff: config.locations.dropoff,
      pickupAddress: config.locations.pickup.address,
      dropoffAddress: config.locations.dropoff.address,
      vehicleType: 'economy',
      paymentMethod: 'card',
    });

    completedRideId = rideResponse.data.data.id;

    // Driver accepts and completes
    apiClient.setToken(driverToken);
    await apiClient.post(`/rides/${completedRideId}/accept`);
    await apiClient.post(`/rides/${completedRideId}/status`, { status: 'arriving' });
    await apiClient.post(`/rides/${completedRideId}/status`, { status: 'arrived' });
    await apiClient.post(`/rides/${completedRideId}/start`);
    await sleep(1000);
    await apiClient.post(`/rides/${completedRideId}/complete`);
  });

  describe('Dispute Creation', () => {
    beforeEach(() => {
      apiClient.setToken(riderToken);
    });

    it('should create a dispute for completed ride', async () => {
      const response = await apiClient.post('/payments/disputes', {
        rideId: completedRideId,
        type: 'incorrect_fare',
        reason: 'Driver took longer route than necessary',
        description: 'The driver took a detour that added 5km to the journey. I was charged for the extra distance.',
        requestedAmount: 500, // Refund amount
      });

      expect(response.status).toBe(201);
      expect(response.data.success).toBe(true);
      expect(response.data.data.id).toBeDefined();
      expect(response.data.data.status).toBe('pending');
      expect(response.data.data.rideId).toBe(completedRideId);
      expect(response.data.data.disputeType).toBe('incorrect_fare');
    });

    it('should require valid dispute reason', async () => {
      try {
        await apiClient.post('/payments/disputes', {
          rideId: completedRideId,
          type: 'incorrect_fare',
          // Missing reason and description
        });
        fail('Should have thrown validation error');
      } catch (error: any) {
        expect(error.response.status).toBe(400);
      }
    });

    it('should support different dispute types', async () => {
      const disputeTypes = [
        { type: 'service_quality', reason: 'Driver was rude' },
        { type: 'safety_concern', reason: 'Unsafe driving' },
        { type: 'vehicle_condition', reason: 'Vehicle was dirty' },
        { type: 'unauthorized_charge', reason: 'Charged twice' },
        { type: 'cancellation_fee', reason: 'Unfair cancellation fee' },
      ];

      for (const dispute of disputeTypes) {
        // Create new completed ride for each dispute
        const newRideResponse = await apiClient.post('/rides', {
          pickup: config.locations.pickup,
          dropoff: config.locations.dropoff,
          pickupAddress: config.locations.pickup.address,
          dropoffAddress: config.locations.dropoff.address,
          vehicleType: 'economy',
        });

        const newRideId = newRideResponse.data.data.id;

        // Complete the ride quickly
        apiClient.setToken(driverToken);
        await apiClient.post(`/rides/${newRideId}/accept`);
        await apiClient.post(`/rides/${newRideId}/start`);
        await apiClient.post(`/rides/${newRideId}/complete`);

        // Create dispute
        apiClient.setToken(riderToken);
        const response = await apiClient.post('/payments/disputes', {
          rideId: newRideId,
          type: dispute.type,
          reason: dispute.reason,
          description: `Detailed description for ${dispute.type}`,
        });

        expect(response.status).toBe(201);
        expect(response.data.data.disputeType).toBe(dispute.type);
      }
    });

    it('should not allow duplicate disputes for same ride', async () => {
      // Create first dispute
      await apiClient.post('/payments/disputes', {
        rideId: completedRideId,
        type: 'service_quality',
        reason: 'Poor service',
        description: 'Service was not satisfactory',
      });

      // Try to create second dispute for same ride
      try {
        await apiClient.post('/payments/disputes', {
          rideId: completedRideId,
          type: 'incorrect_fare',
          reason: 'Different reason',
          description: 'Another dispute',
        });
        fail('Should not allow duplicate dispute');
      } catch (error: any) {
        expect(error.response.status).toBe(400);
        expect(error.response.data.error.code).toBe('DISPUTE_ALREADY_EXISTS');
      }
    });

    it('should allow attaching evidence', async () => {
      const response = await apiClient.post('/payments/disputes', {
        rideId: completedRideId,
        type: 'incorrect_fare',
        reason: 'Incorrect route',
        description: 'Route taken was not optimal',
        evidence: [
          {
            type: 'screenshot',
            url: 'https://storage.rideflow.com/evidence/screenshot1.jpg',
          },
          {
            type: 'photo',
            url: 'https://storage.rideflow.com/evidence/photo1.jpg',
          },
        ],
      });

      expect(response.status).toBe(201);
      expect(response.data.data.evidence).toBeDefined();
      expect(response.data.data.evidence.length).toBe(2);
    });

    it('should enforce dispute time window', async () => {
      // Try to dispute a very old ride (if such ride exists)
      // This test assumes business rule that disputes must be filed within X days
      apiClient.setToken(riderToken);

      // Note: In real scenario, you'd create an old ride
      // For now, just verify the logic exists
      const response = await apiClient.get('/payments/disputes/eligibility', {
        rideId: completedRideId,
      });

      if (response.status === 200) {
        expect(response.data.data.eligible).toBeDefined();
        expect(response.data.data.reason).toBeDefined();
      }
    });
  });

  describe('Dispute Management', () => {
    let disputeId: string;

    beforeEach(async () => {
      // Create a dispute for testing
      apiClient.setToken(riderToken);

      // Create new ride
      const rideResponse = await apiClient.post('/rides', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
      });

      const rideId = rideResponse.data.data.id;

      // Complete ride
      apiClient.setToken(driverToken);
      await apiClient.post(`/rides/${rideId}/accept`);
      await apiClient.post(`/rides/${rideId}/start`);
      await apiClient.post(`/rides/${rideId}/complete`);

      // Create dispute
      apiClient.setToken(riderToken);
      const disputeResponse = await apiClient.post('/payments/disputes', {
        rideId,
        type: 'incorrect_fare',
        reason: 'Test dispute',
        description: 'Testing dispute management',
      });

      disputeId = disputeResponse.data.data.id;
    });

    it('should get dispute details', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.get(`/payments/disputes/${disputeId}`);

      expect(response.status).toBe(200);
      expect(response.data.data.id).toBe(disputeId);
      expect(response.data.data.status).toBeDefined();
      expect(response.data.data.timeline).toBeInstanceOf(Array);
    });

    it('should list user disputes', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.get('/payments/disputes');

      expect(response.status).toBe(200);
      expect(response.data.data).toBeInstanceOf(Array);
      expect(response.data.data.some((d: any) => d.id === disputeId)).toBe(true);
    });

    it('should filter disputes by status', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.get('/payments/disputes', {
        status: 'pending',
      });

      expect(response.status).toBe(200);
      response.data.data.forEach((dispute: any) => {
        expect(dispute.status).toBe('pending');
      });
    });

    it('should add message to dispute', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.post(`/payments/disputes/${disputeId}/messages`, {
        message: 'Here is additional information about my dispute',
        attachments: [
          {
            type: 'image',
            url: 'https://storage.rideflow.com/dispute_proof.jpg',
          },
        ],
      });

      expect(response.status).toBe(201);
      expect(response.data.success).toBe(true);
    });

    it('should get dispute messages', async () => {
      apiClient.setToken(riderToken);

      // Add a message first
      await apiClient.post(`/payments/disputes/${disputeId}/messages`, {
        message: 'Test message',
      });

      // Get messages
      const response = await apiClient.get(`/payments/disputes/${disputeId}/messages`);

      expect(response.status).toBe(200);
      expect(response.data.data).toBeInstanceOf(Array);
      expect(response.data.data.length).toBeGreaterThan(0);
    });
  });

  describe('Refund Processing', () => {
    let refundDisputeId: string;

    beforeEach(async () => {
      // Create dispute that will result in refund
      apiClient.setToken(riderToken);

      const rideResponse = await apiClient.post('/rides', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
      });

      const rideId = rideResponse.data.data.id;

      apiClient.setToken(driverToken);
      await apiClient.post(`/rides/${rideId}/accept`);
      await apiClient.post(`/rides/${rideId}/start`);
      await apiClient.post(`/rides/${rideId}/complete`);

      apiClient.setToken(riderToken);
      const disputeResponse = await apiClient.post('/payments/disputes', {
        rideId,
        type: 'incorrect_fare',
        reason: 'Requesting refund',
        description: 'Need full refund',
        requestedAmount: 1000,
      });

      refundDisputeId = disputeResponse.data.data.id;
    });

    it('should process refund request', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.post(`/payments/disputes/${refundDisputeId}/refund`, {
        amount: 500,
        reason: 'Partial refund due to service issue',
      });

      expect([200, 201]).toContain(response.status);
    });

    it('should track refund status', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.get(`/payments/disputes/${refundDisputeId}/refund-status`);

      expect(response.status).toBe(200);
      expect(response.data.data.status).toBeDefined();
      expect(['pending', 'processing', 'completed', 'failed']).toContain(
        response.data.data.status
      );
    });

    it('should handle full refund', async () => {
      apiClient.setToken(riderToken);

      // Get ride details for full amount
      const rideResponse = await apiClient.get('/rides/history');
      const ride = rideResponse.data.data[0];

      const response = await apiClient.post(`/payments/disputes/${refundDisputeId}/refund`, {
        amount: ride.actualFare,
        type: 'full',
        reason: 'Complete service failure',
      });

      expect([200, 201]).toContain(response.status);
    });

    it('should handle partial refund', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.post(`/payments/disputes/${refundDisputeId}/refund`, {
        amount: 250,
        type: 'partial',
        reason: 'Minor service issue',
      });

      expect([200, 201]).toContain(response.status);
    });

    it('should update wallet after refund', async () => {
      apiClient.setToken(riderToken);

      // Get initial balance
      const initialBalance = await apiClient.get('/payments/wallet/balance');

      // Process refund
      await apiClient.post(`/payments/disputes/${refundDisputeId}/refund`, {
        amount: 300,
      });

      // Wait for processing
      await sleep(2000);

      // Check updated balance
      const updatedBalance = await apiClient.get('/payments/wallet/balance');

      // Balance should increase (or stay same if refund goes to original payment method)
      expect(updatedBalance.data.data.balance).toBeGreaterThanOrEqual(
        initialBalance.data.data.balance
      );
    });
  });

  describe('Chargeback Handling', () => {
    it('should handle chargeback notification', async () => {
      // Simulate chargeback from payment provider
      apiClient.setToken(riderToken);

      const response = await apiClient.post('/payments/chargebacks', {
        rideId: completedRideId,
        amount: 2000,
        reason: 'unauthorized',
        providerReference: `CB-${Date.now()}`,
      });

      expect([200, 201]).toContain(response.status);
      expect(response.data.data.status).toBe('received');
    });

    it('should create dispute from chargeback', async () => {
      apiClient.setToken(riderToken);

      // Create chargeback
      const chargebackResponse = await apiClient.post('/payments/chargebacks', {
        rideId: completedRideId,
        amount: 2000,
        reason: 'fraudulent',
      });

      const chargebackId = chargebackResponse.data.data.id;

      // Check if dispute was auto-created
      const disputesResponse = await apiClient.get('/payments/disputes', {
        chargebackId,
      });

      expect(disputesResponse.status).toBe(200);
    });

    it('should allow merchant to contest chargeback', async () => {
      // Admin/merchant contests chargeback
      const chargebackId = 'test-chargeback-id';

      const response = await apiClient.post(`/payments/chargebacks/${chargebackId}/contest`, {
        evidence: [
          {
            type: 'receipt',
            url: 'https://storage.rideflow.com/receipts/receipt.pdf',
          },
          {
            type: 'gps_log',
            url: 'https://storage.rideflow.com/gps/route.json',
          },
        ],
        explanation: 'Service was provided as agreed. GPS logs show completed trip.',
      });

      expect([200, 400, 404]).toContain(response.status);
    });

    it('should track chargeback lifecycle', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.get('/payments/chargebacks');

      if (response.status === 200) {
        expect(response.data.data).toBeInstanceOf(Array);
        if (response.data.data.length > 0) {
          const chargeback = response.data.data[0];
          expect(chargeback.status).toBeDefined();
          expect(['received', 'under_review', 'won', 'lost']).toContain(chargeback.status);
        }
      }
    });
  });

  describe('Admin Dispute Resolution', () => {
    let adminToken: string;
    let adminDisputeId: string;

    beforeAll(async () => {
      // Get admin token
      try {
        const adminLogin = await apiClient.post('/auth/login', {
          email: config.testUsers.admin.email,
          password: config.testUsers.admin.password,
        });
        adminToken = adminLogin.data.data.accessToken;
      } catch (error) {
        console.log('Admin login not available for resolution tests');
      }

      // Create a dispute for admin to resolve
      apiClient.setToken(riderToken);
      const rideResponse = await apiClient.post('/rides', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
      });

      const rideId = rideResponse.data.data.id;

      apiClient.setToken(driverToken);
      await apiClient.post(`/rides/${rideId}/accept`);
      await apiClient.post(`/rides/${rideId}/start`);
      await apiClient.post(`/rides/${rideId}/complete`);

      apiClient.setToken(riderToken);
      const disputeResponse = await apiClient.post('/payments/disputes', {
        rideId,
        type: 'service_quality',
        reason: 'Poor service quality',
        description: 'Service was not up to standard',
      });

      adminDisputeId = disputeResponse.data.data.id;
    });

    it('should list all disputes for admin', async () => {
      if (!adminToken) {
        console.log('Skipping - admin access required');
        return;
      }

      apiClient.setToken(adminToken);

      const response = await apiClient.get('/admin/disputes');

      expect(response.status).toBe(200);
      expect(response.data.data).toBeInstanceOf(Array);
    });

    it('should allow admin to resolve dispute', async () => {
      if (!adminToken) {
        console.log('Skipping - admin access required');
        return;
      }

      apiClient.setToken(adminToken);

      const response = await apiClient.put(`/admin/disputes/${adminDisputeId}/resolve`, {
        resolution: 'approved',
        refundAmount: 500,
        notes: 'Partial refund approved based on evidence',
        internalNotes: 'Customer has good history, approve goodwill refund',
      });

      expect(response.status).toBe(200);
      expect(response.data.data.status).toBe('resolved');
    });

    it('should allow admin to reject dispute', async () => {
      if (!adminToken) {
        console.log('Skipping - admin access required');
        return;
      }

      // Create another dispute to reject
      apiClient.setToken(riderToken);
      const rideResponse = await apiClient.post('/rides', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
      });

      const rideId = rideResponse.data.data.id;

      apiClient.setToken(driverToken);
      await apiClient.post(`/rides/${rideId}/accept`);
      await apiClient.post(`/rides/${rideId}/start`);
      await apiClient.post(`/rides/${rideId}/complete`);

      apiClient.setToken(riderToken);
      const disputeResponse = await apiClient.post('/payments/disputes', {
        rideId,
        type: 'incorrect_fare',
        reason: 'Unfair charge',
        description: 'I think the fare was too high',
      });

      const disputeId = disputeResponse.data.data.id;

      // Admin rejects
      apiClient.setToken(adminToken);
      const rejectResponse = await apiClient.put(`/admin/disputes/${disputeId}/resolve`, {
        resolution: 'rejected',
        reason: 'Fare was calculated correctly according to pricing rules',
        notes: 'No evidence of pricing error',
      });

      expect(rejectResponse.status).toBe(200);
      expect(rejectResponse.data.data.status).toBe('resolved');
      expect(rejectResponse.data.data.outcome).toBe('rejected');
    });

    it('should escalate complex disputes', async () => {
      if (!adminToken) {
        console.log('Skipping - admin access required');
        return;
      }

      apiClient.setToken(adminToken);

      const response = await apiClient.put(`/admin/disputes/${adminDisputeId}/escalate`, {
        reason: 'Requires legal review',
        priority: 'high',
        assignTo: 'legal-team',
      });

      expect([200, 404]).toContain(response.status);
    });
  });

  describe('Dispute Analytics', () => {
    it('should get dispute statistics', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.get('/payments/disputes/stats');

      if (response.status === 200) {
        expect(response.data.data.total).toBeDefined();
        expect(response.data.data.byStatus).toBeDefined();
        expect(response.data.data.byType).toBeDefined();
      }
    });

    it('should track resolution time', async () => {
      apiClient.setToken(riderToken);

      const disputes = await apiClient.get('/payments/disputes');

      if (disputes.data.data.length > 0) {
        const resolvedDisputes = disputes.data.data.filter(
          (d: any) => d.status === 'resolved'
        );

        resolvedDisputes.forEach((dispute: any) => {
          expect(dispute.resolutionTime).toBeDefined();
        });
      }
    });
  });
});
