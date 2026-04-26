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

const GEO_TABLE = process.env.GEO_TABLE || 'localization-geo';

// Country data with metadata
const COUNTRY_DATA: Record<string, {
  name: string;
  code: string;
  region: string;
  subregion: string;
  currency: string;
  languages: string[];
  defaultLocale: string;
  timezone: string;
  dateFormat: string;
  numberFormat: { decimal: string; thousands: string };
}> = {
  US: {
    name: 'United States',
    code: 'US',
    region: 'Americas',
    subregion: 'Northern America',
    currency: 'USD',
    languages: ['en'],
    defaultLocale: 'en-US',
    timezone: 'America/New_York',
    dateFormat: 'MM/DD/YYYY',
    numberFormat: { decimal: '.', thousands: ',' },
  },
  GB: {
    name: 'United Kingdom',
    code: 'GB',
    region: 'Europe',
    subregion: 'Northern Europe',
    currency: 'GBP',
    languages: ['en'],
    defaultLocale: 'en-GB',
    timezone: 'Europe/London',
    dateFormat: 'DD/MM/YYYY',
    numberFormat: { decimal: '.', thousands: ',' },
  },
  DE: {
    name: 'Germany',
    code: 'DE',
    region: 'Europe',
    subregion: 'Western Europe',
    currency: 'EUR',
    languages: ['de'],
    defaultLocale: 'de-DE',
    timezone: 'Europe/Berlin',
    dateFormat: 'DD.MM.YYYY',
    numberFormat: { decimal: ',', thousands: '.' },
  },
  FR: {
    name: 'France',
    code: 'FR',
    region: 'Europe',
    subregion: 'Western Europe',
    currency: 'EUR',
    languages: ['fr'],
    defaultLocale: 'fr-FR',
    timezone: 'Europe/Paris',
    dateFormat: 'DD/MM/YYYY',
    numberFormat: { decimal: ',', thousands: ' ' },
  },
  ES: {
    name: 'Spain',
    code: 'ES',
    region: 'Europe',
    subregion: 'Southern Europe',
    currency: 'EUR',
    languages: ['es'],
    defaultLocale: 'es-ES',
    timezone: 'Europe/Madrid',
    dateFormat: 'DD/MM/YYYY',
    numberFormat: { decimal: ',', thousands: '.' },
  },
  JP: {
    name: 'Japan',
    code: 'JP',
    region: 'Asia',
    subregion: 'Eastern Asia',
    currency: 'JPY',
    languages: ['ja'],
    defaultLocale: 'ja-JP',
    timezone: 'Asia/Tokyo',
    dateFormat: 'YYYY/MM/DD',
    numberFormat: { decimal: '.', thousands: ',' },
  },
  CN: {
    name: 'China',
    code: 'CN',
    region: 'Asia',
    subregion: 'Eastern Asia',
    currency: 'CNY',
    languages: ['zh'],
    defaultLocale: 'zh-CN',
    timezone: 'Asia/Shanghai',
    dateFormat: 'YYYY-MM-DD',
    numberFormat: { decimal: '.', thousands: ',' },
  },
  BR: {
    name: 'Brazil',
    code: 'BR',
    region: 'Americas',
    subregion: 'South America',
    currency: 'BRL',
    languages: ['pt'],
    defaultLocale: 'pt-BR',
    timezone: 'America/Sao_Paulo',
    dateFormat: 'DD/MM/YYYY',
    numberFormat: { decimal: ',', thousands: '.' },
  },
  IN: {
    name: 'India',
    code: 'IN',
    region: 'Asia',
    subregion: 'Southern Asia',
    currency: 'INR',
    languages: ['en', 'hi'],
    defaultLocale: 'en-IN',
    timezone: 'Asia/Kolkata',
    dateFormat: 'DD/MM/YYYY',
    numberFormat: { decimal: '.', thousands: ',' },
  },
  AU: {
    name: 'Australia',
    code: 'AU',
    region: 'Oceania',
    subregion: 'Australia and New Zealand',
    currency: 'AUD',
    languages: ['en'],
    defaultLocale: 'en-AU',
    timezone: 'Australia/Sydney',
    dateFormat: 'DD/MM/YYYY',
    numberFormat: { decimal: '.', thousands: ',' },
  },
  CA: {
    name: 'Canada',
    code: 'CA',
    region: 'Americas',
    subregion: 'Northern America',
    currency: 'CAD',
    languages: ['en', 'fr'],
    defaultLocale: 'en-CA',
    timezone: 'America/Toronto',
    dateFormat: 'YYYY-MM-DD',
    numberFormat: { decimal: '.', thousands: ',' },
  },
  MX: {
    name: 'Mexico',
    code: 'MX',
    region: 'Americas',
    subregion: 'Central America',
    currency: 'MXN',
    languages: ['es'],
    defaultLocale: 'es-MX',
    timezone: 'America/Mexico_City',
    dateFormat: 'DD/MM/YYYY',
    numberFormat: { decimal: '.', thousands: ',' },
  },
  KR: {
    name: 'South Korea',
    code: 'KR',
    region: 'Asia',
    subregion: 'Eastern Asia',
    currency: 'KRW',
    languages: ['ko'],
    defaultLocale: 'ko-KR',
    timezone: 'Asia/Seoul',
    dateFormat: 'YYYY.MM.DD',
    numberFormat: { decimal: '.', thousands: ',' },
  },
  IT: {
    name: 'Italy',
    code: 'IT',
    region: 'Europe',
    subregion: 'Southern Europe',
    currency: 'EUR',
    languages: ['it'],
    defaultLocale: 'it-IT',
    timezone: 'Europe/Rome',
    dateFormat: 'DD/MM/YYYY',
    numberFormat: { decimal: ',', thousands: '.' },
  },
  NL: {
    name: 'Netherlands',
    code: 'NL',
    region: 'Europe',
    subregion: 'Western Europe',
    currency: 'EUR',
    languages: ['nl'],
    defaultLocale: 'nl-NL',
    timezone: 'Europe/Amsterdam',
    dateFormat: 'DD-MM-YYYY',
    numberFormat: { decimal: ',', thousands: '.' },
  },
};

