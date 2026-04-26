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

const PRICING_TABLE = process.env.PRICING_TABLE || 'localization-pricing';

// Currency data
const CURRENCIES: Record<string, {
  code: string;
  name: string;
  symbol: string;
  decimals: number;
  symbolPosition: 'before' | 'after';
}> = {
  USD: { code: 'USD', name: 'US Dollar', symbol: '$', decimals: 2, symbolPosition: 'before' },
  EUR: { code: 'EUR', name: 'Euro', symbol: '€', decimals: 2, symbolPosition: 'before' },
  GBP: { code: 'GBP', name: 'British Pound', symbol: '£', decimals: 2, symbolPosition: 'before' },
  JPY: { code: 'JPY', name: 'Japanese Yen', symbol: '¥', decimals: 0, symbolPosition: 'before' },
  CNY: { code: 'CNY', name: 'Chinese Yuan', symbol: '¥', decimals: 2, symbolPosition: 'before' },
  INR: { code: 'INR', name: 'Indian Rupee', symbol: '₹', decimals: 2, symbolPosition: 'before' },
  AUD: { code: 'AUD', name: 'Australian Dollar', symbol: 'A$', decimals: 2, symbolPosition: 'before' },
  CAD: { code: 'CAD', name: 'Canadian Dollar', symbol: 'CA$', decimals: 2, symbolPosition: 'before' },
  BRL: { code: 'BRL', name: 'Brazilian Real', symbol: 'R$', decimals: 2, symbolPosition: 'before' },
  MXN: { code: 'MXN', name: 'Mexican Peso', symbol: 'MX$', decimals: 2, symbolPosition: 'before' },
  KRW: { code: 'KRW', name: 'South Korean Won', symbol: '₩', decimals: 0, symbolPosition: 'before' },
  CHF: { code: 'CHF', name: 'Swiss Franc', symbol: 'CHF', decimals: 2, symbolPosition: 'before' },
  SEK: { code: 'SEK', name: 'Swedish Krona', symbol: 'kr', decimals: 2, symbolPosition: 'after' },
  NOK: { code: 'NOK', name: 'Norwegian Krone', symbol: 'kr', decimals: 2, symbolPosition: 'after' },
  DKK: { code: 'DKK', name: 'Danish Krone', symbol: 'kr', decimals: 2, symbolPosition: 'after' },
  SGD: { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$', decimals: 2, symbolPosition: 'before' },
  HKD: { code: 'HKD', name: 'Hong Kong Dollar', symbol: 'HK$', decimals: 2, symbolPosition: 'before' },
  NZD: { code: 'NZD', name: 'New Zealand Dollar', symbol: 'NZ$', decimals: 2, symbolPosition: 'before' },
  PLN: { code: 'PLN', name: 'Polish Zloty', symbol: 'zł', decimals: 2, symbolPosition: 'after' },
  RUB: { code: 'RUB', name: 'Russian Ruble', symbol: '₽', decimals: 2, symbolPosition: 'after' },
  TRY: { code: 'TRY', name: 'Turkish Lira', symbol: '₺', decimals: 2, symbolPosition: 'before' },
  AED: { code: 'AED', name: 'UAE Dirham', symbol: 'د.إ', decimals: 2, symbolPosition: 'before' },
  SAR: { code: 'SAR', name: 'Saudi Riyal', symbol: '﷼', decimals: 2, symbolPosition: 'before' },
  THB: { code: 'THB', name: 'Thai Baht', symbol: '฿', decimals: 2, symbolPosition: 'before' },
  IDR: { code: 'IDR', name: 'Indonesian Rupiah', symbol: 'Rp', decimals: 0, symbolPosition: 'before' },
  VND: { code: 'VND', name: 'Vietnamese Dong', symbol: '₫', decimals: 0, symbolPosition: 'after' },
};

// Exchange rates (in production, fetch from external API or AWS pricing data)
// These are relative to USD
const EXCHANGE_RATES: Record<string, number> = {
  USD: 1.0,
  EUR: 0.92,
  GBP: 0.79,
  JPY: 149.5,
  CNY: 7.24,
  INR: 83.12,
  AUD: 1.53,
  CAD: 1.36,
  BRL: 4.97,
  MXN: 17.15,
  KRW: 1328.5,
  CHF: 0.88,
  SEK: 10.42,
  NOK: 10.65,
  DKK: 6.87,
  SGD: 1.34,
  HKD: 7.82,
  NZD: 1.64,
  PLN: 3.98,
  RUB: 91.5,
  TRY: 32.15,
  AED: 3.67,
  SAR: 3.75,
  THB: 35.48,
  IDR: 15685,
  VND: 24515,
};

// Schemas
const localizedPricingSchema = z.object({
  tenantId: z.string().min(1),
  productId: z.string().min(1),
  country: z.string().length(2),
  currency: z.string().length(3),
  basePrice: z.number().min(0),
  discount: z.number().min(0).max(100).optional(),
  tax: z.object({
    rate: z.number().min(0).max(100),
    inclusive: z.boolean().default(false),
    name: z.string().optional(),
  }).optional(),
  displayPrice: z.number().optional(),
  validFrom: z.string().optional(),
  validTo: z.string().optional(),
  metadata: z.record(z.unknown()).optional(),
});

// Get localized pricing
router.get(
  '/localized',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query.tenantId as string;
    const productId = req.query.productId as string;
    const country = (req.query.country as string)?.toUpperCase();
    const currency = (req.query.currency as string)?.toUpperCase();

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    // Query for localized pricing
    const params: Record<string, unknown> = {
      TableName: PRICING_TABLE,
      KeyConditionExpression: 'pk = :pk',
      ExpressionAttributeValues: {
        ':pk': `TENANT#${tenantId}`,
      },
    };

    if (productId) {
      params.KeyConditionExpression += ' AND begins_with(sk, :skPrefix)';
      (params.ExpressionAttributeValues as Record<string, unknown>)[':skPrefix'] = `PRICING#${productId}`;
    } else {
      params.KeyConditionExpression += ' AND begins_with(sk, :skPrefix)';
      (params.ExpressionAttributeValues as Record<string, unknown>)[':skPrefix'] = 'PRICING#';
    }

    const filterExpressions: string[] = [];

    if (country) {
      filterExpressions.push('(country = :country OR country = :global)');
      (params.ExpressionAttributeValues as Record<string, unknown>)[':country'] = country;
      (params.ExpressionAttributeValues as Record<string, unknown>)[':global'] = '*';
    }

    if (filterExpressions.length > 0) {
      params.FilterExpression = filterExpressions.join(' AND ');
    }

    const result = await docClient.send(new QueryCommand(params as never));
    const now = new Date().toISOString();

    // Filter by validity dates and get best matches
    let items = (result.Items || []).filter(item => {
      if (item.validFrom && item.validFrom > now) return false;
      if (item.validTo && item.validTo < now) return false;
      return true;
    });

    // Group by productId and get best match (country-specific over global)
    const priceMap = new Map<string, Record<string, unknown>>();
    for (const item of items.sort((a, _b) => (a.country === '*' ? 1 : -1))) {
      const key = item.productId as string;
      if (!priceMap.has(key)) {
        priceMap.set(key, item);
      }
    }

    items = Array.from(priceMap.values());

    // Convert to requested currency if needed
    if (currency && currency !== 'USD') {
      items = items.map(item => {
        const originalCurrency = item.currency as string;
        if (originalCurrency !== currency) {
          const usdPrice = (item.basePrice as number) / (EXCHANGE_RATES[originalCurrency] || 1);
          const convertedPrice = usdPrice * (EXCHANGE_RATES[currency] || 1);

          return {
            ...item,
            originalCurrency,
            originalPrice: item.basePrice,
            currency,
            basePrice: roundToDecimals(convertedPrice, CURRENCIES[currency]?.decimals || 2),
            exchangeRate: EXCHANGE_RATES[currency],
          };
        }
        return item;
      });
    }

    // Add formatted prices
    items = items.map(item => ({
      ...item,
      formattedPrice: formatPrice(item.basePrice as number, item.currency as string),
      formattedDisplayPrice: item.displayPrice
        ? formatPrice(item.displayPrice as number, item.currency as string)
        : undefined,
    }));

    res.json({
      success: true,
      data: items,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
        country,
        currency: currency || 'original',
      },
    });
  })
);

