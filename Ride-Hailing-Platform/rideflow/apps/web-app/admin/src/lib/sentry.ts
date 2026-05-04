/**
 * Sentry Error Tracking - Frontend Integration
 *
 * Initializes Sentry for the admin dashboard with:
 * - Automatic error capture
 * - Performance tracing (10% sample in production)
 * - User context attachment
 * - PII scrubbing before send
 * - Environment-aware configuration
 */

import * as Sentry from '@sentry/react';

const SENTRY_DSN = import.meta.env.VITE_SENTRY_DSN;
const ENVIRONMENT = import.meta.env.VITE_ENV ?? import.meta.env.MODE ?? 'development';
const APP_NAME = 'rideflow-admin';
const APP_VERSION = import.meta.env.VITE_APP_VERSION ?? '0.0.0';

/**
 * Initialize Sentry. Call once in main.tsx before rendering.
 * No-ops silently if VITE_SENTRY_DSN is not configured.
 */
export function initSentry(): void {
  if (!SENTRY_DSN) {
    console.debug('[Sentry] DSN not configured, error tracking disabled');
    return;
  }

  Sentry.init({
    dsn: SENTRY_DSN,
    environment: ENVIRONMENT,
    release: `${APP_NAME}@${APP_VERSION}`,

    // Performance
    tracesSampleRate: ENVIRONMENT === 'production' ? 0.1 : 1.0,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: ENVIRONMENT === 'production' ? 0.1 : 0,

    // Integrations
    integrations: [
      Sentry.browserTracingIntegration(),
      Sentry.replayIntegration({ maskAllText: true, blockAllMedia: true }),
    ],

    // PII scrubbing
    beforeSend(event) {
      // Strip sensitive headers
      if (event.request?.headers) {
        delete event.request.headers['Authorization'];
        delete event.request.headers['Cookie'];
        delete event.request.headers['X-CSRF-Token'];
      }

      // Strip sensitive breadcrumb data
      if (event.breadcrumbs) {
        for (const crumb of event.breadcrumbs) {
          if (crumb.data?.url && typeof crumb.data.url === 'string') {
            // Remove query params that might contain tokens
            try {
              const url = new URL(crumb.data.url);
              url.searchParams.delete('token');
              url.searchParams.delete('key');
              url.searchParams.delete('secret');
              crumb.data.url = url.toString();
            } catch {
              // Not a valid URL, leave as-is
            }
          }
        }
      }

      return event;
    },

    // Ignore known non-actionable errors
    ignoreErrors: [
      'ResizeObserver loop',
      'Network request failed',
      'Load failed',
      'ChunkLoadError',
      /^Non-Error promise rejection/,
    ],
  });
}

/**
 * Set Sentry user context after login.
 */
export function setSentryUser(user: {
  id: string;
  email: string;
  role: string;
}): void {
  Sentry.setUser({
    id: user.id,
    email: user.email,
    role: user.role,
  } as Sentry.User & { role: string });
}

/**
 * Clear Sentry user context on logout.
 */
export function clearSentryUser(): void {
  Sentry.setUser(null);
}

/**
 * Manually capture an exception with context.
 */
export function captureError(
  error: Error,
  context?: Record<string, unknown>
): void {
  Sentry.captureException(error, {
    extra: context,
  });
}

/**
 * Sentry ErrorBoundary wrapper component for React.
 */
export const SentryErrorBoundary = Sentry.ErrorBoundary;
