/**
 * Web Crawl & Site Audit Routes
 * Site health analysis and technical SEO auditing
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '../utils/logger';
import { AppError } from '../middleware/errorHandler';

const router = Router();

// Validation schemas
const crawlRequestSchema = z.object({
  url: z.string().url(),
  max_pages: z.number().min(1).max(10000).default(100),
  max_depth: z.number().min(1).max(10).default(3),
  follow_external: z.boolean().default(false),
  check_robots: z.boolean().default(true),
  user_agent: z.string().optional(),
  crawl_delay: z.number().min(0).max(10).default(1),
  include_resources: z.boolean().default(true),
});

const auditRequestSchema = z.object({
  url: z.string().url(),
  checks: z.array(z.enum([
    'meta_tags',
    'headings',
    'images',
    'links',
    'performance',
    'mobile',
    'security',
    'structured_data',
    'accessibility',
  ])).default(['meta_tags', 'headings', 'images', 'links']),
});

// POST /api/v1/seo/crawl/start - Start a new crawl job
router.post('/start', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validated = crawlRequestSchema.parse(req.body);
    const requestId = req.requestId;
    const crawlId = uuidv4();

    logger.info({ requestId, action: 'start_crawl', crawlId, url: validated.url });

    // Queue crawl job to SQS
    await queueCrawlJob(crawlId, validated);

    res.status(202).json({
      request_id: requestId,
      status: 'accepted',
      data: {
        crawl_id: crawlId,
        url: validated.url,
        max_pages: validated.max_pages,
        max_depth: validated.max_depth,
        status: 'queued',
        created_at: new Date().toISOString(),
        estimated_completion: new Date(Date.now() + validated.max_pages * 1000).toISOString(),
      },
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/seo/crawl/:crawlId - Get crawl status and results
router.get('/:crawlId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { crawlId } = req.params;

    logger.info({ requestId: req.requestId, action: 'get_crawl', crawlId });

    const crawl = await getCrawlStatus(crawlId);

    if (!crawl) {
      throw new AppError(404, 'Crawl not found');
    }

    res.json({
      request_id: req.requestId,
      status: 'success',
      data: crawl,
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/seo/crawl/audit - Run site audit on single page
router.post('/audit', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validated = auditRequestSchema.parse(req.body);
    const requestId = req.requestId;

    logger.info({ requestId, action: 'audit_page', url: validated.url });

    const audit = await performPageAudit(validated);

    res.json({
      request_id: requestId,
      status: 'success',
      data: audit,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/seo/crawl/:crawlId/pages - Get crawled pages
router.get('/:crawlId/pages', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { crawlId } = req.params;
    const { page = '1', limit = '50', status } = req.query;

    logger.info({ requestId: req.requestId, action: 'get_crawled_pages', crawlId });

    const pages = await getCrawledPages(
      crawlId,
      parseInt(page as string, 10),
      parseInt(limit as string, 10),
      status as string
    );

    res.json({
      request_id: req.requestId,
      status: 'success',
      data: pages,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/seo/crawl/:crawlId/issues - Get crawl issues
router.get('/:crawlId/issues', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { crawlId } = req.params;
    const { severity, category } = req.query;

    logger.info({ requestId: req.requestId, action: 'get_crawl_issues', crawlId });

    const issues = await getCrawlIssues(crawlId, severity as string, category as string);

    res.json({
      request_id: req.requestId,
      status: 'success',
      data: issues,
    });
  } catch (error) {
    next(error);
  }
});

// DELETE /api/v1/seo/crawl/:crawlId - Cancel crawl
router.delete('/:crawlId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { crawlId } = req.params;

    logger.info({ requestId: req.requestId, action: 'cancel_crawl', crawlId });

    await cancelCrawl(crawlId);

    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/seo/crawl/robots - Check robots.txt
router.post('/robots', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { url, user_agent = '*' } = req.body;

    if (!url) {
      throw new AppError(400, 'URL is required');
    }

    logger.info({ requestId: req.requestId, action: 'check_robots', url });

    const robotsInfo = await checkRobotsTxt(url, user_agent);

    res.json({
      request_id: req.requestId,
      status: 'success',
      data: robotsInfo,
    });
  } catch (error) {
    next(error);
  }
});

// Helper functions
async function queueCrawlJob(crawlId: string, params: z.infer<typeof crawlRequestSchema>) {
  // In production, send to SQS
  logger.info({ crawlId, params, action: 'queued_to_sqs' });
}

async function getCrawlStatus(crawlId: string) {
  // DynamoDB query in production
  return {
    crawl_id: crawlId,
    status: 'in_progress',
    progress: {
      pages_crawled: 45,
      pages_queued: 55,
      pages_failed: 2,
    },
    started_at: new Date(Date.now() - 60000).toISOString(),
    summary: {
      total_pages: 100,
      healthy_pages: 40,
      pages_with_issues: 5,
      broken_links: 3,
      redirect_chains: 2,
    },
  };
}

async function performPageAudit(params: z.infer<typeof auditRequestSchema>) {
  return {
    url: params.url,
    score: 78,
    checks: {
      meta_tags: {
        score: 85,
        issues: [
          { type: 'warning', message: 'Meta description is 180 characters (recommended: 120-160)' },
        ],
      },
      headings: {
        score: 90,
        structure: ['H1: Page Title', 'H2: Section 1', 'H2: Section 2', 'H3: Subsection'],
        issues: [],
      },
      images: {
        score: 60,
        total: 15,
        missing_alt: 4,
        issues: [
          { type: 'error', message: '4 images missing alt text' },
        ],
      },
      links: {
        score: 75,
        internal: 25,
        external: 10,
        broken: 2,
        issues: [
          { type: 'error', message: '2 broken links found' },
        ],
      },
    },
    recommendations: [
      { priority: 'high', message: 'Add alt text to all images' },
      { priority: 'high', message: 'Fix broken links' },
      { priority: 'medium', message: 'Shorten meta description' },
    ],
  };
}

async function getCrawledPages(crawlId: string, page: number, limit: number, status?: string) {
  return {
    crawl_id: crawlId,
    pages: [],
    pagination: { page, limit, total: 0 },
    filters: { status },
  };
}

async function getCrawlIssues(crawlId: string, severity?: string, category?: string) {
  return {
    crawl_id: crawlId,
    issues: [
      {
        id: 'issue-1',
        severity: 'error',
        category: 'links',
        message: 'Broken link found',
        affected_pages: 2,
        urls: ['/page1', '/page2'],
      },
    ],
    summary: {
      errors: 5,
      warnings: 12,
      notices: 8,
    },
    filters: { severity, category },
  };
}

async function cancelCrawl(crawlId: string) {
  logger.info({ crawlId, action: 'cancelled' });
}

async function checkRobotsTxt(url: string, userAgent: string) {
  const domain = new URL(url).origin;
  return {
    url,
    robots_url: `${domain}/robots.txt`,
    exists: true,
    user_agent: userAgent,
    allowed: true,
    rules: [
      { directive: 'User-agent', value: '*' },
      { directive: 'Disallow', value: '/admin/' },
      { directive: 'Sitemap', value: `${domain}/sitemap.xml` },
    ],
    sitemaps: [`${domain}/sitemap.xml`],
    crawl_delay: null,
  };
}

export { router as crawlRoutes };