// Set localized pricing
router.post(
  '/localized',
  asyncHandler(async (req: Request, res: Response) => {
    const data = localizedPricingSchema.parse(req.body);
    const now = new Date().toISOString();

    const item = {
      pk: `TENANT#${data.tenantId}`,
      sk: `PRICING#${data.productId}#COUNTRY#${data.country.toUpperCase()}`,
      gsi1pk: `PRODUCT#${data.productId}`,
      gsi1sk: `TENANT#${data.tenantId}#COUNTRY#${data.country.toUpperCase()}`,
      ...data,
      country: data.country.toUpperCase(),
      currency: data.currency.toUpperCase(),
      createdAt: now,
      updatedAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: PRICING_TABLE,
        Item: item,
      })
    );

    logger.info('Localized pricing set', {
      tenantId: data.tenantId,
      productId: data.productId,
      country: data.country,
      currency: data.currency,
    });

    res.status(201).json({
      success: true,
      data: {
        ...item,
        formattedPrice: formatPrice(data.basePrice, data.currency),
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// Get currency info
router.get(
  '/currency',
  asyncHandler(async (req: Request, res: Response) => {
    const from = (req.query.from as string)?.toUpperCase() || 'USD';
    const to = (req.query.to as string)?.toUpperCase();
    const amount = parseFloat(req.query.amount as string) || 1;

    if (!CURRENCIES[from]) {
      throw new ValidationError(`Unsupported currency: ${from}`);
    }

    if (to) {
      if (!CURRENCIES[to]) {
        throw new ValidationError(`Unsupported currency: ${to}`);
      }

      // Convert
      const usdAmount = amount / (EXCHANGE_RATES[from] || 1);
      const convertedAmount = usdAmount * (EXCHANGE_RATES[to] || 1);
      const finalAmount = roundToDecimals(convertedAmount, CURRENCIES[to].decimals);

      res.json({
        success: true,
        data: {
          from: {
            currency: CURRENCIES[from],
            amount,
            formatted: formatPrice(amount, from),
          },
          to: {
            currency: CURRENCIES[to],
            amount: finalAmount,
            formatted: formatPrice(finalAmount, to),
          },
          exchangeRate: (EXCHANGE_RATES[to] ?? 1) / (EXCHANGE_RATES[from] ?? 1),
          rateTimestamp: new Date().toISOString(), // In production, use actual rate timestamp
        },
        meta: {
          requestId: req.headers['x-request-id'],
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    // Return all currencies with conversion from base
    const conversions = Object.entries(CURRENCIES).map(([code, currency]) => {
      const usdAmount = amount / (EXCHANGE_RATES[from] || 1);
      const convertedAmount = usdAmount * (EXCHANGE_RATES[code] || 1);
      const finalAmount = roundToDecimals(convertedAmount, currency.decimals);

      return {
        currency,
        amount: finalAmount,
        formatted: formatPrice(finalAmount, code),
        exchangeRate: (EXCHANGE_RATES[code] ?? 1) / (EXCHANGE_RATES[from] ?? 1),
      };
    });

    res.json({
      success: true,
      data: {
        base: {
          currency: CURRENCIES[from],
          amount,
          formatted: formatPrice(amount, from),
        },
        conversions,
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Get all supported currencies
router.get(
  '/currencies',
  asyncHandler(async (_req: Request, res: Response) => {
    res.json({
      success: true,
      data: Object.values(CURRENCIES),
      meta: {
        requestId: _req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Get exchange rates
router.get(
  '/exchange-rates',
  asyncHandler(async (req: Request, res: Response) => {
    const base = (req.query.base as string)?.toUpperCase() || 'USD';

    if (!CURRENCIES[base]) {
      throw new ValidationError(`Unsupported currency: ${base}`);
    }

    const rates = Object.entries(EXCHANGE_RATES).reduce((acc, [code, rate]) => {
      acc[code] = rate / (EXCHANGE_RATES[base] ?? 1);
      return acc;
    }, {} as Record<string, number>);

    res.json({
      success: true,
      data: {
        base,
        rates,
        timestamp: new Date().toISOString(),
        source: 'internal', // In production, use actual rate source
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Helper functions
function roundToDecimals(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function formatPrice(amount: number, currencyCode: string): string {
  const currency = CURRENCIES[currencyCode];
  if (!currency) return `${amount} ${currencyCode}`;

  const formattedAmount = amount.toFixed(currency.decimals);

  if (currency.symbolPosition === 'before') {
    return `${currency.symbol}${formattedAmount}`;
  }
  return `${formattedAmount} ${currency.symbol}`;
}

export const pricingRoutes = router;
