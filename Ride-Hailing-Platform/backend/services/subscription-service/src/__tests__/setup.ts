import { vi, beforeAll, afterAll, beforeEach } from 'vitest';

// Mock config
vi.mock('../config/index', () => ({
  config: {
    redis: { url: 'redis://localhost:6379' },
    subscription: {
      trialDays: 7,
    },
  },
}));

// Mock plans
vi.mock('../config/plans', () => ({
  PLANS: {
    rider_pass: {
      id: 'rider_pass',
      name: 'Rider Pass',
      userType: 'rider',
      monthlyPrice: 2999,
      yearlyPrice: 29990,
      benefits: {
        discountPercentage: 5,
        surgeCap: 1.5,
        freeCancellations: true,
        priorityMatching: false,
        unlimitedRidesUnderMiles: null,
        priorityVisibility: false,
      },
    },
    rider_plus: {
      id: 'rider_plus',
      name: 'Rider Plus',
      userType: 'rider',
      monthlyPrice: 5999,
      yearlyPrice: 59990,
      benefits: {
        discountPercentage: 15,
        surgeCap: 1.2,
        freeCancellations: true,
        priorityMatching: true,
        unlimitedRidesUnderMiles: null,
        priorityVisibility: false,
      },
    },
    rider_unlimited: {
      id: 'rider_unlimited',
      name: 'Rider Unlimited',
      userType: 'rider',
      monthlyPrice: 14999,
      yearlyPrice: 149990,
      benefits: {
        discountPercentage: 20,
        surgeCap: null,
        freeCancellations: true,
        priorityMatching: true,
        unlimitedRidesUnderMiles: 5,
        priorityVisibility: false,
      },
    },
    driver_pro: {
      id: 'driver_pro',
      name: 'Driver Pro',
      userType: 'driver',
      monthlyPrice: 3999,
      yearlyPrice: 39990,
      benefits: {
        discountPercentage: 0,
        surgeCap: null,
        freeCancellations: false,
        priorityMatching: false,
        unlimitedRidesUnderMiles: null,
        priorityVisibility: true,
      },
    },
  },
  getPlanById: vi.fn((planId: string) => {
    const plans: Record<string, any> = {
      rider_pass: {
        id: 'rider_pass',
        name: 'Rider Pass',
        userType: 'rider',
        monthlyPrice: 2999,
        yearlyPrice: 29990,
        benefits: {
          discountPercentage: 5,
          surgeCap: 1.5,
          freeCancellations: true,
          priorityMatching: false,
        },
      },
      rider_plus: {
        id: 'rider_plus',
        name: 'Rider Plus',
        userType: 'rider',
        monthlyPrice: 5999,
        yearlyPrice: 59990,
        benefits: {
          discountPercentage: 15,
          surgeCap: 1.2,
          freeCancellations: true,
          priorityMatching: true,
        },
      },
    };
    return plans[planId];
  }),
}));

// Mock logger
vi.mock('../config/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock Redis stores
vi.mock('../database/redis', () => ({
  subscriptionStore: {
    save: vi.fn(),
    getById: vi.fn(),
    getByUserId: vi.fn(),
    getByStripeSubscriptionId: vi.fn(),
  },
  usageStore: {
    getOrCreate: vi.fn().mockResolvedValue({
      ridesWithBenefit: 0,
      discountSavings: 0,
      surgeSavings: 0,
      unlimitedRidesUsed: 0,
    }),
    incrementRides: vi.fn(),
    addSavings: vi.fn(),
    incrementUnlimitedRides: vi.fn(),
  },
  stripeCustomerStore: {
    get: vi.fn(),
    save: vi.fn(),
  },
}));

// Mock Stripe service
vi.mock('../services/stripeService', () => ({
  stripeService: {
    getOrCreateCustomer: vi.fn().mockResolvedValue({ id: 'cus_test123' }),
    createSubscription: vi.fn().mockResolvedValue({
      id: 'sub_test123',
      status: 'active',
      current_period_start: Math.floor(Date.now() / 1000),
      current_period_end: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60,
      items: { data: [{ price: { id: 'price_test123' } }] },
      trial_start: null,
      trial_end: null,
      latest_invoice: null,
    }),
    updateSubscription: vi.fn().mockResolvedValue({
      id: 'sub_test123',
      status: 'active',
      current_period_end: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60,
      items: { data: [{ price: { id: 'price_test456' } }] },
    }),
    cancelSubscription: vi.fn(),
    resumeSubscription: vi.fn(),
  },
}));

// Mock clients
vi.mock('../services/clients/userClient', () => ({
  userClient: {
    getUserInfo: vi.fn().mockResolvedValue({
      id: 'user-123',
      email: 'test@example.com',
      name: 'Test User',
      phone: '+2341234567890',
    }),
  },
}));

vi.mock('../services/clients/notificationClient', () => ({
  notificationClient: {
    notifySubscriptionCreated: vi.fn(),
    notifyPlanChanged: vi.fn(),
    notifySubscriptionCancelled: vi.fn(),
    notifyPaymentFailed: vi.fn(),
  },
}));

vi.mock('../events/publisher', () => ({
  eventPublisher: {
    publishSubscriptionCreated: vi.fn(),
    publishSubscriptionCancelled: vi.fn(),
    publishSubscriptionRenewed: vi.fn(),
    publishPlanChanged: vi.fn(),
    publishPaymentFailed: vi.fn(),
  },
}));

// Suppress console output during tests
beforeAll(() => {
  console.error = vi.fn();
  console.warn = vi.fn();
});

beforeEach(() => {
  vi.clearAllMocks();
});

afterAll(() => {
  vi.restoreAllMocks();
});
