import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  QueryCommand,
  QueryCommandInput,
  UpdateCommand,
  DeleteCommand,
} from '@aws-sdk/lib-dynamodb';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import Handlebars from 'handlebars';
import { convert } from 'html-to-text';
import juice from 'juice';
import logger from '../utils/logger';
import { asyncHandler, NotFoundError, ValidationError } from '../middleware/errorHandler';

const router = Router();

const dynamoClient = new DynamoDBClient({
  region: process.env.AWS_REGION || 'us-east-1',
});
const docClient = DynamoDBDocumentClient.from(dynamoClient);
const s3Client = new S3Client({ region: process.env.AWS_REGION || 'us-east-1' });

const TEMPLATES_TABLE = process.env.TEMPLATES_TABLE || 'email-templates';
const TEMPLATES_BUCKET = process.env.TEMPLATES_BUCKET || 'email-templates-bucket';

const TemplateCategory = z.enum([
  'marketing',
  'transactional',
  'newsletter',
  'announcement',
  'welcome',
  'notification',
  'promotional',
  'custom',
]);

const TemplateVariable = z.object({
  name: z.string(),
  type: z.enum(['string', 'number', 'boolean', 'date', 'url', 'image']),
  description: z.string().optional(),
  defaultValue: z.union([z.string(), z.number(), z.boolean()]).optional(),
  required: z.boolean().default(false),
});

const CreateTemplateSchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().max(1000).optional(),
  category: TemplateCategory,
  subject: z.string().min(1).max(998),
  htmlContent: z.string().min(1),
  textContent: z.string().optional(),
  variables: z.array(TemplateVariable).optional(),
  previewText: z.string().max(255).optional(),
  isPublic: z.boolean().default(false),
  tags: z.array(z.string()).optional(),
  metadata: z.record(z.string()).optional(),
});

const UpdateTemplateSchema = CreateTemplateSchema.partial();

const PreviewTemplateSchema = z.object({
  variables: z.record(z.unknown()).optional(),
  recipient: z
    .object({
      email: z.string().email(),
      firstName: z.string().optional(),
      lastName: z.string().optional(),
    })
    .optional(),
});

interface EmailTemplate {
  id: string;
  organizationId: string;
  name: string;
  description?: string;
  category: z.infer<typeof TemplateCategory>;
  subject: string;
  htmlContent: string;
  textContent?: string;
  variables?: z.infer<typeof TemplateVariable>[];
  previewText?: string;
  isPublic: boolean;
  tags?: string[];
  metadata?: Record<string, string>;
  version: number;
  usageCount: number;
  createdAt: string;
  updatedAt: string;
}

Handlebars.registerHelper('formatDate', function (date: string, format: string) {
  const d = new Date(date);
  const formats: Record<string, string> = {
    short: d.toLocaleDateString(),
    long: d.toLocaleDateString('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }),
    iso: d.toISOString(),
  };
  return formats[format] || d.toLocaleDateString();
});

Handlebars.registerHelper('formatCurrency', function (amount: number, currency: string = 'USD') {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
  }).format(amount);
});

Handlebars.registerHelper('uppercase', function (str: string) {
  return str?.toUpperCase();
});

Handlebars.registerHelper('lowercase', function (str: string) {
  return str?.toLowerCase();
});

Handlebars.registerHelper('capitalize', function (str: string) {
  return str?.charAt(0).toUpperCase() + str?.slice(1).toLowerCase();
});

Handlebars.registerHelper('ifEquals', function (
  this: unknown,
  arg1: unknown,
  arg2: unknown,
  options: Handlebars.HelperOptions
) {
  return arg1 === arg2 ? options.fn(this) : options.inverse(this);
});

// GET /templates - List all templates
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const category = req.query.category as string;
    const search = req.query.search as string;
    const limit = Math.min(parseInt(req.query.limit as string) || 20, 100);
    const cursor = req.query.cursor as string;

    logger.info('Listing templates', { organizationId, category, limit });

    const params: QueryCommandInput = {
      TableName: TEMPLATES_TABLE,
      IndexName: 'organizationId-createdAt-index',
      KeyConditionExpression: 'organizationId = :orgId',
      ExpressionAttributeValues: {
        ':orgId': organizationId,
      },
      Limit: limit,
      ScanIndexForward: false,
    };

    if (category) {
      params.FilterExpression = 'category = :category';
      params.ExpressionAttributeValues![':category'] = category;
    }

    if (cursor) {
      params.ExclusiveStartKey = JSON.parse(Buffer.from(cursor, 'base64').toString());
    }

    const result = await docClient.send(new QueryCommand(params));

    let templates = result.Items || [];

    if (search) {
      const searchLower = search.toLowerCase();
      templates = templates.filter(
        (t) =>
          t.name.toLowerCase().includes(searchLower) ||
          t.description?.toLowerCase().includes(searchLower) ||
          t.tags?.some((tag: string) => tag.toLowerCase().includes(searchLower))
      );
    }

    const nextCursor = result.LastEvaluatedKey
      ? Buffer.from(JSON.stringify(result.LastEvaluatedKey)).toString('base64')
      : null;

    res.json({
      success: true,
      data: {
        templates,
        pagination: {
          limit,
          nextCursor,
          hasMore: !!result.LastEvaluatedKey,
        },
      },
    });
  })
);

