import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, QueryCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import { logger } from '../utils/logger';
import { asyncHandler, ValidationError } from '../middleware/errorHandler';

const router = Router();

const dynamoClient = new DynamoDBClient({
  region: process.env.AWS_REGION || 'us-east-1',
});
const docClient = DynamoDBDocumentClient.from(dynamoClient);

const COMPLIANCE_TABLE = process.env.COMPLIANCE_TABLE || 'localization-compliance';

// Regional compliance requirements
const REGIONAL_COMPLIANCE: Record<string, {
  region: string;
  regulations: string[];
  cookieConsent: { required: boolean; type: string };
  dataProtection: { law: string; requirements: string[] };
  ageVerification: { required: boolean; minAge?: number };
  marketingConsent: { required: boolean; optIn: boolean };
  rightToBeForgotten: boolean;
  dataLocalization: { required: boolean; restrictions?: string };
}> = {
  EU: {
    region: 'European Union',
    regulations: ['GDPR', 'ePrivacy'],
    cookieConsent: { required: true, type: 'opt-in' },
    dataProtection: {
      law: 'GDPR',
      requirements: [
        'Explicit consent for data processing',
        'Data portability rights',
        'Right to access',
        'Right to rectification',
        'Right to erasure',
        'Data breach notification within 72 hours',
      ],
    },
    ageVerification: { required: true, minAge: 16 },
    marketingConsent: { required: true, optIn: true },
    rightToBeForgotten: true,
    dataLocalization: { required: false },
  },
  US: {
    region: 'United States',
    regulations: ['CCPA', 'COPPA', 'CAN-SPAM'],
    cookieConsent: { required: false, type: 'opt-out' },
    dataProtection: {
      law: 'CCPA',
      requirements: [
        'Right to know what data is collected',
        'Right to delete personal data',
        'Right to opt-out of sale',
        'Non-discrimination',
      ],
    },
    ageVerification: { required: true, minAge: 13 },
    marketingConsent: { required: false, optIn: false },
    rightToBeForgotten: true,
    dataLocalization: { required: false },
  },
  CA: {
    region: 'California',
    regulations: ['CCPA', 'CPRA'],
    cookieConsent: { required: true, type: 'opt-out' },
    dataProtection: {
      law: 'CPRA',
      requirements: [
        'Right to know',
        'Right to delete',
        'Right to correct',
        'Right to opt-out',
        'Right to limit use of sensitive data',
      ],
    },
    ageVerification: { required: true, minAge: 16 },
    marketingConsent: { required: true, optIn: false },
    rightToBeForgotten: true,
    dataLocalization: { required: false },
  },
  BR: {
    region: 'Brazil',
    regulations: ['LGPD'],
    cookieConsent: { required: true, type: 'opt-in' },
    dataProtection: {
      law: 'LGPD',
      requirements: [
        'Consent for data processing',
        'Data portability',
        'Right to access',
        'Right to correction',
        'Right to deletion',
      ],
    },
    ageVerification: { required: true, minAge: 18 },
    marketingConsent: { required: true, optIn: true },
    rightToBeForgotten: true,
    dataLocalization: { required: false },
  },
  CN: {
    region: 'China',
    regulations: ['PIPL', 'CSL', 'DSL'],
    cookieConsent: { required: true, type: 'opt-in' },
    dataProtection: {
      law: 'PIPL',
      requirements: [
        'Consent for data processing',
        'Data localization',
        'Cross-border transfer restrictions',
        'Security assessments',
      ],
    },
    ageVerification: { required: true, minAge: 14 },
    marketingConsent: { required: true, optIn: true },
    rightToBeForgotten: true,
    dataLocalization: { required: true, restrictions: 'Personal data must be stored in China' },
  },
  RU: {
    region: 'Russia',
    regulations: ['Personal Data Law'],
    cookieConsent: { required: true, type: 'opt-in' },
    dataProtection: {
      law: 'Federal Law 152-FZ',
      requirements: [
        'Data localization',
        'Consent for processing',
        'Cross-border transfer restrictions',
      ],
    },
    ageVerification: { required: false },
    marketingConsent: { required: true, optIn: true },
    rightToBeForgotten: true,
    dataLocalization: { required: true, restrictions: 'Personal data must be stored in Russia' },
  },
  JP: {
    region: 'Japan',
    regulations: ['APPI'],
    cookieConsent: { required: false, type: 'notice' },
    dataProtection: {
      law: 'APPI',
      requirements: [
        'Purpose specification',
        'Proper acquisition',
        'Accuracy',
        'Security management',
        'Supervision of employees and contractors',
      ],
    },
    ageVerification: { required: false },
    marketingConsent: { required: true, optIn: true },
    rightToBeForgotten: false,
    dataLocalization: { required: false },
  },
  AU: {
    region: 'Australia',
    regulations: ['Privacy Act', 'Spam Act'],
    cookieConsent: { required: false, type: 'notice' },
    dataProtection: {
      law: 'Privacy Act 1988',
      requirements: [
        'Collection notification',
        'Quality assurance',
        'Security safeguards',
        'Access and correction',
      ],
    },
    ageVerification: { required: false },
    marketingConsent: { required: true, optIn: false },
    rightToBeForgotten: false,
    dataLocalization: { required: false },
  },
};

