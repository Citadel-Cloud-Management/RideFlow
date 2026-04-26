/**
 * Sitemap Generation & Management Routes
 * Dynamic sitemap generation for SEO optimization
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { SitemapStream, streamToPromise } from 'sitemap';
import { Readable } from 'stream';
import { logger } from '../utils/logger';
import { AppError } from '../middleware/errorHandler';

const router = Router();

// Validation schemas
const sitemapConfigSchema = z.object({
  domain: z.string().url(),
  paths: z.array(z.object({
    url: z.string(),
    changefreq: z.enum(['always', 'hourly', 'daily', 'weekly', 'monthly', 'yearly', 'never']).optional(),
    priority: z.number().min(0).max(1).optional(),
    lastmod: z.string().optional(),
  })).min(1).max(50000),
  default_changefreq: z.enum(['always', 'hourly', 'daily', 'weekly', 'monthly', 'yearly', 'never']).default('weekly'),
  default_priority: z.number().min(0).max(1).default(0.5),
});

const sitemapIndexSchema = z.object({
  domain: z.string().url(),
  sitemaps: z.array(z.object({
    url: z.string(),
    lastmod: z.string().optional(),
  })).min(1),
});

// POST /api/v1/seo/sitemap/generate - Generate sitemap XML
router.post('/generate', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validated = sitemapConfigSchema.parse(req.body);
    const requestId = req.requestId;

    logger.info({ requestId, action: 'generate_sitemap', domain: validated.domain, urlCount: validated.paths.length });

    const sitemapXml = await generateSitemap(validated);

    res.set('Content-Type', 'application/xml');
    res.send(sitemapXml);
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/seo/sitemap/index - Generate sitemap index
router.post('/index', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validated = sitemapIndexSchema.parse(req.body);
    const requestId = req.requestId;

    logger.info({ requestId, action: 'generate_sitemap_index', domain: validated.domain });

    const indexXml = generateSitemapIndex(validated);

    res.set('Content-Type', 'application/xml');
    res.send(indexXml);
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/seo/sitemap/:sitemapId - Get stored sitemap
router.get('/:sitemapId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { sitemapId } = req.params;

    logger.info({ requestId: req.requestId, action: 'get_sitemap', sitemapId });

    const sitemap = await getStoredSitemap(sitemapId);

    if (!sitemap) {
      throw new AppError(404, 'Sitemap not found');
    }

    res.set('Content-Type', 'application/xml');
    res.send(sitemap);
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/seo/sitemap/store - Store sitemap for hosting
router.post('/store', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validated = sitemapConfigSchema.parse(req.body);
    const requestId = req.requestId;
    const sitemapId = uuidv4();

    logger.info({ requestId, action: 'store_sitemap', sitemapId });

    const sitemapXml = await generateSitemap(validated);
    await storeSitemap(sitemapId, sitemapXml, validated.domain);

    res.status(201).json({
      request_id: requestId,
      status: 'success',
      data: {
        sitemap_id: sitemapId,
        url: `${validated.domain}/sitemap/${sitemapId}.xml`,
        url_count: validated.paths.length,
        created_at: new Date().toISOString(),
      },
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/seo/sitemap/validate - Validate sitemap URL
router.get('/validate', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { url } = req.query;

    if (!url || typeof url !== 'string') {
      throw new AppError(400, 'URL parameter is required');
    }

    logger.info({ requestId: req.requestId, action: 'validate_sitemap', url });

    const validation = await validateSitemapUrl(url);

    res.json({
      request_id: req.requestId,
      status: 'success',
      data: validation,
    });
  } catch (error) {
    next(error);
  }
});

// DELETE /api/v1/seo/sitemap/:sitemapId - Delete stored sitemap
router.delete('/:sitemapId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { sitemapId } = req.params;

    logger.info({ requestId: req.requestId, action: 'delete_sitemap', sitemapId });

    await deleteSitemap(sitemapId);

    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

// Helper functions
async function generateSitemap(config: z.infer<typeof sitemapConfigSchema>): Promise<string> {
  const links = config.paths.map(path => ({
    url: path.url,
    changefreq: path.changefreq || config.default_changefreq,
    priority: path.priority || config.default_priority,
    lastmod: path.lastmod,
  }));

  const stream = new SitemapStream({ hostname: config.domain });
  const data = await streamToPromise(Readable.from(links).pipe(stream));
  return data.toString();
}

function generateSitemapIndex(config: z.infer<typeof sitemapIndexSchema>): string {
  const sitemaps = config.sitemaps.map(s =>
    `<sitemap>
      <loc>${s.url}</loc>
      ${s.lastmod ? `<lastmod>${s.lastmod}</lastmod>` : ''}
    </sitemap>`
  ).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemaps}
</sitemapindex>`;
}

async function getStoredSitemap(sitemapId: string): Promise<string | null> {
  // S3 get in production
  logger.info({ sitemapId, action: 'retrieve' });
  return null;
}

async function storeSitemap(sitemapId: string, xml: string, domain: string): Promise<void> {
  // S3 put in production
  logger.info({ sitemapId, domain, size: xml.length });
}

async function validateSitemapUrl(url: string) {
  // Fetch and validate sitemap in production
  return {
    url,
    valid: true,
    url_count: 0,
    errors: [],
    warnings: [],
  };
}

async function deleteSitemap(sitemapId: string): Promise<void> {
  // S3 delete in production
  logger.info({ sitemapId, action: 'deleted' });
}

export { router as sitemapRoutes };
