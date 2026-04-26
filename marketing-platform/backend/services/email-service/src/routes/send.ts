import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import {
  SESv2Client,
  SendEmailCommand,
  SendBulkEmailCommand,
  GetAccountCommand,
} from '@aws-sdk/client-sesv2';
import { SQSClient, SendMessageCommand, SendMessageBatchCommand } from '@aws-sdk/client-sqs';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  UpdateCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
import Handlebars from 'handlebars';
import { convert } from 'html-to-text';
import logger from '../utils/logger';
import { asyncHandler, NotFoundError, ValidationError, EmailServiceError, RateLimitError } from '../middleware/errorHandler';

const router = Router();

const sesClient = new SESv2Client({ region: process.env.AWS_REGION || 'us-east-1' });
const sqsClient = new SQSClient({ region: process.env.AWS_REGION || 'us-east-1' });
const dynamoClient = new DynamoDBClient({ region: process.env.AWS_REGION || 'us-east-1' });
const docClient = DynamoDBDocumentClient.from(dynamoClient);

const EMAIL_LOGS_TABLE = process.env.EMAIL_LOGS_TABLE || 'email-logs';
const TEMPLATES_TABLE = process.env.TEMPLATES_TABLE || 'email-templates';
const SUBSCRIBERS_TABLE = process.env.SUBSCRIBERS_TABLE || 'email-subscribers';
const CAMPAIGNS_TABLE = process.env.CAMPAIGNS_TABLE || 'email-campaigns';
const EMAIL_QUEUE_URL = process.env.EMAIL_QUEUE_URL || '';
const CONFIGURATION_SET = process.env.SES_CONFIGURATION_SET || 'email-tracking';
const MAX_SEND_RATE = parseInt(process.env.MAX_SEND_RATE || '50');

const EmailRecipient = z.object({
  email: z.string().email(),
  name: z.string().optional(),
  variables: z.record(z.unknown()).optional(),
});

const SendSingleEmailSchema = z.object({
  to: z.array(EmailRecipient).min(1).max(50),
  cc: z.array(EmailRecipient).max(50).optional(),
  bcc: z.array(EmailRecipient).max(50).optional(),
  from: z.object({
    email: z.string().email(),
    name: z.string().optional(),
  }),
  replyTo: z.string().email().optional(),
  subject: z.string().min(1).max(998),
  htmlContent: z.string().optional(),
  textContent: z.string().optional(),
  templateId: z.string().uuid().optional(),
  variables: z.record(z.unknown()).optional(),
  tags: z.array(z.string()).optional(),
  trackOpens: z.boolean().default(true),
  trackClicks: z.boolean().default(true),
  headers: z.record(z.string()).optional(),
  attachments: z
    .array(
      z.object({
        filename: z.string(),
        content: z.string(),
        contentType: z.string(),
      })
    )
    .optional(),
  scheduledAt: z.string().datetime().optional(),
  metadata: z.record(z.string()).optional(),
});

const SendBulkEmailSchema = z.object({
  listId: z.string().uuid().optional(),
  segmentId: z.string().uuid().optional(),
  recipients: z.array(EmailRecipient).max(10000).optional(),
  from: z.object({
    email: z.string().email(),
    name: z.string().optional(),
  }),
  replyTo: z.string().email().optional(),
  subject: z.string().min(1).max(998),
  templateId: z.string().uuid(),
  defaultVariables: z.record(z.unknown()).optional(),
  tags: z.array(z.string()).optional(),
  trackOpens: z.boolean().default(true),
  trackClicks: z.boolean().default(true),
  campaignId: z.string().uuid().optional(),
  batchSize: z.number().min(1).max(500).default(50),
  throttlePerSecond: z.number().min(1).max(100).default(50),
  metadata: z.record(z.string()).optional(),
});

const SendTransactionalEmailSchema = z.object({
  to: EmailRecipient,
  from: z.object({
    email: z.string().email(),
    name: z.string().optional(),
  }),
  templateId: z.string().uuid(),
  variables: z.record(z.unknown()).optional(),
  replyTo: z.string().email().optional(),
  priority: z.enum(['high', 'normal', 'low']).default('normal'),
  metadata: z.record(z.string()).optional(),
});

