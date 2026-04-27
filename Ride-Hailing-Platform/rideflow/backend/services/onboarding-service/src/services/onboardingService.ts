/**
 * Onboarding Service — Core Business Logic
 *
 * Manages the onboarding state machine for new SaaS tenants.
 * State is persisted in Redis with a 30-day TTL.
 *
 * Steps: EMAIL_VERIFY -> CREATE_TENANT -> START_TRIAL -> CONFIGURE_BRAND
 *        -> ADD_PAYMENT -> INVITE_DRIVER -> FIRST_RIDE
 */

import axios from 'axios';
import Redis from 'ioredis';
import pino from 'pino';
import { v4 as uuidv4 } from 'uuid';
import { config } from '../config';
import {
  OnboardingState,
  OnboardingStep,
  OnboardingProgress,
  ONBOARDING_STEPS,
  SignupDto,
  TenantSetupDto,
  SetupWizardDto,
} from '../types';
import { welcomeEmail, trialStartedEmail } from '../templates/emails';

const logger = pino({ name: 'onboarding-service' });
const redis = new Redis(config.redis.url, {
  maxRetriesPerRequest: 3,
  retryStrategy: (times: number) => Math.min(times * 200, 5000),
  lazyConnect: false,
});

redis.on('error', (err) => {
  logger.error({ err: err.message }, 'Redis connection error');
});

const REDIS_KEY_PREFIX = 'onboarding:';
const STATE_TTL = config.onboarding.stateTtlSeconds;

// --- Helpers ---

function redisKey(userId: string): string {
  return `${REDIS_KEY_PREFIX}${userId}`;
}

function buildInitialState(userId: string): OnboardingState {
  const now = new Date().toISOString();
  return {
    userId,
    tenantId: null,
    currentStep: 'EMAIL_VERIFY',
    completedSteps: [],
    startedAt: now,
    updatedAt: now,
    completedAt: null,
  };
}

function nextStep(completed: ReadonlyArray<OnboardingStep>): OnboardingStep | null {
  for (const step of ONBOARDING_STEPS) {
    if (!completed.includes(step)) {
      return step;
    }
  }
  return null;
}

async function loadState(userId: string): Promise<OnboardingState | null> {
  const raw = await redis.get(redisKey(userId));
  if (!raw) return null;
  return JSON.parse(raw) as OnboardingState;
}

async function saveState(state: OnboardingState): Promise<void> {
  await redis.setex(redisKey(state.userId), STATE_TTL, JSON.stringify(state));
}

function toProgress(state: OnboardingState): OnboardingProgress {
  const completedCount = state.completedSteps.length;
  return {
    userId: state.userId,
    tenantId: state.tenantId,
    currentStep: state.currentStep,
    completedSteps: state.completedSteps,
    totalSteps: ONBOARDING_STEPS.length,
    percentComplete: Math.round((completedCount / ONBOARDING_STEPS.length) * 100),
    isComplete: completedCount === ONBOARDING_STEPS.length,
  };
}

// --- Public API ---

