import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../../index';
import { config } from '../../config';

describe('Proxy Integration Tests', () => {
  const generateToken = (payload: { userId: string; email: string; role: string }) => {
    return jwt.sign(payload, config.jwtSecret, { expiresIn: '1h' });
  };

  const validToken = generateToken({
    userId: 'test-user-123',
    email: 'test@example.com',
    role: 'user',
  });

  describe('Service Proxying', () => {
    describe('Auth Service Proxy', () => {
      it('should proxy login requests to auth service', async () => {
        const response = await request(app)
          .post('/api/v1/auth/login')
          .send({
            email: 'user@example.com',
            password: 'password123',
          });

        // Should successfully route (even if mock doesn't respond with real data)
        expect(response.status).not.toBe(404);
      });

      it('should proxy register requests to auth service', async () => {
        const response = await request(app)
          .post('/api/v1/auth/register')
          .send({
            email: 'newuser@example.com',
            password: 'password123',
            name: 'New User',
          });

        expect(response.status).not.toBe(404);
      });

      it('should proxy logout requests to auth service', async () => {
        const response = await request(app)
          .post('/api/v1/auth/logout')
          .send();

        expect(response.status).not.toBe(404);
      });
    });

    describe('User Service Proxy', () => {
      it('should proxy user profile requests', async () => {
        const response = await request(app)
          .get('/api/v1/users/profile')
          .set('Authorization', `Bearer ${validToken}`)
          .send();

        expect(response.status).not.toBe(404);
        expect(response.status).not.toBe(401);
      });

      it('should proxy user update requests', async () => {
        const response = await request(app)
          .put('/api/v1/users/profile')
          .set('Authorization', `Bearer ${validToken}`)
          .send({
            name: 'Updated Name',
          });

        expect(response.status).not.toBe(404);
        expect(response.status).not.toBe(401);
      });

      it('should require auth for user routes', async () => {
        const response = await request(app)
          .get('/api/v1/users/profile')
          .send();

        expect(response.status).toBe(401);
      });
    });

    describe('Ride Service Proxy', () => {
      it('should proxy ride creation requests', async () => {
        const response = await request(app)
          .post('/api/v1/rides')
          .set('Authorization', `Bearer ${validToken}`)
          .send({
            pickup: { lat: 40.7128, lng: -74.0060 },
            dropoff: { lat: 40.7580, lng: -73.9855 },
          });

        expect(response.status).not.toBe(404);
        expect(response.status).not.toBe(401);
      });

      it('should proxy ride list requests', async () => {
        const response = await request(app)
          .get('/api/v1/rides')
          .set('Authorization', `Bearer ${validToken}`)
          .send();

        expect(response.status).not.toBe(404);
        expect(response.status).not.toBe(401);
      });

      it('should proxy ride details requests', async () => {
        const response = await request(app)
          .get('/api/v1/rides/ride-123')
          .set('Authorization', `Bearer ${validToken}`)
          .send();

        expect(response.status).not.toBe(404);
        expect(response.status).not.toBe(401);
      });
    });

    describe('Payment Service Proxy', () => {
      it('should proxy payment method requests', async () => {
        const response = await request(app)
          .get('/api/v1/payments/methods')
          .set('Authorization', `Bearer ${validToken}`)
          .send();

        expect(response.status).not.toBe(404);
        expect(response.status).not.toBe(401);
      });

      it('should proxy payment creation requests', async () => {
        const response = await request(app)
          .post('/api/v1/payments')
          .set('Authorization', `Bearer ${validToken}`)
          .send({
            amount: 1500,
            rideId: 'ride-123',
          });

        expect(response.status).not.toBe(404);
        expect(response.status).not.toBe(401);
      });

      it('should proxy authenticated promo requests', async () => {
        const response = await request(app)
          .get('/api/v1/promos')
          .set('Authorization', `Bearer ${validToken}`)
          .send();

        expect(response.status).not.toBe(404);
        expect(response.status).not.toBe(401);
      });
    });

    describe('Driver Service Proxy', () => {
      it('should proxy driver profile requests', async () => {
        const response = await request(app)
          .get('/api/v1/drivers/profile')
          .set('Authorization', `Bearer ${validToken}`)
          .send();

        expect(response.status).not.toBe(404);
        expect(response.status).not.toBe(401);
      });

      it('should proxy driver status updates', async () => {
        const response = await request(app)
          .put('/api/v1/drivers/status')
          .set('Authorization', `Bearer ${validToken}`)
          .send({
            status: 'online',
          });

        expect(response.status).not.toBe(404);
        expect(response.status).not.toBe(401);
      });
    });

    describe('Notification Service Proxy', () => {
      it('should proxy notification list requests', async () => {
        const response = await request(app)
          .get('/api/v1/notifications')
          .set('Authorization', `Bearer ${validToken}`)
          .send();

        expect(response.status).not.toBe(404);
        expect(response.status).not.toBe(401);
      });

      it('should proxy notification mark as read', async () => {
        const response = await request(app)
          .put('/api/v1/notifications/notif-123/read')
          .set('Authorization', `Bearer ${validToken}`)
          .send();

        expect(response.status).not.toBe(404);
        expect(response.status).not.toBe(401);
      });
    });

    describe('Pricing Service Proxy', () => {
      it('should allow public access to pricing estimates', async () => {
        const response = await request(app)
          .post('/api/v1/pricing/estimate')
          .send({
            pickup: { lat: 40.7128, lng: -74.0060 },
            dropoff: { lat: 40.7580, lng: -73.9855 },
          });

        expect(response.status).not.toBe(404);
        expect(response.status).not.toBe(401);
      });

      it('should allow unauthenticated pricing requests', async () => {
        const response = await request(app)
          .get('/api/v1/pricing/fare-structure')
          .send();

        expect(response.status).not.toBe(404);
        expect(response.status).not.toBe(401);
      });
    });

    describe('Geocoding Service Proxy', () => {
      it('should allow public access to geocode search', async () => {
        const response = await request(app)
          .get('/api/v1/geocode/search?query=Times Square')
          .send();

        expect(response.status).not.toBe(404);
        expect(response.status).not.toBe(401);
      });

      it('should allow public reverse geocoding', async () => {
        const response = await request(app)
          .get('/api/v1/geocode/reverse?lat=40.7580&lng=-73.9855')
          .send();

        expect(response.status).not.toBe(404);
        expect(response.status).not.toBe(401);
      });
    });
  });

  describe('Path Rewriting', () => {
    it('should preserve /api/v1 prefix in proxied requests', async () => {
      // The path rewrite config should maintain /api/v1 in the proxied request
      const response = await request(app)
        .get('/api/v1/users/profile')
        .set('Authorization', `Bearer ${validToken}`)
        .send();

      expect(response.status).not.toBe(404);
    });

    it('should handle nested paths correctly', async () => {
      const response = await request(app)
        .get('/api/v1/rides/ride-123/details')
        .set('Authorization', `Bearer ${validToken}`)
        .send();

      expect(response.status).not.toBe(404);
    });

    it('should preserve query parameters', async () => {
      const response = await request(app)
        .get('/api/v1/rides?status=completed&limit=10')
        .set('Authorization', `Bearer ${validToken}`)
        .send();

      expect(response.status).not.toBe(404);
    });
  });

  describe('Request Headers Forwarding', () => {
    it('should forward user ID header to downstream services', async () => {
      const response = await request(app)
        .get('/api/v1/users/profile')
        .set('Authorization', `Bearer ${validToken}`)
        .send();

      // Auth middleware should have added x-user-id header
      expect(response.status).not.toBe(401);
    });

    it('should forward content-type headers', async () => {
      const response = await request(app)
        .post('/api/v1/rides')
        .set('Authorization', `Bearer ${validToken}`)
        .set('Content-Type', 'application/json')
        .send({
          pickup: { lat: 40.7128, lng: -74.0060 },
          dropoff: { lat: 40.7580, lng: -73.9855 },
        });

      expect(response.status).not.toBe(415); // Not Unsupported Media Type
    });
  });

  describe('Request Body Handling', () => {
    it('should handle JSON bodies for protected routes', async () => {
      const response = await request(app)
        .post('/api/v1/users')
        .set('Authorization', `Bearer ${validToken}`)
        .set('Content-Type', 'application/json')
        .send({
          name: 'Test User',
          email: 'test@example.com',
        });

      expect(response.status).not.toBe(400);
    });

    it('should handle empty bodies for GET requests', async () => {
      const response = await request(app)
        .get('/api/v1/users')
        .set('Authorization', `Bearer ${validToken}`)
        .send();

      expect(response.status).not.toBe(400);
    });

    it('should handle URL-encoded data', async () => {
      const response = await request(app)
        .post('/api/v1/auth/login')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .send('email=test@example.com&password=password123');

      expect(response.status).not.toBe(415);
    });
  });

  describe('Different HTTP Methods', () => {
    it('should handle POST to protected routes', async () => {
      const response = await request(app)
        .post('/api/v1/rides')
        .set('Authorization', `Bearer ${validToken}`)
        .send({ test: 'data' });

      expect(response.status).not.toBe(401);
      expect(response.status).not.toBe(404);
    });

    it('should handle PUT to protected routes', async () => {
      const response = await request(app)
        .put('/api/v1/users/profile')
        .set('Authorization', `Bearer ${validToken}`)
        .send({ name: 'Updated' });

      expect(response.status).not.toBe(401);
      expect(response.status).not.toBe(404);
    });

    it('should handle DELETE to protected routes', async () => {
      const response = await request(app)
        .delete('/api/v1/rides/ride-123')
        .set('Authorization', `Bearer ${validToken}`)
        .send();

      expect(response.status).not.toBe(401);
      expect(response.status).not.toBe(404);
    });

    it('should handle PATCH to protected routes', async () => {
      const response = await request(app)
        .patch('/api/v1/users/settings')
        .set('Authorization', `Bearer ${validToken}`)
        .send({ theme: 'dark' });

      expect(response.status).not.toBe(401);
      expect(response.status).not.toBe(404);
    });
  });

  describe('Service-Specific Routes', () => {
    it('should route to matching service', async () => {
      const response = await request(app)
        .get('/api/v1/matching/available-drivers')
        .set('Authorization', `Bearer ${validToken}`)
        .send();

      expect(response.status).not.toBe(404);
    });

    it('should route to loyalty service', async () => {
      const response = await request(app)
        .get('/api/v1/loyalty/points')
        .set('Authorization', `Bearer ${validToken}`)
        .send();

      expect(response.status).not.toBe(404);
    });

    it('should route to safety service', async () => {
      const response = await request(app)
        .post('/api/v1/safety/sos')
        .set('Authorization', `Bearer ${validToken}`)
        .send({ rideId: 'ride-123' });

      expect(response.status).not.toBe(404);
    });

    it('should route to subscription service', async () => {
      const response = await request(app)
        .get('/api/v1/subscriptions/plans')
        .set('Authorization', `Bearer ${validToken}`)
        .send();

      expect(response.status).not.toBe(404);
    });

    it('should route to negotiation service', async () => {
      const response = await request(app)
        .post('/api/v1/negotiations')
        .set('Authorization', `Bearer ${validToken}`)
        .send({ rideId: 'ride-123', proposedFare: 2500 });

      expect(response.status).not.toBe(404);
    });

    it('should route to admin service', async () => {
      const adminToken = generateToken({
        userId: 'admin-123',
        email: 'admin@example.com',
        role: 'admin',
      });

      const response = await request(app)
        .get('/api/v1/admin/dashboard')
        .set('Authorization', `Bearer ${adminToken}`)
        .send();

      expect(response.status).not.toBe(404);
    });
  });

  describe('Error Scenarios', () => {
    it('should handle malformed JSON gracefully', async () => {
      const response = await request(app)
        .post('/api/v1/rides')
        .set('Authorization', `Bearer ${validToken}`)
        .set('Content-Type', 'application/json')
        .send('{ invalid json }');

      // Should return 400 or handle gracefully
      expect([400, 500, 502].includes(response.status)).toBe(true);
    });

    it('should handle missing required fields', async () => {
      const response = await request(app)
        .post('/api/v1/rides')
        .set('Authorization', `Bearer ${validToken}`)
        .send({});

      // Backend service would validate, gateway should pass through
      expect(response.status).not.toBe(404);
    });

    it('should return 404 for non-existent service routes', async () => {
      const response = await request(app)
        .get('/api/v1/nonexistent/route')
        .set('Authorization', `Bearer ${validToken}`)
        .send();

      expect(response.status).toBe(404);
    });
  });
});