interface EmailLog {
  id: string;
  organizationId: string;
  messageId: string;
  campaignId?: string;
  templateId?: string;
  recipient: string;
  recipientName?: string;
  from: string;
  subject: string;
  status: 'queued' | 'sent' | 'delivered' | 'opened' | 'clicked' | 'bounced' | 'complained' | 'failed';
  type: 'single' | 'bulk' | 'transactional';
  metadata?: Record<string, string>;
  sentAt?: string;
  deliveredAt?: string;
  openedAt?: string;
  clickedAt?: string;
  bouncedAt?: string;
  bounceType?: string;
  bounceSubType?: string;
  complainedAt?: string;
  failedAt?: string;
  failureReason?: string;
  createdAt: string;
  updatedAt: string;
}

function formatEmailAddress(email: string, name?: string): string {
  return name ? `${name} <${email}>` : email;
}

async function getTemplate(templateId: string, organizationId: string) {
  const result = await docClient.send(
    new GetCommand({
      TableName: TEMPLATES_TABLE,
      Key: { id: templateId, organizationId },
    })
  );

  if (!result.Item) {
    throw new NotFoundError('Template');
  }

  return result.Item;
}

async function renderTemplate(
  template: { subject: string; htmlContent: string; textContent?: string },
  variables: Record<string, unknown>
) {
  const subjectTemplate = Handlebars.compile(template.subject);
  const htmlTemplate = Handlebars.compile(template.htmlContent);
  const textTemplate = template.textContent ? Handlebars.compile(template.textContent) : null;

  return {
    subject: subjectTemplate(variables),
    html: htmlTemplate(variables),
    text: textTemplate ? textTemplate(variables) : convert(htmlTemplate(variables), { wordwrap: 80 }),
  };
}

async function logEmail(log: EmailLog) {
  await docClient.send(
    new PutCommand({
      TableName: EMAIL_LOGS_TABLE,
      Item: log,
    })
  );
}

async function updateCampaignStats(campaignId: string, organizationId: string, stat: string, increment: number = 1) {
  await docClient.send(
    new UpdateCommand({
      TableName: CAMPAIGNS_TABLE,
      Key: { id: campaignId, organizationId },
      UpdateExpression: `SET #stats.#stat = #stats.#stat + :inc, #updatedAt = :updatedAt`,
      ExpressionAttributeNames: {
        '#stats': 'stats',
        '#stat': stat,
        '#updatedAt': 'updatedAt',
      },
      ExpressionAttributeValues: {
        ':inc': increment,
        ':updatedAt': new Date().toISOString(),
      },
    })
  );
}

