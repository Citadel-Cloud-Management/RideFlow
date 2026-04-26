/**
 * Shared Onboarding Types
 *
 * Canonical type definitions for the signup-to-first-ride onboarding flow
 * used across onboarding-service, tenant-service, and frontend apps.
 *
 * These types mirror the local types in onboarding-service/src/types
 * and should be kept in sync.
 */

// --- Onboarding Step ---

export const ONBOARDING_STEPS = [
  'EMAIL_VERIFY',
  'CREATE_TENANT',
  'START_TRIAL',
  'CONFIGURE_BRAND',
  'ADD_PAYMENT',
  'INVITE_DRIVER',
  'FIRST_RIDE',
] as const;

export type OnboardingStep = typeof ONBOARDING_STEPS[number];

// --- Onboarding State ---

export interface OnboardingState {
  readonly userId: string;
  readonly tenantId: string | null;
  readonly currentStep: OnboardingStep;
  readonly completedSteps: ReadonlyArray<OnboardingStep>;
  readonly startedAt: string;
  readonly updatedAt: string;
  readonly completedAt: string | null;
}

// --- Onboarding Progress (API response shape) ---

export interface OnboardingProgress {
  readonly userId: string;
  readonly tenantId: string | null;
  readonly currentStep: OnboardingStep;
  readonly completedSteps: ReadonlyArray<OnboardingStep>;
  readonly totalSteps: number;
  readonly percentComplete: number;
  readonly isComplete: boolean;
}

// --- DTOs ---

export interface SignupDto {
  readonly email: string;
  readonly password: string;
  readonly name: string;
}

export interface TenantSetupDto {
  readonly userId: string;
  readonly tenantName: string;
  readonly slug: string;
  readonly plan: 'starter' | 'growth' | 'enterprise';
}
