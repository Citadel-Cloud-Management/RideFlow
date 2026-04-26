/**
 * Test Data Seeding Script
 * Seeds the database with test data for E2E testing
 *
 * Usage:
 *   pnpm test:seed
 *   ts-node tests/seed-test-data.ts
 */

import axios, { AxiosInstance } from 'axios';

interface TestUser {
  id: string;
  email: string;
  phone: string;
  token: string;
  role: string;
}

interface TestDriver extends TestUser {
  driverId: string;
  vehicleId: string;
}

class TestDataSeeder {
  private apiClient: AxiosInstance;
  private baseURL: string;

  constructor() {
    this.baseURL = process.env.API_GATEWAY_URL || 'http://localhost:3000';
    this.apiClient = axios.create({
      baseURL: this.baseURL,
      timeout: 30000,
      headers: {
        'Content-Type': 'application/json',
      },
    });
  }

  private setToken(token: string) {
    this.apiClient.defaults.headers.common['Authorization'] = `Bearer ${token}`;
  }

  async seedAll() {
    console.log('Starting test data seeding...\n');

    try {
      // 1. Create test riders
      console.log('1. Creating test riders...');
      const riders = await this.createTestRiders(5);
      console.log(`   Created ${riders.length} riders\n`);

      // 2. Create test drivers
      console.log('2. Creating test drivers...');
      const drivers = await this.createTestDrivers(10);
      console.log(`   Created ${drivers.length} drivers\n`);

      // 3. Create admin user
      console.log('3. Creating admin user...');
      const admin = await this.createAdminUser();
      console.log(`   Created admin: ${admin.email}\n`);

      // 4. Seed payment methods
      console.log('4. Seeding payment methods...');
      await this.seedPaymentMethods(riders);
      console.log(`   Added payment methods for riders\n`);

      // 5. Create promo codes
      console.log('5. Creating promo codes...');
      await this.createPromoCodes();
      console.log(`   Created promo codes\n`);

      // 6. Create sample rides
      console.log('6. Creating sample ride history...');
      await this.createSampleRides(riders, drivers);
      console.log(`   Created sample rides\n`);

      // 7. Seed locations and surge zones
      console.log('7. Seeding locations and surge zones...');
      await this.seedLocationsAndSurge();
      console.log(`   Seeded locations\n`);

      console.log('Test data seeding completed successfully!');
      this.printSummary(riders, drivers, admin);

    } catch (error: any) {
      console.error('Error seeding test data:', error.message);
      if (error.response) {
        console.error('Response:', error.response.data);
      }
      process.exit(1);
    }
  }

  private async createTestRiders(count: number): Promise<TestUser[]> {
    const riders: TestUser[] = [];

    for (let i = 1; i <= count; i++) {
      try {
        const email = `test.rider${i}@rideflow.test`;
        const phone = `+23480${String(i).padStart(8, '0')}`;

        const response = await this.apiClient.post('/auth/register', {
          email,
          phone,
          password: 'TestRider123!',
          firstName: `Test`,
          lastName: `Rider${i}`,
          role: 'rider',
        });

        riders.push({
          id: response.data.data.user.id,
          email,
          phone,
          token: response.data.data.accessToken,
          role: 'rider',
        });

        // Add emergency contacts
        this.setToken(response.data.data.accessToken);
        await this.apiClient.put('/users/profile', {
          emergencyContacts: [
            {
              name: `Emergency Contact ${i}`,
              phone: `+23481${String(i).padStart(8, '0')}`,
              email: `emergency${i}@example.com`,
              relationship: 'family',
            },
          ],
        });

      } catch (error: any) {
        console.warn(`   Warning: Could not create rider ${i}: ${error.message}`);
      }
    }

    return riders;
  }