// Default compliance messages by type
const DEFAULT_MESSAGES: Record<string, Record<string, { title: string; content: string }>> = {
  cookie_banner: {
    EU: {
      title: 'We use cookies',
      content: 'We use cookies and similar technologies to enhance your experience. By clicking "Accept", you consent to the use of all cookies. You can manage your preferences in Cookie Settings.',
    },
    US: {
      title: 'Cookie Notice',
      content: 'This website uses cookies to improve your experience. By continuing to browse, you accept our use of cookies.',
    },
    default: {
      title: 'Cookie Notice',
      content: 'This website uses cookies to enhance your browsing experience.',
    },
  },
  privacy_notice: {
    EU: {
      title: 'Privacy Notice',
      content: 'We process your personal data in accordance with GDPR. You have the right to access, rectify, or delete your data. For more information, see our Privacy Policy.',
    },
    default: {
      title: 'Privacy Notice',
      content: 'We value your privacy. Please review our Privacy Policy for details on how we handle your information.',
    },
  },
  marketing_consent: {
    EU: {
      title: 'Marketing Preferences',
      content: 'Would you like to receive marketing communications from us? You can unsubscribe at any time.',
    },
    default: {
      title: 'Stay Updated',
      content: 'Subscribe to receive news and updates from us.',
    },
  },
  age_verification: {
    EU: {
      title: 'Age Verification',
      content: 'You must be at least 16 years old to use this service. Please confirm your age.',
    },
    US: {
      title: 'Age Verification',
      content: 'You must be at least 13 years old to use this service. Please confirm your age.',
    },
    default: {
      title: 'Age Verification',
      content: 'Please confirm that you meet the minimum age requirement.',
    },
  },
  data_rights: {
    EU: {
      title: 'Your Data Rights',
      content: 'Under GDPR, you have the right to access, rectify, delete, or port your personal data. You can exercise these rights through your account settings or by contacting us.',
    },
    US: {
      title: 'Your Privacy Rights',
      content: 'You have the right to know what data we collect, request deletion, and opt-out of data sales. Contact us to exercise your rights.',
    },
    default: {
      title: 'Your Privacy Rights',
      content: 'You have rights regarding your personal data. Contact us to learn more.',
    },
  },
};

// Schemas
const customMessageSchema = z.object({
  tenantId: z.string().min(1),
  messageType: z.string().min(1),
  region: z.string(),
  locale: z.string().optional(),
  title: z.string(),
  content: z.string(),
  ctaText: z.string().optional(),
  ctaAction: z.string().optional(),
  metadata: z.record(z.unknown()).optional(),
});