// POST /send/single - Send single email
router.post(
  '/single',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const validatedData = SendSingleEmailSchema.parse(req.body);

    if (!validatedData.htmlContent && !validatedData.textContent && !validatedData.templateId) {
      throw new ValidationError('Either htmlContent, textContent, or templateId must be provided');
    }

    let subject = validatedData.subject;
    let htmlContent = validatedData.htmlContent || '';
    let textContent = validatedData.textContent || '';

    if (validatedData.templateId) {
      const template = await getTemplate(validatedData.templateId, organizationId);
      const rendered = await renderTemplate(template as { subject: string; htmlContent: string; textContent?: string }, validatedData.variables || {});
      subject = rendered.subject;
      htmlContent = rendered.html;
      textContent = rendered.text;
    }

    if (validatedData.scheduledAt) {
      const scheduledDate = new Date(validatedData.scheduledAt);
      if (scheduledDate <= new Date()) {
        throw new ValidationError('Scheduled time must be in the future');
      }

      if (EMAIL_QUEUE_URL) {
        const messageId = uuidv4();
        await sqsClient.send(
          new SendMessageCommand({
            QueueUrl: EMAIL_QUEUE_URL,
            MessageBody: JSON.stringify({
              type: 'SEND_SINGLE_EMAIL',
              ...validatedData,
              renderedSubject: subject,
              renderedHtml: htmlContent,
              renderedText: textContent,
              organizationId,
              messageId,
            }),
            DelaySeconds: Math.min(Math.floor((scheduledDate.getTime() - Date.now()) / 1000), 900),
          })
        );

        const now = new Date().toISOString();
        for (const recipient of validatedData.to) {
          await logEmail({
            id: uuidv4(),
            organizationId,
            messageId,
            templateId: validatedData.templateId,
            recipient: recipient.email,
            recipientName: recipient.name,
            from: validatedData.from.email,
            subject,
            status: 'queued',
            type: 'single',
            metadata: validatedData.metadata,
            createdAt: now,
            updatedAt: now,
          });
        }

        logger.info('Email scheduled', { messageId, scheduledAt: validatedData.scheduledAt, organizationId });

        return res.json({
          success: true,
          data: {
            messageId,
            status: 'scheduled',
            scheduledAt: validatedData.scheduledAt,
          },
        });
      }
    }

    try {
      const toAddresses = validatedData.to.map((r) => formatEmailAddress(r.email, r.name));
      const ccAddresses = validatedData.cc?.map((r) => formatEmailAddress(r.email, r.name));
      const bccAddresses = validatedData.bcc?.map((r) => formatEmailAddress(r.email, r.name));

      const command = new SendEmailCommand({
        FromEmailAddress: formatEmailAddress(validatedData.from.email, validatedData.from.name),
        Destination: {
          ToAddresses: toAddresses,
          CcAddresses: ccAddresses,
          BccAddresses: bccAddresses,
        },
        ReplyToAddresses: validatedData.replyTo ? [validatedData.replyTo] : undefined,
        Content: {
          Simple: {
            Subject: { Data: subject, Charset: 'UTF-8' },
            Body: {
              Html: htmlContent ? { Data: htmlContent, Charset: 'UTF-8' } : undefined,
              Text: textContent ? { Data: textContent, Charset: 'UTF-8' } : undefined,
            },
          },
        },
        ConfigurationSetName: CONFIGURATION_SET,
        EmailTags: validatedData.tags?.map((tag) => ({ Name: 'tag', Value: tag })),
      });

      const response = await sesClient.send(command);
      const messageId = response.MessageId || uuidv4();

      const now = new Date().toISOString();
      for (const recipient of validatedData.to) {
        await logEmail({
          id: uuidv4(),
          organizationId,
          messageId,
          templateId: validatedData.templateId,
          recipient: recipient.email,
          recipientName: recipient.name,
          from: validatedData.from.email,
          subject,
          status: 'sent',
          type: 'single',
          metadata: validatedData.metadata,
          sentAt: now,
          createdAt: now,
          updatedAt: now,
        });
      }

      logger.info('Single email sent', { messageId, recipients: validatedData.to.length, organizationId });

      res.json({
        success: true,
        data: {
          messageId,
          status: 'sent',
          recipients: validatedData.to.length,
        },
      });
    } catch (error) {
      logger.error('Failed to send email', { error, organizationId });
      throw new EmailServiceError(
        `Failed to send email: ${error instanceof Error ? error.message : 'Unknown error'}`,
        error instanceof Error ? error : undefined
      );
    }
    return;
  })
);