  private async createTestDrivers(count: number): Promise<TestDriver[]> {
    const drivers: TestDriver[] = [];
    const vehicleTypes = ['economy', 'comfort', 'premium', 'xl'];
    const makes = ['Toyota', 'Honda', 'Lexus', 'Mercedes', 'BMW'];
    const models = ['Camry', 'Accord', 'ES350', 'E-Class', '5 Series'];

    for (let i = 1; i <= count; i++) {
      try {
        const email = `test.driver${i}@rideflow.test`;
        const phone = `+23482${String(i).padStart(8, '0')}`;

        // Register user
        const userResponse = await this.apiClient.post('/auth/register', {
          email,
          phone,
          password: 'TestDriver123!',
          firstName: `Test`,
          lastName: `Driver${i}`,
          role: 'driver',
        });

        const token = userResponse.data.data.accessToken;
        this.setToken(token);

        // Register as driver with vehicle
        const vehicleType = vehicleTypes[i % vehicleTypes.length];
        const make = makes[i % makes.length];
        const model = models[i % models.length];

        const driverResponse = await this.apiClient.post('/drivers/register', {
          vehicle: {
            type: vehicleType,
            make,
            model,
            year: 2018 + (i % 6),
            color: ['Black', 'White', 'Silver', 'Blue'][i % 4],
            licensePlate: `LAG-${100 + i}-XY`,
          },
          licenseNumber: `DRV-LIC-${1000 + i}`,
          licenseExpiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
        });

        drivers.push({
          id: userResponse.data.data.user.id,
          email,
          phone,
          token,
          role: 'driver',
          driverId: driverResponse.data.data.id,
          vehicleId: driverResponse.data.data.vehicle.id,
        });

      } catch (error: any) {
        console.warn(`   Warning: Could not create driver ${i}: ${error.message}`);
      }
    }

    return drivers;
  }

  private async createAdminUser(): Promise<TestUser> {
    try {
      const email = 'admin@rideflow.com';
      const response = await this.apiClient.post('/auth/register', {
        email,
        phone: '+2348000000000',
        password: 'AdminPass123!',
        firstName: 'Admin',
        lastName: 'User',
        role: 'admin',
      });

      return {
        id: response.data.data.user.id,
        email,
        phone: '+2348000000000',
        token: response.data.data.accessToken,
        role: 'admin',
      };
    } catch (error: any) {
      // Admin may already exist
      const loginResponse = await this.apiClient.post('/auth/login', {
        email: 'admin@rideflow.com',
        password: 'AdminPass123!',
      });

      return {
        id: loginResponse.data.data.user.id,
        email: 'admin@rideflow.com',
        phone: '+2348000000000',
        token: loginResponse.data.data.accessToken,
        role: 'admin',
      };
    }
  }

  private async seedPaymentMethods(riders: TestUser[]): Promise<void> {
    for (const rider of riders) {
      try {
        this.setToken(rider.token);

        // Add test card
        await this.apiClient.post('/payments/methods/card', {
          cardNumber: '4111111111111111', // Test card
          expiryMonth: 12,
          expiryYear: 2026,
          cvv: '123',
          cardholderName: `${rider.email.split('@')[0]}`,
          setAsDefault: true,
        });

        // Top up wallet
        const paymentMethods = await this.apiClient.get('/payments/methods');
        if (paymentMethods.data.data.length > 0) {
          await this.apiClient.post('/payments/wallet/topup', {
            amount: 10000,
            paymentMethodId: paymentMethods.data.data[0].id,
          });
        }

      } catch (error: any) {
        console.warn(`   Warning: Could not add payment method for ${rider.email}`);
      }
    }
  }

  private async createPromoCodes(): Promise<void> {
    const promos = [
      {
        code: 'WELCOME50',
        type: 'percentage',
        value: 50,
        maxDiscount: 1000,
        description: 'Welcome promo - 50% off first ride',
      },
      {
        code: 'FLAT500',
        type: 'fixed',
        value: 500,
        description: 'Flat N500 off',
      },
      {
        code: 'WEEKEND20',
        type: 'percentage',
        value: 20,
        maxDiscount: 500,
        description: 'Weekend special - 20% off',
      },
    ];

    for (const promo of promos) {
      try {
        await this.apiClient.post('/admin/promos', {
          ...promo,
          validFrom: new Date().toISOString(),
          validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          maxUses: 1000,
          active: true,
        });
      } catch (error: any) {
        console.warn(`   Warning: Could not create promo ${promo.code}`);
      }
    }
  }

