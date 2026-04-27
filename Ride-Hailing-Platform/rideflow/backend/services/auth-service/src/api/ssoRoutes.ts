/**
 * SSO Routes
 * Enterprise Single Sign-On configuration and authentication flows
 * Supports Google Workspace, Azure AD, and Okta via OpenID Connect
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { postgresClient } from '../database/postgres';
import { getRedis } from '../database/redis';
import { tenantAuthService } from '../services/tenantAuthService';
import { rbacService, RbacRole } from '../services/rbacService';
import { authenticate } from '../middleware/auth';
import { validateRequest } from '../middleware/validation';
import { logger } from '../config/logger';
import { config } from '../config';
import {
  NotFoundError,
  AuthenticationError,
  ValidationError,
} from '../middleware/errorHandler';

const router = Router();

// --- Types & Provider Metadata ---

type SsoProvider = 'google_workspace' | 'azure_ad' | 'okta';

const PROVIDERS: Record<SsoProvider, { auth: string; token: string; userinfo: string }> = {
  google_workspace: { auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', userinfo: 'https://openidconnect.googleapis.com/v1/userinfo' },
  azure_ad: { auth: '/oauth2/v2.0/authorize', token: '/oauth2/v2.0/token', userinfo: 'https://graph.microsoft.com/oidc/userinfo' },
  okta: { auth: '/oauth2/v1/authorize', token: '/oauth2/v1/token', userinfo: '/oauth2/v1/userinfo' },
};

// --- Validation Schemas ---

const configureSsoSchema = z.object({
  tenantId: z.string().uuid('Valid tenant ID required'),
  provider: z.enum(['google_workspace', 'azure_ad', 'okta']),
  clientId: z.string().min(1, 'Client ID is required'),
  clientSecret: z.string().min(1, 'Client secret is required'),
  domain: z.string().min(1, 'Domain is required'),
  issuerUrl: z.string().url('Valid issuer URL required').optional(),
  enabled: z.boolean().default(true),
});

// --- Helpers ---

const SSO_STATE_TTL_SECONDS = 600;

function buildCallbackUrl(slug: string): string {
  const baseUrl = process.env.AUTH_SERVICE_URL ?? `http://localhost:${config.port}`;
  return `${baseUrl}/api/v1/sso/${slug}/callback`;
}

function buildIssuerUrl(provider: SsoProvider, domain: string, custom?: string): string {
  if (custom) return custom;
  switch (provider) {
    case 'google_workspace': return 'https://accounts.google.com';
    case 'azure_ad': return `https://login.microsoftonline.com/${domain}`;
    case 'okta': return `https://${domain}`;
    default: { const _: never = provider; throw new ValidationError(`Unsupported provider: ${_}`); }
  }
}

function resolveUrl(provider: SsoProvider, issuer: string, key: 'auth' | 'token' | 'userinfo'): string {
  const path = PROVIDERS[provider][key];
  return path.startsWith('http') ? path : `${issuer}${path}`;
}

// --- User Resolution ---

interface SsoUserInfo {
  readonly sub: string;
  readonly email: string;
  readonly name?: string;
  readonly given_name?: string;
  readonly family_name?: string;
}

async function findOrCreateSsoUser(
  userInfo: SsoUserInfo,
  provider: SsoProvider,
  tenantId: string
): Promise<{ readonly userId: string; readonly isNewUser: boolean }> {
  const existing = await postgresClient.query('SELECT id FROM users WHERE email = $1', [userInfo.email]);

  if (existing.rows.length > 0) {
    const userId = existing.rows[0].id;
    const role = await rbacService.getUserRole(userId, tenantId);
    if (!role) {
      await rbacService.assignDefaultUserRole(userId, tenantId);
    }
    return { userId, isNewUser: false };
  }

  const userId = uuidv4();
  const firstName = userInfo.given_name ?? userInfo.name?.split(' ')[0] ?? 'User';
  const lastName = userInfo.family_name ?? userInfo.name?.split(' ').slice(1).join(' ') ?? '';

  await postgresClient.query(
    `INSERT INTO users (id, email, email_verified, first_name, last_name, role, status, sso_provider, sso_provider_id)
     VALUES ($1, $2, true, $3, $4, $5, $6, $7, $8)`,
    [userId, userInfo.email, firstName, lastName, 'rider', 'active', provider, userInfo.sub]
  );

  await rbacService.assignDefaultUserRole(userId, tenantId);
  logger.info('SSO user created', { userId, provider, tenantId });
  return { userId, isNewUser: true };
}

// --- Routes ---

/**
 * POST /sso/configure
 * Configure SSO for a tenant. Requires ADMIN role in the tenant.
 */
