import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding database...');

  // Hash passwords
  const hashedPassword = await bcrypt.hash('Test@123', 10);
  const adminPassword = await bcrypt.hash('Admin@123', 10);

  // Create Riders
  const riders = [
    {
      id: 'rider-1',
      email: 'rider1@rideflow.test',
      phone: '+1234567890',
      firstName: 'John',
      lastName: 'Rider',
      password: hashedPassword,
      role: 'RIDER',
      phoneVerified: true,
      emailVerified: true,
      status: 'ACTIVE',
    },
    {
      id: 'rider-2',
      email: 'rider2@rideflow.test',
      phone: '+1234567891',
      firstName: 'Jane',
      lastName: 'Premium',
      password: hashedPassword,
      role: 'RIDER',
      phoneVerified: true,
      emailVerified: true,
      status: 'ACTIVE',
    },
    {
      id: 'rider-3',
      email: 'rider3@rideflow.test',
      phone: '+1234567892',
      firstName: 'Bob',
      lastName: 'Gold',
      password: hashedPassword,
      role: 'RIDER',
      phoneVerified: true,
      emailVerified: true,
      status: 'ACTIVE',
    },
  ];

  // Create Drivers
  const drivers = [
    {
      id: 'driver-1',
      email: 'driver1@rideflow.test',
      phone: '+1987654320',
      firstName: 'Mike',
      lastName: 'Driver',
      password: hashedPassword,
      role: 'DRIVER',
      phoneVerified: true,
      emailVerified: true,
      status: 'ACTIVE',
      licenseNumber: 'DL123456',
      vehicleMake: 'Toyota',
      vehicleModel: 'Camry',
      vehicleYear: 2022,
      vehicleColor: 'Black',
      vehiclePlate: 'ABC-1234',
      rating: 4.8,
    },
    {
      id: 'driver-2',
      email: 'driver2@rideflow.test',
      phone: '+1987654321',
      firstName: 'Sarah',
      lastName: 'Premium',
      password: hashedPassword,
      role: 'DRIVER',
      phoneVerified: true,
      emailVerified: true,
      status: 'ACTIVE',
      licenseNumber: 'DL789012',
      vehicleMake: 'BMW',
      vehicleModel: '5 Series',
      vehicleYear: 2023,
      vehicleColor: 'White',
      vehiclePlate: 'XYZ-5678',
      rating: 4.9,
    },
    {
      id: 'driver-3',
      email: 'driver3@rideflow.test',
      phone: '+1987654322',
      firstName: 'Tom',
      lastName: 'TopRated',
      password: hashedPassword,
      role: 'DRIVER',
      phoneVerified: true,
      emailVerified: true,
      status: 'ACTIVE',
      licenseNumber: 'DL345678',
      vehicleMake: 'Honda',
      vehicleModel: 'Accord',
      vehicleYear: 2021,
      vehicleColor: 'Silver',
      vehiclePlate: 'DEF-9012',
      rating: 5.0,
    },
  ];

  // Create Admin
  const admins = [
    {
      id: 'admin-1',
      email: 'admin@rideflow.test',
      firstName: 'Admin',
      lastName: 'User',
      password: adminPassword,
      role: 'ADMIN',
      status: 'ACTIVE',
    },
    {
      id: 'support-1',
      email: 'support@rideflow.test',
      firstName: 'Support',
      lastName: 'Agent',
      password: adminPassword,
      role: 'SUPPORT',
      status: 'ACTIVE',
    },
  ];

  // Promo Codes
  const promoCodes = [
    {
      id: 'promo-1',
      code: 'WELCOME10',
      name: 'Welcome Discount',
      description: '10% off your first ride',
      type: 'PERCENTAGE',
      value: 10,
      maxUses: 1000,
      usedCount: 0,
      minOrderValue: 10,
      maxDiscount: 50,
      startDate: new Date(),
      endDate: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
      isActive: true,
    },
    {
      id: 'promo-2',
      code: 'FLAT5',
      name: 'Flat $5 Off',
      description: '$5 off any ride',
      type: 'FIXED',
      value: 5,
      maxUses: 500,
      usedCount: 0,
      minOrderValue: 15,
      startDate: new Date(),
      endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      isActive: true,
    },
    {
      id: 'promo-3',
      code: 'PREMIUM50',
      name: 'Premium Special',
      description: '50% off for premium users',
      type: 'PERCENTAGE',
      value: 50,
      maxUses: 100,
      usedCount: 0,
      minOrderValue: 20,
      maxDiscount: 100,
      startDate: new Date(),
      endDate: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000),
      isActive: true,
    },
  ];

  // Loyalty Tiers
  const loyaltyTiers = [
    { name: 'Bronze', minPoints: 0, multiplier: 1.0 },
    { name: 'Silver', minPoints: 1000, multiplier: 1.25 },
    { name: 'Gold', minPoints: 5000, multiplier: 1.5 },
    { name: 'Platinum', minPoints: 15000, multiplier: 2.0 },
    { name: 'Diamond', minPoints: 50000, multiplier: 2.5 },
  ];

  // Subscription Plans
  const subscriptionPlans = [
    {
      id: 'plan-basic',
      name: 'Basic',
      description: 'Essential features for occasional riders',
      price: 0,
      interval: 'month',
      features: ['Standard rides', 'Basic support', '5% ride discount'],
    },
    {
      id: 'plan-premium',
      name: 'Premium',
      description: 'Enhanced experience for regular riders',
      price: 9.99,
      interval: 'month',
      features: ['Priority matching', '10% ride discount', 'Premium support', 'Ride cancellation protection'],
    },
    {
      id: 'plan-pro',
      name: 'Pro',
      description: 'Ultimate benefits for power users',
      price: 19.99,
      interval: 'month',
      features: ['20% ride discount', 'VIP support', 'Free cancellations', 'Exclusive promos', 'Airport lounge access'],
    },
  ];

  console.log('Seed data prepared. Ready for database insertion.');
  console.log('Riders:', riders.length);
  console.log('Drivers:', drivers.length);
  console.log('Admins:', admins.length);
  console.log('Promo Codes:', promoCodes.length);
  console.log('Subscription Plans:', subscriptionPlans.length);

  // Export data for manual insertion if needed
  return {
    riders,
    drivers,
    admins,
    promoCodes,
    loyaltyTiers,
    subscriptionPlans,
  };
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