// GET /templates/:id - Get template by ID
router.get(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    logger.info('Getting template', { id, organizationId });

    const result = await docClient.send(
      new GetCommand({
        TableName: TEMPLATES_TABLE,
        Key: { id, organizationId },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('Template');
    }

    res.json({
      success: true,
      data: result.Item,
    });
  })
);

// POST /templates - Create new template
router.post(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const validatedData = CreateTemplateSchema.parse(req.body);

    const inlinedHtml = juice(validatedData.htmlContent);

    const textContent =
      validatedData.textContent ||
      convert(validatedData.htmlContent, {
        wordwrap: 80,
        selectors: [
          { selector: 'a', options: { hideLinkHrefIfSameAsText: true } },
          { selector: 'img', format: 'skip' },
        ],
      });

    const now = new Date().toISOString();
    const template: EmailTemplate = {
      id: uuidv4(),
      organizationId,
      ...validatedData,
      htmlContent: inlinedHtml,
      textContent,
      version: 1,
      usageCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    await s3Client.send(
      new PutObjectCommand({
        Bucket: TEMPLATES_BUCKET,
        Key: `${organizationId}/${template.id}/v1/template.html`,
        Body: inlinedHtml,
        ContentType: 'text/html',
      })
    );

    await docClient.send(
      new PutCommand({
        TableName: TEMPLATES_TABLE,
        Item: template,
        ConditionExpression: 'attribute_not_exists(id)',
      })
    );

    logger.info('Template created', { templateId: template.id, organizationId });

    res.status(201).json({
      success: true,
      data: template,
    });
  })
);