// Get compliance messages
router.get(
  '/messages',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query.tenantId as string;
    const region = (req.query.region as string)?.toUpperCase();
    const country = (req.query.country as string)?.toUpperCase();
    const messageType = req.query.type as string;
    const locale = req.query.locale as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    // Determine region from country if needed
    const effectiveRegion = region || getRegionFromCountry(country || 'US');

    // Try to get custom messages first
    const params: Record<string, unknown> = {
      TableName: COMPLIANCE_TABLE,
      KeyConditionExpression: 'pk = :pk AND begins_with(sk, :skPrefix)',
      ExpressionAttributeValues: {
        ':pk': `TENANT#${tenantId}`,
        ':skPrefix': `MESSAGE#${effectiveRegion}`,
      },
    };

    if (messageType) {
      params.FilterExpression = 'messageType = :messageType';
      (params.ExpressionAttributeValues as Record<string, unknown>)[':messageType'] = messageType;
    }

    const result = await docClient.send(new QueryCommand(params as never));
    const customMessages = result.Items || [];

    // Build response with custom messages overriding defaults
    const messages: Record<string, { title: string; content: string; ctaText?: string; ctaAction?: string; source: string }> = {};

    // Add defaults
    const messageTypes = messageType ? [messageType] : Object.keys(DEFAULT_MESSAGES);
    for (const type of messageTypes) {
      const defaultMsg = DEFAULT_MESSAGES[type]?.[effectiveRegion] || DEFAULT_MESSAGES[type]?.default;
      if (defaultMsg) {
        messages[type] = {
          ...defaultMsg,
          source: 'default',
        };
      }
    }

    // Override with custom messages
    for (const msg of customMessages) {
      messages[msg.messageType as string] = {
        title: msg.title as string,
        content: msg.content as string,
        ctaText: msg.ctaText as string | undefined,
        ctaAction: msg.ctaAction as string | undefined,
        source: 'custom',
      };
    }

    res.json({
      success: true,
      data: {
        region: effectiveRegion,
        locale,
        messages,
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Create/update custom compliance message
router.post(
  '/messages',
  asyncHandler(async (req: Request, res: Response) => {
    const data = customMessageSchema.parse(req.body);
    const now = new Date().toISOString();

    const item = {
      pk: `TENANT#${data.tenantId}`,
      sk: `MESSAGE#${data.region.toUpperCase()}#${data.messageType}`,
      ...data,
      region: data.region.toUpperCase(),
      createdAt: now,
      updatedAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: COMPLIANCE_TABLE,
        Item: item,
      })
    );

    logger.info('Compliance message created/updated', {
      tenantId: data.tenantId,
      messageType: data.messageType,
      region: data.region,
    });

    res.status(201).json({
      success: true,
      data: item,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// Get regional compliance requirements
router.get(
  '/requirements',
  asyncHandler(async (req: Request, res: Response) => {
    const region = (req.query.region as string)?.toUpperCase();
    const country = (req.query.country as string)?.toUpperCase();

    const effectiveRegion = region || getRegionFromCountry(country || 'US');
    const requirements = REGIONAL_COMPLIANCE[effectiveRegion] || REGIONAL_COMPLIANCE.US;

    res.json({
      success: true,
      data: {
        region: effectiveRegion,
        country,
        ...requirements,
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Get all regional compliance info
router.get(
  '/regions',
  asyncHandler(async (_req: Request, res: Response) => {
    res.json({
      success: true,
      data: Object.entries(REGIONAL_COMPLIANCE).map(([code, data]) => ({
        code,
        ...data,
      })),
      meta: {
        requestId: _req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Check compliance status for a user action
router.post(
  '/check',
  asyncHandler(async (req: Request, res: Response) => {
    const { action, country, userAge, consents } = req.body;

    if (!action || !country) {
      throw new ValidationError('action and country are required');
    }

    const region = getRegionFromCountry(country.toUpperCase());
    const requirements = REGIONAL_COMPLIANCE[region] ?? REGIONAL_COMPLIANCE.US!;

    const checks: Array<{ check: string; status: 'pass' | 'fail' | 'warning'; message: string }> = [];
    let overallStatus: 'compliant' | 'non_compliant' | 'needs_action' = 'compliant';

    // Check cookie consent
    if (action === 'set_cookies' || action === 'all') {
      if (requirements.cookieConsent.required) {
        if (!consents?.cookies) {
          checks.push({
            check: 'cookie_consent',
            status: 'fail',
            message: `Cookie consent required in ${region}`,
          });
          overallStatus = 'non_compliant';
        } else {
          checks.push({
            check: 'cookie_consent',
            status: 'pass',
            message: 'Cookie consent obtained',
          });
        }
      } else {
        checks.push({
          check: 'cookie_consent',
          status: 'pass',
          message: 'Cookie consent not required in this region',
        });
      }
    }

    // Check marketing consent
    if (action === 'send_marketing' || action === 'all') {
      if (requirements.marketingConsent.required && requirements.marketingConsent.optIn) {
        if (!consents?.marketing) {
          checks.push({
            check: 'marketing_consent',
            status: 'fail',
            message: `Opt-in marketing consent required in ${region}`,
          });
          overallStatus = 'non_compliant';
        } else {
          checks.push({
            check: 'marketing_consent',
            status: 'pass',
            message: 'Marketing consent obtained',
          });
        }
      }
    }

    // Check age verification
    if (action === 'account_creation' || action === 'all') {
      if (requirements.ageVerification.required && requirements.ageVerification.minAge) {
        if (!userAge || userAge < requirements.ageVerification.minAge) {
          checks.push({
            check: 'age_verification',
            status: 'fail',
            message: `Minimum age ${requirements.ageVerification.minAge} required in ${region}`,
          });
          overallStatus = 'non_compliant';
        } else {
          checks.push({
            check: 'age_verification',
            status: 'pass',
            message: 'Age requirement met',
          });
        }
      }
    }

    // Check data localization
    if (action === 'store_data' || action === 'all') {
      if (requirements.dataLocalization.required) {
        checks.push({
          check: 'data_localization',
          status: 'warning',
          message: requirements.dataLocalization.restrictions || 'Data localization required',
        });
        if (overallStatus === 'compliant') {
          overallStatus = 'needs_action';
        }
      }
    }

    res.json({
      success: true,
      data: {
        action,
        country: country.toUpperCase(),
        region,
        overallStatus,
        checks,
        requirements: {
          cookieConsent: requirements.cookieConsent,
          marketingConsent: requirements.marketingConsent,
          ageVerification: requirements.ageVerification,
          dataLocalization: requirements.dataLocalization,
        },
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Helper function to map country to region
function getRegionFromCountry(country: string): string {
  const euCountries = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE'];

  if (euCountries.includes(country)) return 'EU';
  if (country === 'BR') return 'BR';
  if (country === 'CN') return 'CN';
  if (country === 'RU') return 'RU';
  if (country === 'JP') return 'JP';
  if (country === 'AU') return 'AU';
  if (country === 'CA') return 'CA';
  if (country === 'US') return 'US';

  return 'US'; // Default
}

export const complianceRoutes = router;