export async function startSignup(dto: SignupDto): Promise<{ userId: string }> {
  logger.info({ emailDomain: dto.email.split('@')[1] ?? 'unknown' }, 'Starting signup');

  let response;
  try {
    response = await axios.post(`${config.services.authService}/api/v1/auth/register`, {
      email: dto.email,
      password: dto.password,
      name: dto.name,
    }, { timeout: 10000 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    logger.error({ err: message }, 'Failed to register user via auth-service');
    throw new Error(`Auth service registration failed: ${message}`);
  }

  const userId: string = response.data?.data?.user?.id ?? response.data?.data?.userId ?? uuidv4();

  // Initialize onboarding state
  const state = buildInitialState(userId);
  await saveState(state);

  // Send welcome / verification email via notification-service
  const verifyUrl = `${config.onboarding.frontendUrl}/verify-email?userId=${userId}`;
  const template = welcomeEmail(dto.name, verifyUrl);

  await axios.post(`${config.services.notificationService}/api/v1/notifications/email`, {
    to: dto.email,
    subject: template.subject,
    html: template.html,
    text: template.text,
  }, { timeout: 10000 }).catch((err: unknown) => {
    const message = err instanceof Error ? err.message : 'Unknown error';
    logger.warn({ err: message }, 'Failed to send welcome email — non-blocking');
  });

  logger.info({ userId }, 'Signup initiated');
  return { userId };
}

export async function verifyEmail(
  userId: string,
  token: string,
): Promise<OnboardingProgress> {
  logger.info({ userId }, 'Verifying email');

  try {
    await axios.post(`${config.services.authService}/api/v1/auth/verify-email`, {
      userId,
      token,
    }, { timeout: 10000 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    logger.error({ err: message, userId }, 'Failed to verify email via auth-service');
    throw new Error(`Email verification failed: ${message}`);
  }

  return completeStep(userId, 'EMAIL_VERIFY');
}

export async function createTenantForUser(
  dto: TenantSetupDto,
): Promise<{ tenantId: string }> {
  logger.info({ userId: dto.userId, slug: dto.slug }, 'Creating tenant');

  let response;
  try {
    response = await axios.post(`${config.services.tenantService}/api/v1/tenants`, {
      ownerId: dto.userId,
      name: dto.tenantName,
      slug: dto.slug,
      plan: dto.plan,
    }, { timeout: 10000 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    logger.error({ err: message, userId: dto.userId }, 'Failed to create tenant via tenant-service');
    throw new Error(`Tenant creation failed: ${message}`);
  }

  const tenantId: string = response.data?.data?.id ?? response.data?.data?.tenantId;
  if (!tenantId) {
    throw new Error('Tenant service returned an invalid response: missing tenantId');
  }

  // Update state with tenantId
  const state = await loadState(dto.userId);
  if (state) {
    const updated: OnboardingState = {
      ...state,
      tenantId,
      updatedAt: new Date().toISOString(),
    };
    await saveState(updated);
  }

  await completeStep(dto.userId, 'CREATE_TENANT');

  logger.info({ userId: dto.userId, tenantId }, 'Tenant created');
  return { tenantId };
}

export async function startTrial(
  tenantId: string,
  userId: string,
): Promise<OnboardingProgress> {
  logger.info({ tenantId }, 'Starting trial subscription');

  try {
    await axios.post(`${config.services.billingService}/api/v1/billing/trials`, {
      tenantId,
      trialDays: config.onboarding.trialDays,
    }, { timeout: 10000 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    logger.error({ err: message, tenantId }, 'Failed to start trial via billing-service');
    throw new Error(`Trial creation failed: ${message}`);
  }

  // Send trial-started notification (best-effort)
  const state = await loadState(userId);
  if (state) {
    const trialEndDate = new Date();
    trialEndDate.setDate(trialEndDate.getDate() + config.onboarding.trialDays);
    const template = trialStartedEmail('Tenant Admin', tenantId, trialEndDate.toLocaleDateString());

    await axios.post(`${config.services.notificationService}/api/v1/notifications/email`, {
      tenantId,
      subject: template.subject,
      html: template.html,
      text: template.text,
    }, { timeout: 10000 }).catch((err: unknown) => {
      const message = err instanceof Error ? err.message : 'Unknown error';
      logger.warn({ err: message }, 'Failed to send trial-started email — non-blocking');
    });
  }

  return completeStep(userId, 'START_TRIAL');
}

export async function getOnboardingProgress(
  userId: string,
): Promise<OnboardingProgress> {
  const state = await loadState(userId);
  if (!state) {
    const fresh = buildInitialState(userId);
    await saveState(fresh);
    return toProgress(fresh);
  }
  return toProgress(state);
}

export async function completeStep(
  userId: string,
  step: OnboardingStep,
): Promise<OnboardingProgress> {
  let state = await loadState(userId);
  if (!state) {
    state = buildInitialState(userId);
  }

  if (state.completedSteps.includes(step)) {
    logger.info({ userId, step }, 'Step already completed');
    return toProgress(state);
  }

  const completedSteps = [...state.completedSteps, step];
  const next = nextStep(completedSteps);
  const isComplete = next === null;

  const updated: OnboardingState = {
    ...state,
    completedSteps,
    currentStep: next ?? step,
    updatedAt: new Date().toISOString(),
    completedAt: isComplete ? new Date().toISOString() : null,
  };

  await saveState(updated);
  logger.info({ userId, step, next, isComplete }, 'Step completed');

  return toProgress(updated);
}

export async function setupWizard(dto: SetupWizardDto): Promise<void> {
  logger.info({ tenantId: dto.tenantId }, 'Running setup wizard');

  // Push configuration to tenant-service
  try {
    await axios.patch(
      `${config.services.tenantService}/api/v1/tenants/${encodeURIComponent(dto.tenantId)}/settings`,
      {
        brandName: dto.brandName,
        brandColor: dto.brandColor,
        logoUrl: dto.logoUrl,
        paymentGateway: dto.paymentGateway,
        firstDriverEmail: dto.firstDriverEmail,
      },
      { timeout: 10000 },
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    logger.error({ err: message, tenantId: dto.tenantId }, 'Failed to update tenant settings');
    throw new Error(`Setup wizard failed: ${message}`);
  }

  logger.info({ tenantId: dto.tenantId }, 'Setup wizard completed');
}

export function getRedisClient(): Redis {
  return redis;
}