// PUT /templates/:id - Update template
router.put(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const validatedData = UpdateTemplateSchema.parse(req.body);

    const existing = await docClient.send(
      new GetCommand({
        TableName: TEMPLATES_TABLE,
        Key: { id, organizationId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('Template');
    }

    const updateExpressions: string[] = [
      '#updatedAt = :updatedAt',
      '#version = #version + :inc',
    ];
    const expressionAttributeNames: Record<string, string> = {
      '#updatedAt': 'updatedAt',
      '#version': 'version',
    };
    const expressionAttributeValues: Record<string, unknown> = {
      ':updatedAt': new Date().toISOString(),
      ':inc': 1,
    };

    if (validatedData.htmlContent) {
      validatedData.htmlContent = juice(validatedData.htmlContent);

      if (!validatedData.textContent) {
        validatedData.textContent = convert(validatedData.htmlContent, {
          wordwrap: 80,
        });
      }

      const newVersion = existing.Item.version + 1;
      await s3Client.send(
        new PutObjectCommand({
          Bucket: TEMPLATES_BUCKET,
          Key: `${organizationId}/${id}/v${newVersion}/template.html`,
          Body: validatedData.htmlContent,
          ContentType: 'text/html',
        })
      );
    }

    Object.entries(validatedData).forEach(([key, value]) => {
      if (value !== undefined) {
        updateExpressions.push(`#${key} = :${key}`);
        expressionAttributeNames[`#${key}`] = key;
        expressionAttributeValues[`:${key}`] = value;
      }
    });

    const result = await docClient.send(
      new UpdateCommand({
        TableName: TEMPLATES_TABLE,
        Key: { id, organizationId },
        UpdateExpression: `SET ${updateExpressions.join(', ')}`,
        ExpressionAttributeNames: expressionAttributeNames,
        ExpressionAttributeValues: expressionAttributeValues,
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('Template updated', { templateId: id, organizationId });

    res.json({
      success: true,
      data: result.Attributes,
    });
  })
);

// DELETE /templates/:id - Delete template
router.delete(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const existing = await docClient.send(
      new GetCommand({
        TableName: TEMPLATES_TABLE,
        Key: { id, organizationId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('Template');
    }

    await docClient.send(
      new DeleteCommand({
        TableName: TEMPLATES_TABLE,
        Key: { id, organizationId },
      })
    );

    logger.info('Template deleted', { templateId: id, organizationId });

    res.json({
      success: true,
      message: 'Template deleted successfully',
    });
  })
);

// POST /templates/:id/preview - Preview template with variables
router.post(
  '/:id/preview',
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const { variables, recipient } = PreviewTemplateSchema.parse(req.body);

    const result = await docClient.send(
      new GetCommand({
        TableName: TEMPLATES_TABLE,
        Key: { id, organizationId },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('Template');
    }

    const template = result.Item as EmailTemplate;

    const templateVars = {
      ...variables,
      recipient: recipient || {
        email: 'preview@example.com',
        firstName: 'Preview',
        lastName: 'User',
      },
      unsubscribeUrl: 'https://example.com/unsubscribe?token=preview',
      viewInBrowserUrl: 'https://example.com/email/preview',
      currentYear: new Date().getFullYear(),
    };

    try {
      const subjectTemplate = Handlebars.compile(template.subject);
      const htmlTemplate = Handlebars.compile(template.htmlContent);
      const textTemplate = template.textContent
        ? Handlebars.compile(template.textContent)
        : null;

      const renderedSubject = subjectTemplate(templateVars);
      const renderedHtml = htmlTemplate(templateVars);
      const renderedText = textTemplate ? textTemplate(templateVars) : null;

      logger.info('Template preview generated', { templateId: id, organizationId });

      res.json({
        success: true,
        data: {
          subject: renderedSubject,
          html: renderedHtml,
          text: renderedText,
          previewText: template.previewText,
        },
      });
    } catch (error) {
      throw new ValidationError(
        `Template rendering failed: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
    }
  })
);

// GET /templates/:id/variables - Get template variables
router.get(
  '/:id/variables',
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const result = await docClient.send(
      new GetCommand({
        TableName: TEMPLATES_TABLE,
        Key: { id, organizationId },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('Template');
    }

    const template = result.Item as EmailTemplate;

    const extractedVars = new Set<string>();
    const varRegex = /\{\{([^}]+)\}\}/g;
    let match;

    while ((match = varRegex.exec(template.htmlContent)) !== null) {
      const varName = match[1].trim().split(' ')[0];
      if (!varName.startsWith('#') && !varName.startsWith('/')) {
        extractedVars.add(varName);
      }
    }

    while ((match = varRegex.exec(template.subject)) !== null) {
      const varName = match[1].trim().split(' ')[0];
      if (!varName.startsWith('#') && !varName.startsWith('/')) {
        extractedVars.add(varName);
      }
    }

    const definedVars = template.variables || [];
    const allVars = Array.from(extractedVars).map((name) => {
      const defined = definedVars.find((v) => v.name === name);
      return (
        defined || {
          name,
          type: 'string',
          required: false,
        }
      );
    });

    res.json({
      success: true,
      data: {
        variables: allVars,
        extractedFromContent: Array.from(extractedVars),
        definedInTemplate: definedVars,
      },
    });
  })
);

// POST /templates/:id/duplicate - Duplicate template
router.post(
  '/:id/duplicate',
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const existing = await docClient.send(
      new GetCommand({
        TableName: TEMPLATES_TABLE,
        Key: { id, organizationId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('Template');
    }

    const now = new Date().toISOString();
    const newTemplate: EmailTemplate = {
      ...(existing.Item as EmailTemplate),
      id: uuidv4(),
      name: `${existing.Item.name} (Copy)`,
      version: 1,
      usageCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    await s3Client.send(
      new PutObjectCommand({
        Bucket: TEMPLATES_BUCKET,
        Key: `${organizationId}/${newTemplate.id}/v1/template.html`,
        Body: newTemplate.htmlContent,
        ContentType: 'text/html',
      })
    );

    await docClient.send(
      new PutCommand({
        TableName: TEMPLATES_TABLE,
        Item: newTemplate,
      })
    );

    logger.info('Template duplicated', {
      originalId: id,
      newId: newTemplate.id,
      organizationId,
    });

    res.status(201).json({
      success: true,
      data: newTemplate,
    });
  })
);

// GET /templates/:id/versions - Get template version history
router.get(
  '/:id/versions',
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const result = await docClient.send(
      new GetCommand({
        TableName: TEMPLATES_TABLE,
        Key: { id, organizationId },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('Template');
    }

    const template = result.Item as EmailTemplate;
    const versions = [];

    for (let v = 1; v <= template.version; v++) {
      versions.push({
        version: v,
        s3Key: `${organizationId}/${id}/v${v}/template.html`,
        isCurrent: v === template.version,
      });
    }

    res.json({
      success: true,
      data: {
        currentVersion: template.version,
        versions: versions.reverse(),
      },
    });
  })
);

// GET /templates/:id/versions/:version - Get specific template version
router.get(
  '/:id/versions/:version',
  asyncHandler(async (req: Request, res: Response) => {
    const { id, version } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const result = await docClient.send(
      new GetCommand({
        TableName: TEMPLATES_TABLE,
        Key: { id, organizationId },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('Template');
    }

    const versionNum = parseInt(version);
    if (versionNum < 1 || versionNum > result.Item.version) {
      throw new NotFoundError('Template version');
    }

    try {
      const s3Result = await s3Client.send(
        new GetObjectCommand({
          Bucket: TEMPLATES_BUCKET,
          Key: `${organizationId}/${id}/v${versionNum}/template.html`,
        })
      );

      const htmlContent = await s3Result.Body?.transformToString();

      res.json({
        success: true,
        data: {
          version: versionNum,
          htmlContent,
          isCurrent: versionNum === result.Item.version,
        },
      });
    } catch {
      throw new NotFoundError('Template version content');
    }
  })
);

// GET /templates/categories - Get available categories
router.get(
  '/meta/categories',
  asyncHandler(async (_req: Request, res: Response) => {
    const categories = TemplateCategory.options;

    res.json({
      success: true,
      data: {
        categories: categories.map((c) => ({
          value: c,
          label: c.charAt(0).toUpperCase() + c.slice(1),
        })),
      },
    });
  })
);

export default router;