// Schema
const geoContentSchema = z.object({
  tenantId: z.string().min(1),
  contentId: z.string().min(1),
  country: z.string().length(2),
  content: z.record(z.unknown()),
  priority: z.number().int().min(0).max(100).default(50),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  metadata: z.record(z.unknown()).optional(),
});

// Detect geo from request headers (CloudFront/ALB provide these)
router.get(
  '/detect',
  asyncHandler(async (req: Request, res: Response) => {
    // CloudFront headers
    const countryCode = (req.headers['cloudfront-viewer-country'] as string) ||
                        (req.headers['cf-ipcountry'] as string) ||
                        (req.headers['x-country-code'] as string) ||
                        'US';

    const city = req.headers['cloudfront-viewer-city'] as string;
    const region = req.headers['cloudfront-viewer-country-region'] as string;
    const latitude = req.headers['cloudfront-viewer-latitude'] as string;
    const longitude = req.headers['cloudfront-viewer-longitude'] as string;
    const timezone = req.headers['cloudfront-viewer-time-zone'] as string;

    // Get country data
    const countryData = COUNTRY_DATA[countryCode.toUpperCase()] ?? COUNTRY_DATA.US!;

    // Detect preferred language from Accept-Language header
    const acceptLanguage = req.headers['accept-language'] as string;
    const preferredLanguages = parseAcceptLanguage(acceptLanguage);

    // Match with country's supported languages
    const matchedLanguage = preferredLanguages.find(lang =>
      countryData.languages.includes(lang.split('-')[0] ?? '')
    ) || countryData.languages[0];

    const matchedLocale = preferredLanguages.find(lang =>
      lang.toLowerCase().includes(countryCode.toLowerCase())
    ) || countryData.defaultLocale;

    res.json({
      success: true,
      data: {
        country: {
          code: countryCode.toUpperCase(),
          name: countryData.name,
          region: countryData.region,
          subregion: countryData.subregion,
        },
        location: {
          city: city || null,
          region: region || null,
          latitude: latitude ? parseFloat(latitude) : null,
          longitude: longitude ? parseFloat(longitude) : null,
          timezone: timezone || countryData.timezone,
        },
        locale: {
          suggested: matchedLocale,
          language: matchedLanguage,
          currency: countryData.currency,
          dateFormat: countryData.dateFormat,
          numberFormat: countryData.numberFormat,
        },
        preferences: {
          preferredLanguages,
          defaultLocale: countryData.defaultLocale,
          supportedLanguages: countryData.languages,
        },
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Get geo-based content
router.get(
  '/content',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query.tenantId as string;
    const contentId = req.query.contentId as string;
    const country = (req.query.country as string) ||
                    (req.headers['cloudfront-viewer-country'] as string) ||
                    'US';

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    // Get geo-specific content
    const result = await docClient.send(
      new QueryCommand({
        TableName: GEO_TABLE,
        KeyConditionExpression: 'pk = :pk AND begins_with(sk, :skPrefix)',
        FilterExpression: 'country = :country OR country = :global',
        ExpressionAttributeValues: {
          ':pk': `TENANT#${tenantId}`,
          ':skPrefix': contentId ? `CONTENT#${contentId}` : 'CONTENT#',
          ':country': country.toUpperCase(),
          ':global': '*', // Global fallback
        },
      })
    );

    const items = result.Items || [];
    const now = new Date().toISOString();

    // Filter by date range and sort by priority
    const activeContent = items
      .filter(item => {
        if (item.startDate && item.startDate > now) return false;
        if (item.endDate && item.endDate < now) return false;
        return true;
      })
      .sort((a, b) => {
        // Country-specific takes priority over global
        if (a.country !== b.country) {
          return a.country === '*' ? 1 : -1;
        }
        return (b.priority as number) - (a.priority as number);
      });

    // Get best match per contentId
    const contentMap = new Map<string, unknown>();
    for (const item of activeContent) {
      if (!contentMap.has(item.contentId as string)) {
        contentMap.set(item.contentId as string, item);
      }
    }

    res.json({
      success: true,
      data: Array.from(contentMap.values()),
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
        country: country.toUpperCase(),
      },
    });
  })
);

// Create geo-based content
router.post(
  '/content',
  asyncHandler(async (req: Request, res: Response) => {
    const data = geoContentSchema.parse(req.body);
    const now = new Date().toISOString();

    const item = {
      pk: `TENANT#${data.tenantId}`,
      sk: `CONTENT#${data.contentId}#COUNTRY#${data.country.toUpperCase()}`,
      ...data,
      country: data.country.toUpperCase(),
      createdAt: now,
      updatedAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: GEO_TABLE,
        Item: item,
      })
    );

    logger.info('Geo content created', {
      tenantId: data.tenantId,
      contentId: data.contentId,
      country: data.country,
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

// Get country info
router.get(
  '/countries',
  asyncHandler(async (req: Request, res: Response) => {
    const region = req.query.region as string;

    let countries = Object.values(COUNTRY_DATA);

    if (region) {
      countries = countries.filter(c => c.region === region);
    }

    res.json({
      success: true,
      data: countries,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Get specific country info
router.get(
  '/countries/:code',
  asyncHandler(async (req: Request, res: Response) => {
    const code = req.params.code ?? '';
    const country = COUNTRY_DATA[code.toUpperCase()];

    if (!country) {
      res.status(404).json({
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Country not found',
        },
      });
      return;
    }

    res.json({
      success: true,
      data: country,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Helper function to parse Accept-Language header
function parseAcceptLanguage(header: string | undefined): string[] {
  if (!header) return ['en'];

  return header
    .split(',')
    .map(lang => {
      const parts = lang.trim().split(';'); const code = parts[0] ?? ''; const qPart = parts[1];
      const q = qPart ? parseFloat(qPart.split('=')[1] ?? '1') : 1;
      return { code: code.trim(), q };
    })
    .sort((a, b) => b.q - a.q)
    .map(item => item.code);
}

export const geoRoutes = router;