// POST /send/bulk - Send bulk emails
router.post(
  '/bulk',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const validatedData = SendBulkEmailSchema.parse(req.body);

    if (!validatedData.listId && !validatedData.segmentId && !validatedData.recipients) {
      throw new ValidationError('Either listId, segmentId, or recipients must be provided');
    }

    const template = await getTemplate(validatedData.templateId, organizationId);

    let recipients: Array<{ email: string; name?: string; variables?: Record<string, unknown> }> = [];

    if (validatedData.recipients) {
      recipients = validatedData.recipients;
    } else if (validatedData.listId) {
      const subscribersResult = await docClient.send(
        new QueryCommand({
          TableName: SUBSCRIBERS_TABLE,
          IndexName: 'listId-createdAt-index',
          KeyConditionExpression: 'listId = :listId',
          FilterExpression: '#status = :status',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: {
            ':listId': validatedData.listId,
            ':status': 'subscribed',
          },
        })
      );

      recipients = (subscribersResult.Items || []).map((s) => ({
        email: s.email,
        name: s.firstName ? `${s.firstName} ${s.lastName || ''}`.trim() : undefined,
        variables: {
          firstName: s.firstName,
          lastName: s.lastName,
          ...s.customFields,
        },
      }));
    }

    if (recipients.length === 0) {
      throw new ValidationError('No recipients found');
    }

    if (recipients.length > MAX_SEND_RATE * 60) {
      throw new RateLimitError(`Maximum ${MAX_SEND_RATE * 60} recipients allowed per bulk send`);
    }

    const bulkJobId = uuidv4();
    const now = new Date().toISOString();

    if (EMAIL_QUEUE_URL) {
      const batches: typeof recipients[] = [];
      for (let i = 0; i < recipients.length; i += validatedData.batchSize) {
        batches.push(recipients.slice(i, i + validatedData.batchSize));
      }

      for (let i = 0; i < batches.length; i++) {
        const batch = batches[i];
        const messages = batch.map((recipient, index) => ({
          Id: `${i}-${index}`,
          MessageBody: JSON.stringify({
            type: 'SEND_BULK_EMAIL_BATCH',
            bulkJobId,
            batchIndex: i,
            recipient,
            from: validatedData.from,
            replyTo: validatedData.replyTo,
            templateId: validatedData.templateId,
            defaultVariables: validatedData.defaultVariables,
            trackOpens: validatedData.trackOpens,
            trackClicks: validatedData.trackClicks,
            campaignId: validatedData.campaignId,
            organizationId,
          }),
          DelaySeconds: Math.floor(i / validatedData.throttlePerSecond),
        }));

        const batchMessages = [];
        for (let j = 0; j < messages.length; j += 10) {
          batchMessages.push(messages.slice(j, j + 10));
        }

        for (const msgBatch of batchMessages) {
          await sqsClient.send(
            new SendMessageBatchCommand({
              QueueUrl: EMAIL_QUEUE_URL,
              Entries: msgBatch,
            })
          );
        }
      }

      if (validatedData.campaignId) {
        await updateCampaignStats(validatedData.campaignId, organizationId, 'totalRecipients', recipients.length);
      }

      logger.info('Bulk email job queued', {
        bulkJobId,
        totalRecipients: recipients.length,
        batches: batches.length,
        organizationId,
      });

      return res.json({
        success: true,
        data: {
          bulkJobId,
          status: 'queued',
          totalRecipients: recipients.length,
          estimatedCompletionTime: new Date(
            Date.now() + (recipients.length / validatedData.throttlePerSecond) * 1000
          ).toISOString(),
        },
      });
    }

    const results = {
      sent: 0,
      failed: 0,
      errors: [] as { email: string; error: string }[],
    };

    const defaultVars = {
      ...validatedData.defaultVariables,
      unsubscribeUrl: '{{unsubscribeUrl}}',
      viewInBrowserUrl: '{{viewInBrowserUrl}}',
      currentYear: new Date().getFullYear(),
    };

    for (let i = 0; i < recipients.length; i += validatedData.batchSize) {
      const batch = recipients.slice(i, i + validatedData.batchSize);

      const bulkEntries = await Promise.all(
        batch.map(async (recipient) => {
          const vars = { ...defaultVars, ...recipient.variables };
          // Render template for each recipient (used for replacement data)
          await renderTemplate(template as { subject: string; htmlContent: string; textContent?: string }, vars);

          return {
            Destination: {
              ToAddresses: [formatEmailAddress(recipient.email, recipient.name)],
            },
            ReplacementEmailContent: {
              ReplacementTemplate: {
                ReplacementTemplateData: JSON.stringify(vars),
              },
            },
          };
        })
      );

      try {
        const rendered = await renderTemplate(template as { subject: string; htmlContent: string; textContent?: string }, defaultVars);

        const command = new SendBulkEmailCommand({
          FromEmailAddress: formatEmailAddress(validatedData.from.email, validatedData.from.name),
          ReplyToAddresses: validatedData.replyTo ? [validatedData.replyTo] : undefined,
          DefaultContent: {
            Template: {
              TemplateData: JSON.stringify(defaultVars),
              TemplateContent: {
                Subject: rendered.subject,
                Html: rendered.html,
                Text: rendered.text,
              },
            },
          },
          BulkEmailEntries: bulkEntries,
          ConfigurationSetName: CONFIGURATION_SET,
        });

        const response = await sesClient.send(command);

        for (let j = 0; j < batch.length; j++) {
          const recipient = batch[j];
          const result = response.BulkEmailEntryResults?.[j];

          if (result?.Status === 'SUCCESS') {
            results.sent++;
            await logEmail({
              id: uuidv4(),
              organizationId,
              messageId: result.MessageId || uuidv4(),
              campaignId: validatedData.campaignId,
              templateId: validatedData.templateId,
              recipient: recipient.email,
              recipientName: recipient.name,
              from: validatedData.from.email,
              subject: template.subject,
              status: 'sent',
              type: 'bulk',
              metadata: validatedData.metadata,
              sentAt: now,
              createdAt: now,
              updatedAt: now,
            });
          } else {
            results.failed++;
            const errorInfo = result?.Error as { Message?: string } | undefined;
            results.errors.push({
              email: recipient.email,
              error: errorInfo?.Message || 'Unknown error',
            });
          }
        }
      } catch (error) {
        for (const recipient of batch) {
          results.failed++;
          results.errors.push({
            email: recipient.email,
            error: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      }

      if (i + validatedData.batchSize < recipients.length) {
        await new Promise((resolve) => setTimeout(resolve, 1000 / validatedData.throttlePerSecond));
      }
    }

    if (validatedData.campaignId) {
      await updateCampaignStats(validatedData.campaignId, organizationId, 'sent', results.sent);
      await updateCampaignStats(validatedData.campaignId, organizationId, 'totalRecipients', recipients.length);
    }

    logger.info('Bulk email completed', { bulkJobId, results, organizationId });

    res.json({
      success: true,
      data: {
        bulkJobId,
        status: 'completed',
        ...results,
      },
    });
    return;
  })
);

// POST /send/transactional - Send transactional email
router.post(
  '/transactional',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const validatedData = SendTransactionalEmailSchema.parse(req.body);

    const template = await getTemplate(validatedData.templateId, organizationId);

    const variables = {
      ...validatedData.variables,
      recipient: {
        email: validatedData.to.email,
        name: validatedData.to.name,
      },
      currentYear: new Date().getFullYear(),
    };

    const rendered = await renderTemplate(template as { subject: string; htmlContent: string; textContent?: string }, variables);

    if (validatedData.priority === 'high' || !EMAIL_QUEUE_URL) {
      try {
        const command = new SendEmailCommand({
          FromEmailAddress: formatEmailAddress(validatedData.from.email, validatedData.from.name),
          Destination: {
            ToAddresses: [formatEmailAddress(validatedData.to.email, validatedData.to.name)],
          },
          ReplyToAddresses: validatedData.replyTo ? [validatedData.replyTo] : undefined,
          Content: {
            Simple: {
              Subject: { Data: rendered.subject, Charset: 'UTF-8' },
              Body: {
                Html: { Data: rendered.html, Charset: 'UTF-8' },
                Text: { Data: rendered.text, Charset: 'UTF-8' },
              },
            },
          },
          ConfigurationSetName: CONFIGURATION_SET,
          EmailTags: [{ Name: 'type', Value: 'transactional' }],
        });

        const response = await sesClient.send(command);
        const messageId = response.MessageId || uuidv4();
        const now = new Date().toISOString();

        await logEmail({
          id: uuidv4(),
          organizationId,
          messageId,
          templateId: validatedData.templateId,
          recipient: validatedData.to.email,
          recipientName: validatedData.to.name,
          from: validatedData.from.email,
          subject: rendered.subject,
          status: 'sent',
          type: 'transactional',
          metadata: validatedData.metadata,
          sentAt: now,
          createdAt: now,
          updatedAt: now,
        });

        logger.info('Transactional email sent', { messageId, recipient: validatedData.to.email, organizationId });

        res.json({
          success: true,
          data: {
            messageId,
            status: 'sent',
          },
        });
      } catch (error) {
        logger.error('Failed to send transactional email', { error, organizationId });
        throw new EmailServiceError(
          `Failed to send transactional email: ${error instanceof Error ? error.message : 'Unknown error'}`,
          error instanceof Error ? error : undefined
        );
      }
    } else {
      const messageId = uuidv4();
      const now = new Date().toISOString();

      await sqsClient.send(
        new SendMessageCommand({
          QueueUrl: EMAIL_QUEUE_URL,
          MessageBody: JSON.stringify({
            type: 'SEND_TRANSACTIONAL_EMAIL',
            messageId,
            to: validatedData.to,
            from: validatedData.from,
            replyTo: validatedData.replyTo,
            templateId: validatedData.templateId,
            renderedSubject: rendered.subject,
            renderedHtml: rendered.html,
            renderedText: rendered.text,
            organizationId,
            metadata: validatedData.metadata,
          }),
        })
      );

      await logEmail({
        id: uuidv4(),
        organizationId,
        messageId,
        templateId: validatedData.templateId,
        recipient: validatedData.to.email,
        recipientName: validatedData.to.name,
        from: validatedData.from.email,
        subject: rendered.subject,
        status: 'queued',
        type: 'transactional',
        metadata: validatedData.metadata,
        createdAt: now,
        updatedAt: now,
      });

      logger.info('Transactional email queued', { messageId, recipient: validatedData.to.email, organizationId });

      res.json({
        success: true,
        data: {
          messageId,
          status: 'queued',
        },
      });
    }
  })
);

