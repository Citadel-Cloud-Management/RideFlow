/**
 * Test User Accounts Seed Script
 *
 * Generates test accounts for development and testing:
 * - 10 Test Riders with different preferences
 * - 10 Test Drivers with different vehicle types and tiers
 * - 5 Admin accounts with different roles
 *
 * Run: npx ts-node scripts/seed-test-accounts.ts
 */

import { v4 as uuidv4 } from 'uuid';
import * as bcrypt from 'bcrypt';

// Test password for all accounts
const DEFAULT_PASSWORD = 'RideFlow@2024';
const SALT_ROUNDS = 10;

interface TestUser {
  id: string;
  email: string;
  password: string;
  hashedPassword: string;
  phone: string;
  firstName: string;
  lastName: string;
  role: 'rider' | 'driver' | 'admin';
  metadata?: Record<string, any>;
}

interface TestDriver extends TestUser {
  vehicleType: string;
  vehicleMake: string;
  vehicleModel: string;
  vehiclePlate: string;
  vehicleYear: number;
  tier: 'bronze' | 'silver' | 'gold' | 'platinum';
  rating: number;
  totalRides: number;
  isEV: boolean;
}

interface TestRider extends TestUser {
  preferredVehicleType: string;
  savedPlaces: { name: string; address: string; lat: number; lng: number }[];
  subscriptionTier?: string;
}

interface TestAdmin extends TestUser {
  adminRole: 'super_admin' | 'support' | 'operations' | 'finance' | 'marketing';
  permissions: string[];
}

// Lagos locations for test data
const lagosLocations = [
  { name: 'Home', address: 'Ikeja GRA, Lagos', lat: 6.5771, lng: 3.3471 },
  { name: 'Office', address: 'Victoria Island, Lagos', lat: 6.4281, lng: 3.4219 },
  { name: 'Airport', address: 'Murtala Muhammed Airport, Lagos', lat: 6.5774, lng: 3.3212 },
  { name: 'Lekki', address: 'Lekki Phase 1, Lagos', lat: 6.4474, lng: 3.4789 },
  { name: 'Surulere', address: 'Surulere, Lagos', lat: 6.5021, lng: 3.3544 },
  { name: 'Yaba', address: 'Yaba, Lagos', lat: 6.5095, lng: 3.3711 },
  { name: 'Maryland', address: 'Maryland, Lagos', lat: 6.5667, lng: 3.3667 },
  { name: 'Ajah', address: 'Ajah, Lagos', lat: 6.4667, lng: 3.5833 },
];

// Nigerian names
const firstNames = ['Chidi', 'Ngozi', 'Emeka', 'Adaeze', 'Olumide', 'Funke', 'Tunde', 'Yemi', 'Chioma', 'Segun', 'Bola', 'Kemi', 'Ahmed', 'Fatima', 'Ibrahim'];
const lastNames = ['Okonkwo', 'Adeyemi', 'Nwachukwu', 'Okafor', 'Adesanya', 'Balogun', 'Eze', 'Ogundele', 'Nnamdi', 'Akande', 'Yusuf', 'Mohammed', 'Okoro', 'Adeleke', 'Umeh'];

// Vehicle data
const vehicles = [
  { make: 'Toyota', model: 'Camry', type: 'economy', year: 2020 },
  { make: 'Honda', model: 'Accord', type: 'comfort', year: 2021 },
  { make: 'Mercedes', model: 'E-Class', type: 'premium', year: 2022 },
  { make: 'Toyota', model: 'Sienna', type: 'xl', year: 2021 },
  { make: 'Tesla', model: 'Model 3', type: 'economy', year: 2023, isEV: true },
  { make: 'Toyota', model: 'Corolla', type: 'economy', year: 2019 },
  { make: 'Lexus', model: 'ES350', type: 'premium', year: 2022 },
  { make: 'Hyundai', model: 'Sonata', type: 'comfort', year: 2021 },
  { make: 'BMW', model: '5 Series', type: 'premium', year: 2023 },
  { make: 'Nissan', model: 'Leaf', type: 'economy', year: 2022, isEV: true },
];

function generatePlateNumber(): string {
  const states = ['LAG', 'ABJ', 'KAN', 'RIV'];
  const state = states[Math.floor(Math.random() * states.length)];
  const numbers = Math.floor(Math.random() * 900) + 100;
  const letters = 'ABCDEFGHJKLMNPRSTUVWXYZ';
  const letterPart = letters[Math.floor(Math.random() * letters.length)] +
                     letters[Math.floor(Math.random() * letters.length)] +
                     letters[Math.floor(Math.random() * letters.length)];
  return `${state}-${numbers}${letterPart}`;
}

function generatePhoneNumber(): string {
  const prefixes = ['0803', '0805', '0806', '0807', '0808', '0809', '0810', '0811', '0812', '0813', '0814', '0815', '0816', '0817', '0818', '0819', '0909', '0908'];
  const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
  const number = Math.floor(Math.random() * 10000000).toString().padStart(7, '0');
  return `${prefix}${number}`;
}

