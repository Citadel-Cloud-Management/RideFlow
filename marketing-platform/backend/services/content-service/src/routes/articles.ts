/**
 * Articles & Blog Content Routes
 * CRUD operations for content pieces
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '../utils/logger';
import { AppError } from '../middleware/errorHandler';

const router = Router();

// Validation schemas
const createArticleSchema = z.object({
  title: z.string().min(1).max(200),
  slug: z.string().min(1).max(200).optional(),
  content: z.string().min(1),
  excerpt: z.string().max(500).optional(),
  author_id: z.string(),
  category: z.string().optional(),
  tags: z.array(z.string()).max(20).optional(),
  featured_image: z.string().url().optional(),
  status: z.enum(['draft', 'scheduled', 'published', 'archived']).default('draft'),
  publish_at: z.string().optional(),
  seo: z.object({
    meta_title: z.string().max(70).optional(),
    meta_description: z.string().max(160).optional(),
    focus_keyword: z.string().optional(),
  }).optional(),
});

const updateArticleSchema = createArticleSchema.partial();

// POST /api/v1/content/articles - Create article
router.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validated = createArticleSchema.parse(req.body);
    const articleId = uuidv4();

    logger.info({ requestId: req.requestId, action: 'create_article', articleId });

    const slug = validated.slug || generateSlug(validated.title);
    const readingTime = calculateReadingTime(validated.content);

    const article = {
      id: articleId,
      ...validated,
      slug,
      reading_time: readingTime,
      word_count: validated.content.split(/\s+/).length,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    // Save to DynamoDB in production
    await saveArticle(article);

    res.status(201).json({
      request_id: req.requestId,
      status: 'success',
      data: article,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/content/articles - List articles
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { status, category, author_id, page = '1', limit = '20' } = req.query;

    logger.info({ requestId: req.requestId, action: 'list_articles' });

    const articles = await getArticles({
      status: status as string,
      category: category as string,
      author_id: author_id as string,
      page: parseInt(page as string, 10),
      limit: parseInt(limit as string, 10),
    });

    res.json({
      request_id: req.requestId,
      status: 'success',
      data: articles,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/content/articles/:articleId - Get article
router.get('/:articleId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { articleId } = req.params;

    logger.info({ requestId: req.requestId, action: 'get_article', articleId });

    const article = await getArticleById(articleId);

    if (!article) {
      throw new AppError(404, 'Article not found');
    }

    res.json({
      request_id: req.requestId,
      status: 'success',
      data: article,
    });
  } catch (error) {
    next(error);
  }
});

// PUT /api/v1/content/articles/:articleId - Update article
router.put('/:articleId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { articleId } = req.params;
    const validated = updateArticleSchema.parse(req.body);

    logger.info({ requestId: req.requestId, action: 'update_article', articleId });

    const article = await updateArticle(articleId, validated);

    res.json({
      request_id: req.requestId,
      status: 'success',
      data: article,
    });
  } catch (error) {
    next(error);
  }
});

// DELETE /api/v1/content/articles/:articleId - Delete article
router.delete('/:articleId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { articleId } = req.params;

    logger.info({ requestId: req.requestId, action: 'delete_article', articleId });

    await deleteArticle(articleId);

    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/content/articles/:articleId/publish - Publish article
router.post('/:articleId/publish', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { articleId } = req.params;

    logger.info({ requestId: req.requestId, action: 'publish_article', articleId });

    const article = await publishArticle(articleId);

    res.json({
      request_id: req.requestId,
      status: 'success',
      data: article,
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/content/articles/:articleId/versions - Create version
router.post('/:articleId/versions', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { articleId } = req.params;

    logger.info({ requestId: req.requestId, action: 'create_version', articleId });

    const version = await createArticleVersion(articleId);

    res.status(201).json({
      request_id: req.requestId,
      status: 'success',
      data: version,
    });
  } catch (error) {
    next(error);
  }
});

// Helper functions
function generateSlug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function calculateReadingTime(content: string): number {
  const wordsPerMinute = 200;
  const words = content.split(/\s+/).length;
  return Math.ceil(words / wordsPerMinute);
}

async function saveArticle(article: Record<string, unknown>) {
  logger.info({ articleId: article.id, action: 'saved' });
  return article;
}

async function getArticles(params: Record<string, unknown>) {
  return {
    items: [],
    pagination: { page: params.page, limit: params.limit, total: 0 },
  };
}

async function getArticleById(articleId: string) {
  return { id: articleId, title: 'Sample', content: '', status: 'draft' };
}

async function updateArticle(articleId: string, data: Record<string, unknown>) {
  return { id: articleId, ...data, updated_at: new Date().toISOString() };
}

async function deleteArticle(articleId: string) {
  logger.info({ articleId, action: 'deleted' });
}

async function publishArticle(articleId: string) {
  return { id: articleId, status: 'published', published_at: new Date().toISOString() };
}

async function createArticleVersion(articleId: string) {
  return { article_id: articleId, version_id: uuidv4(), created_at: new Date().toISOString() };
}

export { router as articlesRoutes };