// POST /send/test - Send test email
router.post(
  '/test',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const { to, templateId, variables, from } = z
      .object({
        to: z.string().email(),
        templateId: z.string().uuid(),
        variables: z.record(z.unknown()).optional(),
        from: z.object({
          email: z.string().email(),
          name: z.string().optional(),
        }),
      })
      .parse(req.body);

    const template = await getTemplate(templateId, organizationId);

    const testVariables = {
      ...variables,
      recipient: {
        email: to,
        firstName: 'Test',
        lastName: 'User',
      },
      unsubscribeUrl: 'https://example.com/unsubscribe?token=test',
      viewInBrowserUrl: 'https://example.com/email/preview',
      currentYear: new Date().getFullYear(),
    };

    const rendered = await renderTemplate(template as { subject: string; htmlContent: string; textContent?: string }, testVariables);

    try {
      const command = new SendEmailCommand({
        FromEmailAddress: formatEmailAddress(from.email, from.name),
        Destination: {
          ToAddresses: [to],
        },
        Content: {
          Simple: {
            Subject: { Data: `[TEST] ${rendered.subject}`, Charset: 'UTF-8' },
            Body: {
              Html: { Data: rendered.html, Charset: 'UTF-8' },
              Text: { Data: rendered.text, Charset: 'UTF-8' },
            },
          },
        },
        ConfigurationSetName: CONFIGURATION_SET,
        EmailTags: [{ Name: 'type', Value: 'test' }],
      });

      const response = await sesClient.send(command);

      logger.info('Test email sent', { messageId: response.MessageId, to, organizationId });

      res.json({
        success: true,
        data: {
          messageId: response.MessageId,
          status: 'sent',
          preview: {
            subject: `[TEST] ${rendered.subject}`,
            htmlPreview: rendered.html.substring(0, 500) + '...',
          },
        },
      });
    } catch (error) {
      logger.error('Failed to send test email', { error, organizationId });
      throw new EmailServiceError(
        `Failed to send test email: ${error instanceof Error ? error.message : 'Unknown error'}`,
        error instanceof Error ? error : undefined
      );
    }
  })
);

