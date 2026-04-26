import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,

  QueryCommand,
  DeleteCommand,

} from '@aws-sdk/lib-dynamodb';
import { TranslateClient, TranslateTextCommand } from '@aws-sdk/client-translate';
import { logger } from '../utils/logger';
import { asyncHandler, NotFoundError, ValidationError } from '../middleware/errorHandler';

const router = Router();

const dynamoClient = new DynamoDBClient({
  region: process.env.AWS_REGION || 'us-east-1',
});
const docClient = DynamoDBDocumentClient.from(dynamoClient);
const translateClient = new TranslateClient({ region: process.env.AWS_REGION || 'us-east-1' });

const I18N_TABLE = process.env.I18N_TABLE || 'localization-i18n';

// Supported languages and locales
const SUPPORTED_LANGUAGES = [
  { code: 'en', name: 'English', nativeName: 'English' },
  { code: 'es', name: 'Spanish', nativeName: 'Español' },
  { code: 'fr', name: 'French', nativeName: 'Français' },
  { code: 'de', name: 'German', nativeName: 'Deutsch' },
  { code: 'it', name: 'Italian', nativeName: 'Italiano' },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語' },
  { code: 'ko', name: 'Korean', nativeName: '한국어' },
  { code: 'zh', name: 'Chinese', nativeName: '中文' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
  { code: 'ru', name: 'Russian', nativeName: 'Русский' },
  { code: 'nl', name: 'Dutch', nativeName: 'Nederlands' },
  { code: 'pl', name: 'Polish', nativeName: 'Polski' },
  { code: 'tr', name: 'Turkish', nativeName: 'Türkçe' },
  { code: 'th', name: 'Thai', nativeName: 'ไทย' },
  { code: 'vi', name: 'Vietnamese', nativeName: 'Tiếng Việt' },
  { code: 'id', name: 'Indonesian', nativeName: 'Bahasa Indonesia' },
];

const SUPPORTED_LOCALES = [
  { code: 'en-US', language: 'en', country: 'US', name: 'English (United States)' },
  { code: 'en-GB', language: 'en', country: 'GB', name: 'English (United Kingdom)' },
  { code: 'en-AU', language: 'en', country: 'AU', name: 'English (Australia)' },
  { code: 'en-CA', language: 'en', country: 'CA', name: 'English (Canada)' },
  { code: 'es-ES', language: 'es', country: 'ES', name: 'Spanish (Spain)' },
  { code: 'es-MX', language: 'es', country: 'MX', name: 'Spanish (Mexico)' },
  { code: 'es-AR', language: 'es', country: 'AR', name: 'Spanish (Argentina)' },
  { code: 'fr-FR', language: 'fr', country: 'FR', name: 'French (France)' },
  { code: 'fr-CA', language: 'fr', country: 'CA', name: 'French (Canada)' },
  { code: 'de-DE', language: 'de', country: 'DE', name: 'German (Germany)' },
  { code: 'de-AT', language: 'de', country: 'AT', name: 'German (Austria)' },
  { code: 'de-CH', language: 'de', country: 'CH', name: 'German (Switzerland)' },
  { code: 'it-IT', language: 'it', country: 'IT', name: 'Italian (Italy)' },
  { code: 'pt-BR', language: 'pt', country: 'BR', name: 'Portuguese (Brazil)' },
  { code: 'pt-PT', language: 'pt', country: 'PT', name: 'Portuguese (Portugal)' },
  { code: 'ja-JP', language: 'ja', country: 'JP', name: 'Japanese (Japan)' },
  { code: 'ko-KR', language: 'ko', country: 'KR', name: 'Korean (South Korea)' },
  { code: 'zh-CN', language: 'zh', country: 'CN', name: 'Chinese (Simplified, China)' },
  { code: 'zh-TW', language: 'zh', country: 'TW', name: 'Chinese (Traditional, Taiwan)' },
  { code: 'ar-SA', language: 'ar', country: 'SA', name: 'Arabic (Saudi Arabia)' },
  { code: 'ar-AE', language: 'ar', country: 'AE', name: 'Arabic (UAE)' },
  { code: 'hi-IN', language: 'hi', country: 'IN', name: 'Hindi (India)' },
  { code: 'ru-RU', language: 'ru', country: 'RU', name: 'Russian (Russia)' },
  { code: 'nl-NL', language: 'nl', country: 'NL', name: 'Dutch (Netherlands)' },
  { code: 'pl-PL', language: 'pl', country: 'PL', name: 'Polish (Poland)' },
  { code: 'tr-TR', language: 'tr', country: 'TR', name: 'Turkish (Turkey)' },
  { code: 'th-TH', language: 'th', country: 'TH', name: 'Thai (Thailand)' },
  { code: 'vi-VN', language: 'vi', country: 'VN', name: 'Vietnamese (Vietnam)' },
  { code: 'id-ID', language: 'id', country: 'ID', name: 'Indonesian (Indonesia)' },
];

// Schemas
const createStringSchema = z.object({
  tenantId: z.string().min(1),
  key: z.string().min(1).max(255),
  namespace: z.string().default('default'),
  locale: z.string().min(2),
  value: z.string(),
  description: z.string().optional(),
  context: z.string().optional(),
  tags: z.array(z.string()).optional(),
  pluralForms: z.object({
    zero: z.string().optional(),
    one: z.string().optional(),
    two: z.string().optional(),
    few: z.string().optional(),
    many: z.string().optional(),
    other: z.string().optional(),
  }).optional(),
  metadata: z.record(z.unknown()).optional(),
});


const translateRequestSchema = z.object({
  tenantId: z.string().min(1),
  sourceLocale: z.string().min(2),
  targetLocales: z.array(z.string().min(2)),
  keys: z.array(z.string()).optional(),
  namespace: z.string().optional(),
  autoApprove: z.boolean().default(false),
});

// Get supported languages
router.get(
  '/languages',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query.tenantId as string;

    // Can be extended to support tenant-specific language configurations
    let languages = SUPPORTED_LANGUAGES;

    if (tenantId) {
      // Check for tenant-specific language config
      const configResult = await docClient.send(
        new GetCommand({
          TableName: I18N_TABLE,
          Key: {
            pk: `TENANT#${tenantId}`,
            sk: 'CONFIG#languages',
          },
        })
      );

      if (configResult.Item?.enabledLanguages) {
        const enabledCodes = configResult.Item.enabledLanguages as string[];
        languages = SUPPORTED_LANGUAGES.filter(l => enabledCodes.includes(l.code));
      }
    }

    res.json({
      success: true,
      data: languages,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Get supported locales
router.get(
  '/locales',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query.tenantId as string;
    const language = req.query.language as string;

    let locales = SUPPORTED_LOCALES;

    if (language) {
      locales = locales.filter(l => l.language === language);
    }

    if (tenantId) {
      // Check for tenant-specific locale config
      const configResult = await docClient.send(
        new GetCommand({
          TableName: I18N_TABLE,
          Key: {
            pk: `TENANT#${tenantId}`,
            sk: 'CONFIG#locales',
          },
        })
      );

      if (configResult.Item?.enabledLocales) {
        const enabledCodes = configResult.Item.enabledLocales as string[];
        locales = locales.filter(l => enabledCodes.includes(l.code));
      }
    }

    res.json({
      success: true,
      data: locales,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Get localized strings
router.get(
  '/strings',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query.tenantId as string;
    const locale = req.query.locale as string;
    const namespace = (req.query.namespace as string) || 'default';
    const keys = req.query.keys as string;

    if (!tenantId || !locale) {
      throw new ValidationError('tenantId and locale are required');
    }

    if (keys) {
      // Get specific keys
      const keyList = keys.split(',');
      const results: Record<string, string> = {};

      for (const key of keyList) {
        const result = await docClient.send(
          new GetCommand({
            TableName: I18N_TABLE,
            Key: {
              pk: `TENANT#${tenantId}#LOCALE#${locale}`,
              sk: `STRING#${namespace}#${key}`,
            },
          })
        );

        if (result.Item) {
          results[key] = result.Item.value as string;
        }
      }

      res.json({
        success: true,
        data: results,
        meta: {
          requestId: req.headers['x-request-id'],
          timestamp: new Date().toISOString(),
          locale,
          namespace,
        },
      });
      return;
    }

    // Get all strings for namespace
    const result = await docClient.send(
      new QueryCommand({
        TableName: I18N_TABLE,
        KeyConditionExpression: 'pk = :pk AND begins_with(sk, :skPrefix)',
        ExpressionAttributeValues: {
          ':pk': `TENANT#${tenantId}#LOCALE#${locale}`,
          ':skPrefix': `STRING#${namespace}#`,
        },
      })
    );

    const strings = (result.Items || []).reduce((acc, item) => {
      acc[item.key as string] = item.value as string;
      return acc;
    }, {} as Record<string, string>);

    res.json({
      success: true,
      data: strings,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
        locale,
        namespace,
        count: Object.keys(strings).length,
      },
    });
  })
);

// Get string by key
router.get(
  '/strings/:key',
  asyncHandler(async (req: Request, res: Response) => {
    const { key } = req.params;
    const tenantId = req.query.tenantId as string;
    const locale = req.query.locale as string;
    const namespace = (req.query.namespace as string) || 'default';

    if (!tenantId || !locale) {
      throw new ValidationError('tenantId and locale are required');
    }

    const result = await docClient.send(
      new GetCommand({
        TableName: I18N_TABLE,
        Key: {
          pk: `TENANT#${tenantId}#LOCALE#${locale}`,
          sk: `STRING#${namespace}#${key}`,
        },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('String');
    }

    res.json({
      success: true,
      data: result.Item,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Create or update string
router.put(
  '/strings/:key',
  asyncHandler(async (req: Request, res: Response) => {
    const { key } = req.params;
    const data = createStringSchema.parse({ ...req.body, key });
    const now = new Date().toISOString();

    const stringItem = {
      pk: `TENANT#${data.tenantId}#LOCALE#${data.locale}`,
      sk: `STRING#${data.namespace}#${key}`,
      gsi1pk: `TENANT#${data.tenantId}`,
      gsi1sk: `KEY#${key}#LOCALE#${data.locale}`,
      ...data,
      createdAt: now,
      updatedAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: I18N_TABLE,
        Item: stringItem,
      })
    );

    logger.info('String created/updated', {
      key,
      tenantId: data.tenantId,
      locale: data.locale,
      namespace: data.namespace,
    });

    res.json({
      success: true,
      data: stringItem,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// Delete string
router.delete(
  '/strings/:key',
  asyncHandler(async (req: Request, res: Response) => {
    const { key } = req.params;
    const tenantId = req.query.tenantId as string;
    const locale = req.query.locale as string;
    const namespace = (req.query.namespace as string) || 'default';

    if (!tenantId || !locale) {
      throw new ValidationError('tenantId and locale are required');
    }

    await docClient.send(
      new DeleteCommand({
        TableName: I18N_TABLE,
        Key: {
          pk: `TENANT#${tenantId}#LOCALE#${locale}`,
          sk: `STRING#${namespace}#${key}`,
        },
        ConditionExpression: 'attribute_exists(pk)',
      })
    );

    logger.info('String deleted', { key, tenantId, locale, namespace });

    res.json({
      success: true,
      data: { deleted: true, key },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Request translation
router.post(
  '/translate-request',
  asyncHandler(async (req: Request, res: Response) => {
    const data = translateRequestSchema.parse(req.body);
    const requestId = uuidv4();
    const now = new Date().toISOString();

    // Get source strings
    const params: Record<string, unknown> = {
      TableName: I18N_TABLE,
      KeyConditionExpression: 'pk = :pk',
      ExpressionAttributeValues: {
        ':pk': `TENANT#${data.tenantId}#LOCALE#${data.sourceLocale}`,
      },
    };

    if (data.namespace) {
      params.KeyConditionExpression += ' AND begins_with(sk, :skPrefix)';
      (params.ExpressionAttributeValues as Record<string, unknown>)[':skPrefix'] = `STRING#${data.namespace}#`;
    } else {
      params.KeyConditionExpression += ' AND begins_with(sk, :skPrefix)';
      (params.ExpressionAttributeValues as Record<string, unknown>)[':skPrefix'] = 'STRING#';
    }

    const sourceResult = await docClient.send(new QueryCommand(params as never));
    let sourceStrings = sourceResult.Items || [];

    // Filter by keys if specified
    if (data.keys && data.keys.length > 0) {
      sourceStrings = sourceStrings.filter(s => data.keys!.includes(s.key as string));
    }

    // Create translation tasks for each target locale
    const translationTasks: Array<{
      key: string;
      sourceText: string;
      targetLocale: string;
      status: string;
      translatedText?: string;
    }> = [];

    for (const targetLocale of data.targetLocales) {
      const targetLang = targetLocale.split('-')[0];

      for (const source of sourceStrings) {
        try {
          // Use AWS Translate
          const translateResponse = await translateClient.send(
            new TranslateTextCommand({
              Text: source.value as string,
              SourceLanguageCode: data.sourceLocale.split('-')[0],
              TargetLanguageCode: targetLang,
            })
          );

          const task = {
            key: source.key as string,
            sourceText: source.value as string,
            targetLocale,
            status: data.autoApprove ? 'approved' : 'pending_review',
            translatedText: translateResponse.TranslatedText,
          };

          translationTasks.push(task);

          // If auto-approve, save the translation
          if (data.autoApprove && translateResponse.TranslatedText) {
            await docClient.send(
              new PutCommand({
                TableName: I18N_TABLE,
                Item: {
                  pk: `TENANT#${data.tenantId}#LOCALE#${targetLocale}`,
                  sk: `STRING#${source.namespace}#${source.key}`,
                  gsi1pk: `TENANT#${data.tenantId}`,
                  gsi1sk: `KEY#${source.key}#LOCALE#${targetLocale}`,
                  tenantId: data.tenantId,
                  key: source.key,
                  namespace: source.namespace,
                  locale: targetLocale,
                  value: translateResponse.TranslatedText,
                  sourceLocale: data.sourceLocale,
                  translatedBy: 'aws-translate',
                  createdAt: now,
                  updatedAt: now,
                },
              })
            );
          }
        } catch (error) {
          logger.error('Translation failed', {
            key: source.key,
            targetLocale,
            error,
          });

          translationTasks.push({
            key: source.key as string,
            sourceText: source.value as string,
            targetLocale,
            status: 'failed',
          });
        }
      }
    }

    // Store translation request
    await docClient.send(
      new PutCommand({
        TableName: I18N_TABLE,
        Item: {
          pk: `TENANT#${data.tenantId}`,
          sk: `TRANSLATE_REQUEST#${requestId}`,
          requestId,
          tenantId: data.tenantId,
          sourceLocale: data.sourceLocale,
          targetLocales: data.targetLocales,
          namespace: data.namespace,
          autoApprove: data.autoApprove,
          totalStrings: sourceStrings.length,
          totalTasks: translationTasks.length,
          completedTasks: translationTasks.filter(t => t.status !== 'failed').length,
          failedTasks: translationTasks.filter(t => t.status === 'failed').length,
          status: 'completed',
          createdAt: now,
        },
      })
    );

    logger.info('Translation request completed', {
      requestId,
      tenantId: data.tenantId,
      sourceLocale: data.sourceLocale,
      targetLocales: data.targetLocales,
      totalTasks: translationTasks.length,
    });

    res.status(201).json({
      success: true,
      data: {
        requestId,
        sourceLocale: data.sourceLocale,
        targetLocales: data.targetLocales,
        totalStrings: sourceStrings.length,
        tasks: translationTasks,
        status: 'completed',
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// Get all translations for a key across locales
router.get(
  '/strings/:key/translations',
  asyncHandler(async (req: Request, res: Response) => {
    const { key } = req.params;
    const tenantId = req.query.tenantId as string;
    const namespace = (req.query.namespace as string) || 'default';

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const result = await docClient.send(
      new QueryCommand({
        TableName: I18N_TABLE,
        IndexName: 'gsi1',
        KeyConditionExpression: 'gsi1pk = :gsi1pk AND begins_with(gsi1sk, :keyPrefix)',
        ExpressionAttributeValues: {
          ':gsi1pk': `TENANT#${tenantId}`,
          ':keyPrefix': `KEY#${key}#LOCALE#`,
        },
      })
    );

    const translations = (result.Items || [])
      .filter(item => item.namespace === namespace)
      .map(item => ({
        locale: item.locale,
        value: item.value,
        updatedAt: item.updatedAt,
        translatedBy: item.translatedBy,
      }));

    res.json({
      success: true,
      data: {
        key,
        namespace,
        translations,
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

export const i18nRoutes = router;