  private async createSampleRides(riders: TestUser[], drivers: TestDriver[]): Promise<void> {
    const locations = [
      {
        pickup: { lat: 6.5244, lng: 3.3792, address: 'Victoria Island, Lagos' },
        dropoff: { lat: 6.4541, lng: 3.3947, address: 'Lekki Phase 1, Lagos' },
      },
      {
        pickup: { lat: 6.5244, lng: 3.3792, address: 'Victoria Island, Lagos' },
        dropoff: { lat: 6.6018, lng: 3.3515, address: 'Ikeja, Lagos' },
      },
      {
        pickup: { lat: 6.4541, lng: 3.3947, address: 'Lekki Phase 1, Lagos' },
        dropoff: { lat: 6.4281, lng: 3.4219, address: 'Ajah, Lagos' },
      },
    ];

    // Create some completed rides
    for (let i = 0; i < Math.min(3, riders.length); i++) {
      try {
        const rider = riders[i];
        const driver = drivers[i % drivers.length];
        const location = locations[i % locations.length];

        // Create ride
        this.setToken(rider.token);
        const rideResponse = await this.apiClient.post('/rides', {
          ...location,
          pickupAddress: location.pickup.address,
          dropoffAddress: location.dropoff.address,
          vehicleType: 'economy',
        });

        const rideId = rideResponse.data.data.id;

        // Driver accepts and completes
        this.setToken(driver.token);
        await this.apiClient.post(`/rides/${rideId}/accept`);
        await this.apiClient.post(`/rides/${rideId}/start`);
        await this.apiClient.post(`/rides/${rideId}/complete`);

        // Rate the ride
        this.setToken(rider.token);
        await this.apiClient.post(`/rides/${rideId}/rate`, {
          rating: 4 + (i % 2),
          review: 'Great ride!',
        });

      } catch (error: any) {
        console.warn(`   Warning: Could not create sample ride ${i + 1}`);
      }
    }
  }

  private async seedLocationsAndSurge(): Promise<void> {
    // Seed popular locations
    const popularLocations = [
      { name: 'Murtala Muhammed Airport', lat: 6.5774, lng: 3.3212 },
      { name: 'Eko Hotel', lat: 6.4247, lng: 3.4180 },
      { name: 'The Palms Mall', lat: 6.4420, lng: 3.4735 },
      { name: 'Computer Village Ikeja', lat: 6.6046, lng: 3.3570 },
    ];

    try {
      for (const location of popularLocations) {
        await this.apiClient.post('/admin/locations/popular', location);
      }
    } catch (error) {
      console.warn('   Warning: Could not seed popular locations');
    }
  }

  private printSummary(riders: TestUser[], drivers: TestDriver[], admin: TestUser): void {
    console.log('\n========================================');
    console.log('Test Data Seeding Summary');
    console.log('========================================\n');

    console.log('Admin Account:');
    console.log(`  Email: ${admin.email}`);
    console.log(`  Password: AdminPass123!\n`);

    console.log('Sample Rider Account:');
    if (riders.length > 0) {
      console.log(`  Email: ${riders[0].email}`);
      console.log(`  Password: TestRider123!\n`);
    }

    console.log('Sample Driver Account:');
    if (drivers.length > 0) {
      console.log(`  Email: ${drivers[0].email}`);
      console.log(`  Password: TestDriver123!\n`);
    }

    console.log('Promo Codes:');
    console.log('  WELCOME50 - 50% off (max N1000)');
    console.log('  FLAT500 - N500 off');
    console.log('  WEEKEND20 - 20% off (max N500)\n');

    console.log('API Base URL:', this.baseURL);
    console.log('========================================\n');
  }
}

// Run seeding
async function main() {
  const seeder = new TestDataSeeder();
  await seeder.seedAll();
}

if (require.main === module) {
  main().catch((error) => {
    console.error('Fatal error:', error);
    process.exit(1);
  });
}

export { TestDataSeeder };