async function generateTestRiders(): Promise<TestRider[]> {
  const riders: TestRider[] = [];
  const hashedPassword = await bcrypt.hash(DEFAULT_PASSWORD, SALT_ROUNDS);

  const riderConfigs = [
    { email: 'rider1@test.rideflow.com', preferredVehicle: 'economy', subscription: 'basic' },
    { email: 'rider2@test.rideflow.com', preferredVehicle: 'comfort', subscription: 'plus' },
    { email: 'rider3@test.rideflow.com', preferredVehicle: 'premium', subscription: 'premium' },
    { email: 'rider4@test.rideflow.com', preferredVehicle: 'pool', subscription: null },
    { email: 'rider5@test.rideflow.com', preferredVehicle: 'economy', subscription: null },
    { email: 'rider6@test.rideflow.com', preferredVehicle: 'xl', subscription: 'basic' },
    { email: 'rider7@test.rideflow.com', preferredVehicle: 'comfort', subscription: null },
    { email: 'rider8@test.rideflow.com', preferredVehicle: 'economy', subscription: 'plus' },
    { email: 'rider9@test.rideflow.com', preferredVehicle: 'premium', subscription: 'premium' },
    { email: 'rider10@test.rideflow.com', preferredVehicle: 'economy', subscription: null },
  ];

  for (let i = 0; i < riderConfigs.length; i++) {
    const config = riderConfigs[i];
    const firstName = firstNames[i % firstNames.length];
    const lastName = lastNames[i % lastNames.length];

    // Assign 2-3 random saved places
    const numPlaces = Math.floor(Math.random() * 2) + 2;
    const savedPlaces = [...lagosLocations].sort(() => Math.random() - 0.5).slice(0, numPlaces);

    riders.push({
      id: uuidv4(),
      email: config.email,
      password: DEFAULT_PASSWORD,
      hashedPassword,
      phone: generatePhoneNumber(),
      firstName,
      lastName,
      role: 'rider',
      preferredVehicleType: config.preferredVehicle,
      savedPlaces,
      subscriptionTier: config.subscription || undefined,
      metadata: {
        totalRides: Math.floor(Math.random() * 100),
        rating: (4 + Math.random()).toFixed(1),
        createdAt: new Date(Date.now() - Math.random() * 365 * 24 * 60 * 60 * 1000).toISOString(),
      },
    });
  }

  return riders;
}

async function generateTestDrivers(): Promise<TestDriver[]> {
  const drivers: TestDriver[] = [];
  const hashedPassword = await bcrypt.hash(DEFAULT_PASSWORD, SALT_ROUNDS);

  const tiers: ('bronze' | 'silver' | 'gold' | 'platinum')[] = ['bronze', 'bronze', 'silver', 'silver', 'silver', 'gold', 'gold', 'gold', 'platinum', 'platinum'];

  for (let i = 0; i < 10; i++) {
    const firstName = firstNames[(i + 5) % firstNames.length];
    const lastName = lastNames[(i + 5) % lastNames.length];
    const vehicle = vehicles[i % vehicles.length];
    const tier = tiers[i];

    // Higher tiers have higher ratings and more rides
    const baseRating = tier === 'platinum' ? 4.8 : tier === 'gold' ? 4.6 : tier === 'silver' ? 4.4 : 4.2;
    const rating = Math.min(5, baseRating + Math.random() * 0.2);

    const baseRides = tier === 'platinum' ? 2000 : tier === 'gold' ? 1000 : tier === 'silver' ? 500 : 100;
    const totalRides = baseRides + Math.floor(Math.random() * 500);

    drivers.push({
      id: uuidv4(),
      email: `driver${i + 1}@test.rideflow.com`,
      password: DEFAULT_PASSWORD,
      hashedPassword,
      phone: generatePhoneNumber(),
      firstName,
      lastName,
      role: 'driver',
      vehicleType: vehicle.type,
      vehicleMake: vehicle.make,
      vehicleModel: vehicle.model,
      vehiclePlate: generatePlateNumber(),
      vehicleYear: vehicle.year,
      tier,
      rating: parseFloat(rating.toFixed(1)),
      totalRides,
      isEV: (vehicle as any).isEV || false,
      metadata: {
        commissionRate: tier === 'platinum' ? 0.08 : tier === 'gold' ? 0.09 : tier === 'silver' ? 0.10 : 0.12,
        acceptanceRate: (0.8 + Math.random() * 0.15).toFixed(2),
        cancellationRate: (0.02 + Math.random() * 0.05).toFixed(2),
        onlineHoursThisWeek: Math.floor(Math.random() * 40) + 20,
        earningsThisWeek: Math.floor(Math.random() * 200000) + 50000,
        documentsVerified: true,
        backgroundCheckPassed: true,
        createdAt: new Date(Date.now() - Math.random() * 730 * 24 * 60 * 60 * 1000).toISOString(),
      },
    });
  }

  return drivers;
}

