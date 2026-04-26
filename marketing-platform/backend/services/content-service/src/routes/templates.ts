/**
 * Content Templates Routes
 * Reusable content templates and snippets
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '../utils/logger';

const router = Router();

// Validation schemas
const createTemplateSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  type: z.enum(['article', 'email', 'social_post', 'landing_page', 'snippet']),
  content: z.string().min(1),
  variables: z.array(z.object({
    name: z.string(),
    type: z.enum(['text', 'number', 'date', 'image', 'list']),
    required: z.boolean().default(true),
    default_value: z.unknown().optional(),
  })).optional(),
  category: z.string().optional(),
  tags: z.array(z.string()).optional(),
});

const renderTemplateSchema = z.object({
  template_id: z.string(),
  variables: z.record(z.unknown()),
});

// POST /api/v1/content/templates - Create template
router.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validated = createTemplateSchema.parse(req.body);
    const templateId = uuidv4();

    logger.info({ requestId: req.requestId, action: 'create_template', templateId });

    const template = {
      id: templateId,
      ...validated,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    await saveTemplate(template);

    res.status(201).json({
      request_id: req.requestId,
      status: 'success',
      data: template,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/content/templates - List templates
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { type, category, page = '1', limit = '20' } = req.query;

    logger.info({ requestId: req.requestId, action: 'list_templates' });

    const templates = await getTemplates({
      type: type as string,
      category: category as string,
      page: parseInt(page as string, 10),
      limit: parseInt(limit as string, 10),
    });

    res.json({
      request_id: req.requestId,
      status: 'success',
      data: templates,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/content/templates/:templateId - Get template
router.get('/:templateId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { templateId } = req.params;

    logger.info({ requestId: req.requestId, action: 'get_template', templateId });

    const template = await getTemplateById(templateId);

    res.json({
      request_id: req.requestId,
      status: 'success',
      data: template,
    });
  } catch (error) {
    next(error);
  }
});

// PUT /api/v1/content/templates/:templateId - Update template
router.put('/:templateId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { templateId } = req.params;
    const updates = createTemplateSchema.partial().parse(req.body);

    logger.info({ requestId: req.requestId, action: 'update_template', templateId });

    const template = await updateTemplate(templateId, updates);

    res.json({
      request_id: req.requestId,
      status: 'success',
      data: template,
    });
  } catch (error) {
    next(error);
  }
});

// DELETE /api/v1/content/templates/:templateId - Delete template
router.delete('/:templateId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { templateId } = req.params;

    logger.info({ requestId: req.requestId, action: 'delete_template', templateId });

    await deleteTemplate(templateId);

    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/content/templates/render - Render template with variables
router.post('/render', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validated = renderTemplateSchema.parse(req.body);

    logger.info({ requestId: req.requestId, action: 'render_template', templateId: validated.template_id });

    const rendered = await renderTemplate(validated.template_id, validated.variables);

    res.json({
      request_id: req.requestId,
      status: 'success',
      data: rendered,
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/content/templates/:templateId/duplicate - Duplicate template
router.post('/:templateId/duplicate', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { templateId } = req.params;
    const { name } = req.body;

    logger.info({ requestId: req.requestId, action: 'duplicate_template', templateId });

    const newTemplate = await duplicateTemplate(templateId, name);

    res.status(201).json({
      request_id: req.requestId,
      status: 'success',
      data: newTemplate,
    });
  } catch (error) {
    next(error);
  }
});

// Helper functions
async function saveTemplate(template: Record<string, unknown>) {
  logger.info({ templateId: template.id, action: 'saved' });
  return template;
}

async function getTemplates(params: Record<string, unknown>) {
  return {
    items: [],
    pagination: { page: params.page, limit: params.limit, total: 0 },
  };
}

async function getTemplateById(templateId: string) {
  return {
    id: templateId,
    name: 'Sample Template',
    type: 'article',
    content: 'Hello {{name}}!',
    variables: [{ name: 'name', type: 'text', required: true }],
  };
}

async function updateTemplate(templateId: string, updates: Record<string, unknown>) {
  return { id: templateId, ...updates, updated_at: new Date().toISOString() };
}

async function deleteTemplate(templateId: string) {
  logger.info({ templateId, action: 'deleted' });
}

async function renderTemplate(templateId: string, variables: Record<string, unknown>) {
  const template = await getTemplateById(templateId);
  let rendered = template.content;

  for (const [key, value] of Object.entries(variables)) {
    rendered = rendered.replace(new RegExp(`{{${key}}}`, 'g'), String(value));
  }

  return {
    template_id: templateId,
    rendered_content: rendered,
    variables_used: Object.keys(variables),
  };
}

async function duplicateTemplate(templateId: string, newName?: string) {
  const original = await getTemplateById(templateId);
  return {
    ...original,
    id: uuidv4(),
    name: newName || `${original.name} (Copy)`,
    created_at: new Date().toISOString(),
  };
}

export { router as templatesRoutes };