// GET /send/status/:messageId - Get email delivery status
router.get(
  '/status/:messageId',
  asyncHandler(async (req: Request, res: Response) => {
    const { messageId } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const result = await docClient.send(
      new QueryCommand({
        TableName: EMAIL_LOGS_TABLE,
        IndexName: 'organizationId-messageId-index',
        KeyConditionExpression: 'organizationId = :orgId AND messageId = :messageId',
        ExpressionAttributeValues: {
          ':orgId': organizationId,
          ':messageId': messageId,
        },
      })
    );

    if (!result.Items || result.Items.length === 0) {
      throw new NotFoundError('Email');
    }

    res.json({
      success: true,
      data: result.Items[0],
    });
  })
);

// GET /send/quota - Get SES sending quota
router.get(
  '/quota',
  asyncHandler(async (_req: Request, res: Response) => {
    try {
      const command = new GetAccountCommand({});
      const response = await sesClient.send(command);

      res.json({
        success: true,
        data: {
          sendQuota: response.SendQuota,
          sendingEnabled: response.SendingEnabled,
          maxSendRate: MAX_SEND_RATE,
        },
      });
    } catch (error) {
      logger.warn('Failed to fetch SES quota', { error });
      res.json({
        success: true,
        data: {
          message: 'Quota information unavailable',
          maxSendRate: MAX_SEND_RATE,
        },
      });
    }
  })
);

export default router;