router.post(
  '/configure',
  authenticate,
  validateRequest(configureSsoSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { tenantId, provider, clientId, clientSecret, domain, issuerUrl, enabled } = req.body;
      const userId = req.user!.userId;

      // Verify admin privileges
      await rbacService.requireAdminRole(userId, tenantId);

      const resolvedIssuerUrl = buildIssuerUrl(provider, domain, issuerUrl);

      // Upsert SSO config
      const id = uuidv4();
      const result = await postgresClient.query(
        `INSERT INTO sso_configs (id, tenant_id, provider, client_id, client_secret, domain, issuer_url, enabled)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (tenant_id, provider)
         DO UPDATE SET client_id = $4, client_secret = $5, domain = $6, issuer_url = $7, enabled = $8, updated_at = NOW()
         RETURNING id, tenant_id, provider, domain, issuer_url, enabled, created_at`,
        [id, tenantId, provider, clientId, clientSecret, domain, resolvedIssuerUrl, enabled]
      );

      const row = result.rows[0];

      logger.info('SSO configured', { tenantId, provider, domain, configuredBy: userId });

      res.status(201).json({
        success: true,
        data: {
          id: row.id,
          tenantId: row.tenant_id,
          provider: row.provider,
          domain: row.domain,
          issuerUrl: row.issuer_url,
          enabled: row.enabled,
          createdAt: row.created_at,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /sso/:tenantSlug/login
 * Redirect to the tenant's configured SSO provider.
 */
router.get(
  '/:tenantSlug/login',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { tenantSlug } = req.params;

      // Look up tenant and SSO config
      const tenantResult = await postgresClient.query(
        'SELECT id, slug FROM tenants WHERE slug = $1 AND status = $2',
        [tenantSlug, 'active']
      );

      if (tenantResult.rows.length === 0) {
        throw new NotFoundError(`Tenant ${tenantSlug} not found`);
      }

      const tenantId = tenantResult.rows[0].id;

      const ssoResult = await postgresClient.query(
        'SELECT provider, client_id, domain, issuer_url FROM sso_configs WHERE tenant_id = $1 AND enabled = true LIMIT 1',
        [tenantId]
      );

      if (ssoResult.rows.length === 0) {
        throw new NotFoundError('SSO not configured for this tenant');
      }

      const ssoConfig = ssoResult.rows[0];
      const provider = ssoConfig.provider as SsoProvider;
      const callbackUrl = buildCallbackUrl(tenantSlug);

      // Generate and store state for CSRF protection
      const state = uuidv4();
      await getRedis().setex(
        `sso:state:${state}`,
        SSO_STATE_TTL_SECONDS,
        JSON.stringify({ tenantId, tenantSlug, provider })
      );

      const authUrl = resolveUrl(provider, ssoConfig.issuer_url, 'auth');

      const params = new URLSearchParams({
        client_id: ssoConfig.client_id,
        redirect_uri: callbackUrl,
        response_type: 'code',
        scope: 'openid email profile',
        state,
      });

      // Azure AD requires specific domain hint
      if (provider === 'azure_ad') {
        params.set('domain_hint', ssoConfig.domain);
      }

      // Google Workspace can restrict to hosted domain
      if (provider === 'google_workspace') {
        params.set('hd', ssoConfig.domain);
      }

      const redirectUrl = `${authUrl}?${params.toString()}`;

      logger.info('SSO login redirect', { tenantSlug, provider });
      res.redirect(redirectUrl);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /sso/:tenantSlug/callback
 * Handle SSO callback: exchange code for tokens, create/link user, issue tenant token.
 */
router.get(
  '/:tenantSlug/callback',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { tenantSlug } = req.params;
      const { code, state, error: oauthError, error_description: oauthErrorDesc } = req.query;

      if (oauthError) {
        const safeError = typeof oauthError === 'string' ? oauthError.slice(0, 100) : 'unknown';
        logger.warn('SSO provider returned error', { error: safeError, errorDescription: oauthErrorDesc });
        throw new AuthenticationError('SSO authentication failed');
      }

      // Validate code and state are non-empty strings
      if (typeof code !== 'string' || code.length === 0) {
        throw new AuthenticationError('Missing or invalid authorization code');
      }
      if (typeof state !== 'string' || state.length === 0) {
        throw new AuthenticationError('Missing or invalid state parameter');
      }

      // Validate state from Redis (CSRF protection)
      const stateKey = `sso:state:${state}`;
      const stateData = await getRedis().get(stateKey);

      if (!stateData) {
        throw new AuthenticationError('Invalid or expired SSO state');
      }

      // Delete state immediately to prevent replay attacks
      await getRedis().del(stateKey);

      let parsedState: { tenantId: string; tenantSlug: string; provider: SsoProvider };
      try {
        parsedState = JSON.parse(stateData);
      } catch {
        throw new AuthenticationError('Corrupted SSO state data');
      }

      // Verify the tenant slug in the URL matches the one stored in state
      if (parsedState.tenantSlug !== tenantSlug) {
        throw new AuthenticationError('SSO state mismatch');
      }

      const { tenantId, provider } = parsedState;

      // Fetch SSO config for token exchange
      const ssoResult = await postgresClient.query(
        'SELECT client_id, client_secret, issuer_url FROM sso_configs WHERE tenant_id = $1 AND provider = $2 AND enabled = true',
        [tenantId, provider]
      );

      if (ssoResult.rows.length === 0) {
        throw new AuthenticationError('SSO configuration not found or disabled');
      }

      const ssoConfig = ssoResult.rows[0];
      const callbackUrl = buildCallbackUrl(tenantSlug);
      const tokenUrl = resolveUrl(provider, ssoConfig.issuer_url, 'token');

      // Exchange authorization code for tokens
      const tokenResponse = await fetch(tokenUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: ssoConfig.client_id,
          client_secret: ssoConfig.client_secret,
          code,
          redirect_uri: callbackUrl,
        }),
      });

      if (!tokenResponse.ok) {
        const errorBody = await tokenResponse.text();
        logger.error('SSO token exchange failed', { provider, status: tokenResponse.status, body: errorBody });
        throw new AuthenticationError('Failed to exchange authorization code');
      }

      const tokenData = await tokenResponse.json() as { id_token?: string; access_token?: string };

      if (!tokenData.access_token) {
        logger.error('SSO token response missing access_token', { provider });
        throw new AuthenticationError('SSO provider did not return an access token');
      }

      // Fetch user info from the provider
      const userinfoUrl = resolveUrl(provider, ssoConfig.issuer_url, 'userinfo');

      const userinfoResponse = await fetch(userinfoUrl, {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });

      if (!userinfoResponse.ok) {
        throw new AuthenticationError('Failed to fetch user info from SSO provider');
      }

      const userInfo = await userinfoResponse.json() as {
        sub: string;
        email: string;
        name?: string;
        given_name?: string;
        family_name?: string;
      };

      if (!userInfo.email) {
        throw new AuthenticationError('SSO provider did not return an email address');
      }

      // Find or create user
      const { userId, isNewUser } = await findOrCreateSsoUser(userInfo, provider, tenantId);

      // Generate tenant-scoped tokens
      const tokens = await tenantAuthService.generateTenantTokens(userId, tenantId);

      if (req.accepts('json')) {
        res.json({
          success: true,
          data: { ...tokens, isNewUser },
        });
      } else {
        const params = new URLSearchParams({ token: tokens.accessToken, tenant: tokens.tenantId });
        res.redirect(`${config.email.frontendUrl ?? 'http://localhost:3000'}/auth/sso/complete?${params}`);
      }
    } catch (error) {
      next(error);
    }
  }
);

export const ssoRoutes = router;
export default ssoRoutes;
