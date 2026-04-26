import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  QueryCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { BedrockRuntimeClient, InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';
import { v4 as uuidv4 } from 'uuid';
import logger from '../utils/logger';

const router = Router();

const dynamoClient = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(dynamoClient);
const bedrockClient = new BedrockRuntimeClient({});
const TABLE_NAME = process.env.DYNAMODB_TABLE || 'ai-content-service-table';
const BEDROCK_MODEL_ID = process.env.BEDROCK_MODEL_ID || 'anthropic.claude-3-sonnet-20240229-v1:0';

// Schemas
const ContentGenerationSchema = z.object({
  tenantId: z.string(),
  type: z.enum([
    'email_subject',
    'email_body',
    'blog_post',
    'social_post',
    'landing_page',
    'ad_copy',
    'product_description',
    'seo_meta',
    'push_notification',
    'sms',
    'headline',
    'cta',
    'tagline',
  ]),
  context: z.object({
    topic: z.string(),
    targetAudience: z.string().optional(),
    tone: z.enum(['professional', 'casual', 'friendly', 'urgent', 'inspirational', 'humorous']).optional(),
    keywords: z.array(z.string()).optional(),
    brandVoice: z.string().optional(),
    product: z.string().optional(),
    callToAction: z.string().optional(),
    maxLength: z.number().optional(),
    platform: z.string().optional(),
    language: z.string().default('en'),
  }),
  variations: z.number().min(1).max(5).default(1),
  metadata: z.record(z.any()).optional(),
});

const ContentRefinementSchema = z.object({
  tenantId: z.string(),
  contentId: z.string(),
  instruction: z.string(),
  preserveIntent: z.boolean().default(true),
});

const ContentTemplateSchema = z.object({
  tenantId: z.string(),
  name: z.string(),
  type: z.string(),
  template: z.string(),
  variables: z.array(z.object({
    name: z.string(),
    description: z.string(),
    required: z.boolean().default(false),
  })),
  defaultContext: z.record(z.any()).optional(),
  enabled: z.boolean().default(true),
});

const ABTestContentSchema = z.object({
  tenantId: z.string(),
  type: z.string(),
  context: z.record(z.any()),
  variations: z.number().min(2).max(5).default(2),
  testName: z.string(),
});

// Error handler helper
const asyncHandler = (fn: Function) => (req: Request, res: Response, next: NextFunction) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

// Build prompt based on content type
const buildPrompt = (type: string, context: Record<string, any>): string => {
  const baseInstructions: Record<string, string> = {
    email_subject: `Write a compelling email subject line that:
- Grabs attention immediately
- Creates curiosity or urgency
- Is under 50 characters ideally
- Avoids spam trigger words`,

    email_body: `Write a professional email body that:
- Has a clear opening hook
- Delivers value to the reader
- Includes a clear call-to-action
- Uses short paragraphs and bullets where appropriate`,

    blog_post: `Write an engaging blog post that:
- Has an attention-grabbing introduction
- Uses clear headings and subheadings
- Provides valuable, actionable content
- Includes a strong conclusion with CTA`,

    social_post: `Write a social media post that:
- Is platform-appropriate in length and style
- Encourages engagement
- Uses relevant hashtags if appropriate
- Has a clear message or CTA`,

    landing_page: `Write landing page copy that:
- Has a powerful headline
- Clearly communicates the value proposition
- Addresses pain points and benefits
- Includes social proof elements
- Has compelling CTAs`,

    ad_copy: `Write advertising copy that:
- Grabs attention in the first line
- Highlights key benefits
- Creates urgency or desire
- Has a clear CTA
- Fits platform character limits`,

    product_description: `Write a product description that:
- Highlights key features and benefits
- Uses sensory language
- Addresses customer needs
- Includes relevant specifications`,

    seo_meta: `Write SEO meta content that:
- Title: 50-60 characters, keyword-rich
- Description: 150-160 characters, compelling
- Includes primary keywords naturally`,

    push_notification: `Write a push notification that:
- Is under 50 characters
- Creates urgency or value
- Has a clear action
- Is personal and direct`,

    sms: `Write an SMS message that:
- Is under 160 characters
- Is direct and actionable
- Includes opt-out if promotional
- Has clear branding`,

    headline: `Write a headline that:
- Is powerful and concise
- Creates curiosity or promise
- Uses strong action words
- Is memorable`,

    cta: `Write a call-to-action that:
- Uses action verbs
- Creates urgency or value
- Is specific and clear
- Motivates immediate action`,

    tagline: `Write a tagline that:
- Is memorable and concise
- Captures brand essence
- Differentiates from competitors
- Is easy to say and remember`,
  };

  let prompt = `You are an expert marketing copywriter. ${baseInstructions[type] || 'Write compelling marketing content.'}

Topic/Product: ${context.topic}
${context.targetAudience ? `Target Audience: ${context.targetAudience}` : ''}
${context.tone ? `Tone: ${context.tone}` : ''}
${context.keywords?.length ? `Keywords to include: ${context.keywords.join(', ')}` : ''}
${context.brandVoice ? `Brand Voice: ${context.brandVoice}` : ''}
${context.product ? `Product: ${context.product}` : ''}
${context.callToAction ? `Desired CTA: ${context.callToAction}` : ''}
${context.maxLength ? `Maximum Length: ${context.maxLength} characters` : ''}
${context.platform ? `Platform: ${context.platform}` : ''}
${context.language !== 'en' ? `Language: ${context.language}` : ''}

Generate the content now. Be creative, compelling, and on-brand.`;

  return prompt;
};

// Invoke Bedrock model
const generateWithBedrock = async (prompt: string): Promise<string> => {
  const body = JSON.stringify({
    anthropic_version: 'bedrock-2023-05-31',
    max_tokens: 2048,
    messages: [
      {
        role: 'user',
        content: prompt,
      },
    ],
  });

  const response = await bedrockClient.send(new InvokeModelCommand({
    modelId: BEDROCK_MODEL_ID,
    contentType: 'application/json',
    accept: 'application/json',
    body: new TextEncoder().encode(body),
  }));

  const result = JSON.parse(new TextDecoder().decode(response.body));
  return result.content[0].text;
};

// POST /ai/content/generate - Generate content
router.post('/generate', asyncHandler(async (req: Request, res: Response) => {
  const validation = ContentGenerationSchema.safeParse(req.body);
  if (!validation.success) {
    res.status(400).json({ error: 'Invalid request', details: validation.error.errors }); return;
  }

  const { tenantId, type, context, variations, metadata } = validation.data;
  const timestamp = new Date().toISOString();
  const generationId = uuidv4();

  const prompt = buildPrompt(type, context);
  const generatedContent: Array<{ id: string; content: string }> = [];

  // Generate requested variations
  for (let i = 0; i < variations; i++) {
    try {
      const variationPrompt = variations > 1
        ? `${prompt}\n\nThis is variation ${i + 1} of ${variations}. Make it distinct from other variations while staying on-brand.`
        : prompt;

      const content = await generateWithBedrock(variationPrompt);
      const contentId = uuidv4();

      generatedContent.push({
        id: contentId,
        content,
      });

      // Store each content piece
      await docClient.send(new PutCommand({
        TableName: TABLE_NAME,
        Item: {
          pk: `TENANT#${tenantId}#CONTENT#${contentId}`,
          sk: 'GENERATED',
          gsi1pk: `TENANT#${tenantId}#GENERATIONS`,
          gsi1sk: `${type}#${timestamp}`,
          contentId,
          generationId,
          tenantId,
          type,
          content,
          context,
          variationIndex: i,
          prompt,
          status: 'generated',
          metadata: metadata || {},
          createdAt: timestamp,
        },
      }));
    } catch (error) {
      logger.error('Content generation failed', { error, variation: i });
      throw error;
    }
  }

  // Store generation record
  await docClient.send(new PutCommand({
    TableName: TABLE_NAME,
    Item: {
      pk: `TENANT#${tenantId}#GENERATION#${generationId}`,
      sk: 'METADATA',
      generationId,
      tenantId,
      type,
      context,
      variationsCount: variations,
      contentIds: generatedContent.map(c => c.id),
      createdAt: timestamp,
    },
  }));

  logger.info('Content generated', { generationId, type, variations });

  res.status(201).json({
    generationId,
    type,
    variations: generatedContent,
    context,
    generatedAt: timestamp,
  });
}));

// POST /ai/content/refine - Refine existing content
router.post('/refine', asyncHandler(async (req: Request, res: Response) => {
  const validation = ContentRefinementSchema.safeParse(req.body);
  if (!validation.success) {
    res.status(400).json({ error: 'Invalid request', details: validation.error.errors }); return;
  }

  const { tenantId, contentId, instruction, preserveIntent } = validation.data;
  const timestamp = new Date().toISOString();

  // Get original content
  const result = await docClient.send(new GetCommand({
    TableName: TABLE_NAME,
    Key: {
      pk: `TENANT#${tenantId}#CONTENT#${contentId}`,
      sk: 'GENERATED',
    },
  }));

  if (!result.Item) {
    res.status(404).json({ error: 'Content not found' }); return;
  }

  const originalContent = result.Item.content;
  const originalContext = result.Item.context;

  const refinementPrompt = `You are refining existing marketing content.

Original Content:
${originalContent}

Original Context:
${JSON.stringify(originalContext, null, 2)}

Refinement Instruction: ${instruction}

${preserveIntent ? 'Important: Preserve the original intent and core message while making refinements.' : 'You may significantly change the content based on the instruction.'}

Provide the refined content:`;

  const refinedContent = await generateWithBedrock(refinementPrompt);
  const refinedId = uuidv4();

  // Store refined content
  await docClient.send(new PutCommand({
    TableName: TABLE_NAME,
    Item: {
      pk: `TENANT#${tenantId}#CONTENT#${refinedId}`,
      sk: 'GENERATED',
      gsi1pk: `TENANT#${tenantId}#GENERATIONS`,
      gsi1sk: `${result.Item.type}#${timestamp}`,
      contentId: refinedId,
      tenantId,
      type: result.Item.type,
      content: refinedContent,
      context: originalContext,
      parentContentId: contentId,
      refinementInstruction: instruction,
      status: 'refined',
      createdAt: timestamp,
    },
  }));

  logger.info('Content refined', { contentId, refinedId });

  res.json({
    originalId: contentId,
    refinedId,
    originalContent,
    refinedContent,
    instruction,
    refinedAt: timestamp,
  });
}));

// GET /ai/content/:contentId - Get generated content
router.get('/:contentId', asyncHandler(async (req: Request, res: Response) => {
  const { contentId } = req.params;
  const tenantId = req.query.tenantId as string;

  if (!tenantId) {
    res.status(400).json({ error: 'tenantId is required' }); return;
  }

  const result = await docClient.send(new GetCommand({
    TableName: TABLE_NAME,
    Key: {
      pk: `TENANT#${tenantId}#CONTENT#${contentId}`,
      sk: 'GENERATED',
    },
  }));

  if (!result.Item) {
    res.status(404).json({ error: 'Content not found' }); return;
  }

  res.json({
    contentId: result.Item.contentId,
    generationId: result.Item.generationId,
    type: result.Item.type,
    content: result.Item.content,
    context: result.Item.context,
    status: result.Item.status,
    parentContentId: result.Item.parentContentId,
    metadata: result.Item.metadata,
    createdAt: result.Item.createdAt,
  });
}));

// GET /ai/content - List generated content
router.get('/', asyncHandler(async (req: Request, res: Response) => {
  const tenantId = req.query.tenantId as string;
  const type = req.query.type as string;
  const limit = parseInt(req.query.limit as string) || 20;

  if (!tenantId) {
    res.status(400).json({ error: 'tenantId is required' }); return;
  }

  const keyCondition = type
    ? 'gsi1pk = :pk AND begins_with(gsi1sk, :sk)'
    : 'gsi1pk = :pk';

  const result = await docClient.send(new QueryCommand({
    TableName: TABLE_NAME,
    IndexName: 'gsi1',
    KeyConditionExpression: keyCondition,
    ExpressionAttributeValues: {
      ':pk': `TENANT#${tenantId}#GENERATIONS`,
      ...(type ? { ':sk': `${type}#` } : {}),
    },
    ScanIndexForward: false,
    Limit: limit,
  }));

  const content = (result.Items || []).map(item => ({
    contentId: item.contentId,
    type: item.type,
    content: item.content.substring(0, 200) + (item.content.length > 200 ? '...' : ''),
    status: item.status,
    createdAt: item.createdAt,
  }));

  res.json({
    tenantId,
    content,
    total: content.length,
  });
}));

// POST /ai/content/templates - Create content template
router.post('/templates', asyncHandler(async (req: Request, res: Response) => {
  const validation = ContentTemplateSchema.safeParse(req.body);
  if (!validation.success) {
    res.status(400).json({ error: 'Invalid request', details: validation.error.errors }); return;
  }

  const data = validation.data;
  const templateId = uuidv4();
  const timestamp = new Date().toISOString();

  await docClient.send(new PutCommand({
    TableName: TABLE_NAME,
    Item: {
      pk: `TENANT#${data.tenantId}#TEMPLATES`,
      sk: `TEMPLATE#${templateId}`,
      gsi1pk: `TENANT#${data.tenantId}#TEMPLATE_TYPE#${data.type}`,
      gsi1sk: data.name,
      templateId,
      tenantId: data.tenantId,
      name: data.name,
      type: data.type,
      template: data.template,
      variables: data.variables,
      defaultContext: data.defaultContext || {},
      enabled: data.enabled,
      usageCount: 0,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  }));

  logger.info('Content template created', { templateId, name: data.name });

  res.status(201).json({
    templateId,
    name: data.name,
    type: data.type,
    createdAt: timestamp,
  });
}));

// GET /ai/content/templates - List templates
router.get('/templates/list', asyncHandler(async (req: Request, res: Response) => {
  const tenantId = req.query.tenantId as string;
  const type = req.query.type as string;

  if (!tenantId) {
    res.status(400).json({ error: 'tenantId is required' }); return;
  }

  let result;
  if (type) {
    result = await docClient.send(new QueryCommand({
      TableName: TABLE_NAME,
      IndexName: 'gsi1',
      KeyConditionExpression: 'gsi1pk = :pk',
      ExpressionAttributeValues: {
        ':pk': `TENANT#${tenantId}#TEMPLATE_TYPE#${type}`,
      },
    }));
  } else {
    result = await docClient.send(new QueryCommand({
      TableName: TABLE_NAME,
      KeyConditionExpression: 'pk = :pk AND begins_with(sk, :sk)',
      ExpressionAttributeValues: {
        ':pk': `TENANT#${tenantId}#TEMPLATES`,
        ':sk': 'TEMPLATE#',
      },
    }));
  }

  const templates = (result.Items || []).map(item => ({
    templateId: item.templateId,
    name: item.name,
    type: item.type,
    variables: item.variables,
    enabled: item.enabled,
    usageCount: item.usageCount,
    createdAt: item.createdAt,
  }));

  res.json({
    tenantId,
    templates,
    total: templates.length,
  });
}));

// POST /ai/content/templates/:templateId/generate - Generate from template
router.post('/templates/:templateId/generate', asyncHandler(async (req: Request, res: Response) => {
  const { templateId } = req.params;
  const { tenantId, variables, variations = 1 } = req.body;

  if (!tenantId) {
    res.status(400).json({ error: 'tenantId is required' }); return;
  }

  // Get template
  const result = await docClient.send(new GetCommand({
    TableName: TABLE_NAME,
    Key: {
      pk: `TENANT#${tenantId}#TEMPLATES`,
      sk: `TEMPLATE#${templateId}`,
    },
  }));

  if (!result.Item) {
    res.status(404).json({ error: 'Template not found' }); return;
  }

  const template = result.Item;

  // Check required variables
  const missingVars = template.variables
    .filter((v: any) => v.required && !variables[v.name])
    .map((v: any) => v.name);

  if (missingVars.length > 0) {
    res.status(400).json({ error: 'Missing required variables', missing: missingVars }); return;
  }

  // Build prompt from template
  let prompt = template.template;
  for (const [key, value] of Object.entries(variables)) {
    prompt = prompt.replace(new RegExp(`{{${key}}}`, 'g'), String(value));
  }

  const timestamp = new Date().toISOString();
  const generationId = uuidv4();
  const generatedContent: Array<{ id: string; content: string }> = [];

  for (let i = 0; i < variations; i++) {
    const content = await generateWithBedrock(prompt);
    const contentId = uuidv4();

    generatedContent.push({ id: contentId, content });

    await docClient.send(new PutCommand({
      TableName: TABLE_NAME,
      Item: {
        pk: `TENANT#${tenantId}#CONTENT#${contentId}`,
        sk: 'GENERATED',
        gsi1pk: `TENANT#${tenantId}#GENERATIONS`,
        gsi1sk: `${template.type}#${timestamp}`,
        contentId,
        generationId,
        tenantId,
        type: template.type,
        content,
        templateId,
        variables,
        status: 'generated',
        createdAt: timestamp,
      },
    }));
  }

  // Update template usage count
  await docClient.send(new UpdateCommand({
    TableName: TABLE_NAME,
    Key: {
      pk: `TENANT#${tenantId}#TEMPLATES`,
      sk: `TEMPLATE#${templateId}`,
    },
    UpdateExpression: 'SET usageCount = usageCount + :inc',
    ExpressionAttributeValues: {
      ':inc': 1,
    },
  }));

  res.status(201).json({
    generationId,
    templateId,
    variations: generatedContent,
    generatedAt: timestamp,
  });
}));

// POST /ai/content/ab-test - Generate A/B test variations
router.post('/ab-test', asyncHandler(async (req: Request, res: Response) => {
  const validation = ABTestContentSchema.safeParse(req.body);
  if (!validation.success) {
    res.status(400).json({ error: 'Invalid request', details: validation.error.errors }); return;
  }

  const { tenantId, type, context, variations, testName } = validation.data;
  const timestamp = new Date().toISOString();
  const testId = uuidv4();

  const prompt = buildPrompt(type, context);
  const testVariations: Array<{ variantId: string; name: string; content: string }> = [];

  const variantNames = ['Control', 'Variant A', 'Variant B', 'Variant C', 'Variant D'];

  for (let i = 0; i < variations; i++) {
    const variantPrompt = i === 0
      ? prompt
      : `${prompt}\n\nCreate a distinctly different version. This is variant ${i + 1}, it should test a different approach while achieving the same goal.`;

    const content = await generateWithBedrock(variantPrompt);
    const variantId = uuidv4();

    testVariations.push({
      variantId,
      name: variantNames[i],
      content,
    });

    await docClient.send(new PutCommand({
      TableName: TABLE_NAME,
      Item: {
        pk: `TENANT#${tenantId}#AB_TEST#${testId}`,
        sk: `VARIANT#${variantId}`,
        variantId,
        testId,
        tenantId,
        name: variantNames[i],
        content,
        impressions: 0,
        clicks: 0,
        conversions: 0,
        createdAt: timestamp,
      },
    }));
  }

  // Store test metadata
  await docClient.send(new PutCommand({
    TableName: TABLE_NAME,
    Item: {
      pk: `TENANT#${tenantId}#AB_TEST#${testId}`,
      sk: 'METADATA',
      gsi1pk: `TENANT#${tenantId}#AB_TESTS`,
      gsi1sk: timestamp,
      testId,
      tenantId,
      testName,
      type,
      context,
      variationCount: variations,
      variantIds: testVariations.map(v => v.variantId),
      status: 'active',
      createdAt: timestamp,
    },
  }));

  logger.info('A/B test content created', { testId, variations });

  res.status(201).json({
    testId,
    testName,
    type,
    variations: testVariations,
    createdAt: timestamp,
  });
}));

// POST /ai/content/:contentId/feedback - Record content feedback
router.post('/:contentId/feedback', asyncHandler(async (req: Request, res: Response) => {
  const { contentId } = req.params;
  const { tenantId, rating, feedback, action } = req.body;

  if (!tenantId) {
    res.status(400).json({ error: 'tenantId is required' }); return;
  }

  const timestamp = new Date().toISOString();
  const feedbackId = uuidv4();

  await docClient.send(new PutCommand({
    TableName: TABLE_NAME,
    Item: {
      pk: `TENANT#${tenantId}#CONTENT#${contentId}`,
      sk: `FEEDBACK#${feedbackId}`,
      feedbackId,
      contentId,
      tenantId,
      rating,
      feedback,
      action, // used, edited, rejected
      createdAt: timestamp,
    },
  }));

  // Update content status
  await docClient.send(new UpdateCommand({
    TableName: TABLE_NAME,
    Key: {
      pk: `TENANT#${tenantId}#CONTENT#${contentId}`,
      sk: 'GENERATED',
    },
    UpdateExpression: 'SET #status = :status, lastFeedback = :feedback, updatedAt = :updated',
    ExpressionAttributeNames: {
      '#status': 'status',
    },
    ExpressionAttributeValues: {
      ':status': action || 'reviewed',
      ':feedback': { rating, feedback, action },
      ':updated': timestamp,
    },
  }));

  res.json({
    feedbackId,
    contentId,
    recorded: true,
    recordedAt: timestamp,
  });
}));

export const generationRoutes = router;