async function generateTestAdmins(): Promise<TestAdmin[]> {
  const admins: TestAdmin[] = [];
  const hashedPassword = await bcrypt.hash(DEFAULT_PASSWORD, SALT_ROUNDS);

  const adminConfigs: { email: string; role: TestAdmin['adminRole']; permissions: string[] }[] = [
    {
      email: 'superadmin@test.rideflow.com',
      role: 'super_admin',
      permissions: ['*'], // All permissions
    },
    {
      email: 'support@test.rideflow.com',
      role: 'support',
      permissions: ['view_users', 'view_rides', 'handle_disputes', 'refund', 'contact_users'],
    },
    {
      email: 'operations@test.rideflow.com',
      role: 'operations',
      permissions: ['view_users', 'view_rides', 'view_drivers', 'manage_zones', 'manage_surge', 'view_analytics'],
    },
    {
      email: 'finance@test.rideflow.com',
      role: 'finance',
      permissions: ['view_transactions', 'manage_payouts', 'view_reports', 'manage_pricing', 'manage_promotions'],
    },
    {
      email: 'marketing@test.rideflow.com',
      role: 'marketing',
      permissions: ['view_analytics', 'manage_promotions', 'manage_campaigns', 'send_notifications'],
    },
  ];

  for (let i = 0; i < adminConfigs.length; i++) {
    const config = adminConfigs[i];
    const firstName = firstNames[(i + 10) % firstNames.length];
    const lastName = lastNames[(i + 10) % lastNames.length];

    admins.push({
      id: uuidv4(),
      email: config.email,
      password: DEFAULT_PASSWORD,
      hashedPassword,
      phone: generatePhoneNumber(),
      firstName,
      lastName,
      role: 'admin',
      adminRole: config.role,
      permissions: config.permissions,
      metadata: {
        department: config.role.replace('_', ' '),
        createdAt: new Date().toISOString(),
      },
    });
  }

  return admins;
}

async function generateTestAccounts() {
  console.log('Generating test accounts...\n');

  const riders = await generateTestRiders();
  const drivers = await generateTestDrivers();
  const admins = await generateTestAdmins();

  const output = {
    generatedAt: new Date().toISOString(),
    defaultPassword: DEFAULT_PASSWORD,
    accounts: {
      riders: riders.map(r => ({
        ...r,
        hashedPassword: '(see hashedPasswords section)',
      })),
      drivers: drivers.map(d => ({
        ...d,
        hashedPassword: '(see hashedPasswords section)',
      })),
      admins: admins.map(a => ({
        ...a,
        hashedPassword: '(see hashedPasswords section)',
      })),
    },
    hashedPasswords: {
      note: 'All accounts use the same password hash',
      hash: riders[0].hashedPassword,
    },
    summary: {
      totalRiders: riders.length,
      totalDrivers: drivers.length,
      totalAdmins: admins.length,
      driversByTier: {
        bronze: drivers.filter(d => d.tier === 'bronze').length,
        silver: drivers.filter(d => d.tier === 'silver').length,
        gold: drivers.filter(d => d.tier === 'gold').length,
        platinum: drivers.filter(d => d.tier === 'platinum').length,
      },
      evDrivers: drivers.filter(d => d.isEV).length,
      ridersBySubscription: {
        basic: riders.filter(r => r.subscriptionTier === 'basic').length,
        plus: riders.filter(r => r.subscriptionTier === 'plus').length,
        premium: riders.filter(r => r.subscriptionTier === 'premium').length,
        none: riders.filter(r => !r.subscriptionTier).length,
      },
    },
  };

  // Print summary
  console.log('=== TEST ACCOUNTS GENERATED ===\n');
  console.log('Default Password:', DEFAULT_PASSWORD);
  console.log('\n--- RIDERS ---');
  riders.forEach(r => {
    console.log(`${r.email} | ${r.firstName} ${r.lastName} | ${r.preferredVehicleType} | Sub: ${r.subscriptionTier || 'none'}`);
  });

  console.log('\n--- DRIVERS ---');
  drivers.forEach(d => {
    console.log(`${d.email} | ${d.firstName} ${d.lastName} | ${d.vehicleMake} ${d.vehicleModel} (${d.vehicleType}) | Tier: ${d.tier} | EV: ${d.isEV}`);
  });

  console.log('\n--- ADMINS ---');
  admins.forEach(a => {
    console.log(`${a.email} | ${a.firstName} ${a.lastName} | Role: ${a.adminRole}`);
  });

  console.log('\n--- SUMMARY ---');
  console.log(`Total Accounts: ${riders.length + drivers.length + admins.length}`);
  console.log(`Riders: ${riders.length}`);
  console.log(`Drivers: ${drivers.length} (EV: ${drivers.filter(d => d.isEV).length})`);
  console.log(`Admins: ${admins.length}`);

  return output;
}

// Export for use as module or run directly
export { generateTestRiders, generateTestDrivers, generateTestAdmins, generateTestAccounts };

// Run if executed directly
if (require.main === module) {
  generateTestAccounts()
    .then(output => {
      console.log('\n\nJSON Output written to console. Copy and use as needed.');
      console.log('\nTo insert into database, use your preferred method (Prisma seed, direct SQL, etc.)');
    })
    .catch(console.error);
}
