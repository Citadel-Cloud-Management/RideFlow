/**
 * Onboarding Service Types
 *
 * Defines the state machine, DTOs, and domain types for the
 * signup-to-first-ride onboarding flow.
 */

import { z } from 'zod';

// --- Onboarding Step Enum ---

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

// --- Zod Schemas ---

export const signupSchema = z.object({
  email: z.string().email('Valid email required'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  name: z.string().min(2, 'Name must be at least 2 characters').max(100),
});

export type SignupDto = z.infer<typeof signupSchema>;

export const verifyEmailSchema = z.object({
  userId: z.string().uuid('Valid userId required'),
  token: z.string().min(1, 'Verification token is required'),
});

export type VerifyEmailDto = z.infer<typeof verifyEmailSchema>;

export const createTenantSchema = z.object({
  userId: z.string().uuid('Valid userId required'),
  tenantName: z.string().min(2).max(100),
  slug: z
    .string()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase alphanumeric with hyphens'),
  plan: z.enum(['starter', 'growth', 'enterprise']),
});

export type TenantSetupDto = z.infer<typeof createTenantSchema>;

export const startTrialSchema = z.object({
  tenantId: z.string().uuid('Valid tenantId required'),
});

export type StartTrialDto = z.infer<typeof startTrialSchema>;

export const setupWizardSchema = z.object({
  tenantId: z.string().uuid('Valid tenantId required'),
  brandName: z.string().min(1).max(100).optional(),
  brandColor: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'Must be a hex color')
    .optional(),
  logoUrl: z.string().url().optional(),
  paymentGateway: z.enum(['stripe', 'paypal', 'paystack', 'flutterwave']).optional(),
  firstDriverEmail: z.string().email().optional(),
});

export type SetupWizardDto = z.infer<typeof setupWizardSchema>;

export const completeOnboardingSchema = z.object({
  userId: z.string().uuid('Valid userId required'),
});

export type CompleteOnboardingDto = z.infer<typeof completeOnboardingSchema>;

export const progressQuerySchema = z.object({
  userId: z.string().uuid('Valid userId required'),
});

// --- Email Template Types ---

export interface EmailTemplate {
  readonly subject: string;
  readonly html: string;
  readonly text: string;
}
