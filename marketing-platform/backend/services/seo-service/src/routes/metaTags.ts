/**
 * Meta Tags Generation & Optimization Routes
 * SEO meta tags, Open Graph, Twitter Cards
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { logger } from '../utils/logger';
import { AppError } from '../middleware/errorHandler';

const router = Router();

// Validation schemas
const metaTagsGenerateSchema = z.object({
  url: z.string().url(),
  title: z.string().min(1).max(70),
  description: z.string().min(1).max(160),
  keywords: z.array(z.string()).max(20).optional(),
  image: z.string().url().optional(),
  type: z.enum(['website', 'article', 'product', 'profile']).default('website'),
  locale: z.string().default('en_US'),
  site_name: z.string().optional(),
  twitter_card: z.enum(['summary', 'summary_large_image', 'app', 'player']).default('summary_large_image'),
  twitter_site: z.string().optional(),
  twitter_creator: z.string().optional(),
  canonical: z.string().url().optional(),
  robots: z.string().optional(),
  author: z.string().optional(),
  published_time: z.string().optional(),
  modified_time: z.string().optional(),
});

const metaTagsAnalyzeSchema = z.object({
  url: z.string().url(),
});

const metaTagsOptimizeSchema = z.object({
  url: z.string().url(),
  target_keyword: z.string().min(1),
  current_title: z.string().optional(),
  current_description: z.string().optional(),
});

// POST /api/v1/seo/meta-tags/generate - Generate meta tags
router.post('/generate', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validated = metaTagsGenerateSchema.parse(req.body);
    const requestId = req.requestId;

    logger.info({ requestId, action: 'generate_meta_tags', url: validated.url });

    const metaTags = generateMetaTags(validated);

    res.json({
      request_id: requestId,
      status: 'success',
      data: {
        html: metaTags.html,
        json: metaTags.json,
        validation: metaTags.validation,
      },
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/seo/meta-tags/analyze - Analyze existing meta tags
router.post('/analyze', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validated = metaTagsAnalyzeSchema.parse(req.body);
    const requestId = req.requestId;

    logger.info({ requestId, action: 'analyze_meta_tags', url: validated.url });

    const analysis = await analyzeMetaTags(validated.url);

    res.json({
      request_id: requestId,
      status: 'success',
      data: analysis,
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/seo/meta-tags/optimize - Get optimization suggestions
router.post('/optimize', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validated = metaTagsOptimizeSchema.parse(req.body);
    const requestId = req.requestId;

    logger.info({ requestId, action: 'optimize_meta_tags', url: validated.url });

    const suggestions = generateOptimizationSuggestions(validated);

    res.json({
      request_id: requestId,
      status: 'success',
      data: suggestions,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/seo/meta-tags/preview - Preview how meta tags appear in search
router.get('/preview', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { title, description, url } = req.query;

    if (!title || !description || !url) {
      throw new AppError(400, 'title, description, and url parameters are required');
    }

    logger.info({ requestId: req.requestId, action: 'preview_meta_tags' });

    const preview = generateSearchPreview(
      title as string,
      description as string,
      url as string
    );

    res.json({
      request_id: req.requestId,
      status: 'success',
      data: preview,
    });
  } catch (error) {
    next(error);
  }
});

// Helper functions
function generateMetaTags(params: z.infer<typeof metaTagsGenerateSchema>) {
  const canonical = params.canonical || params.url;

  const htmlTags = [
    `<title>${escapeHtml(params.title)}</title>`,
    `<meta name="description" content="${escapeHtml(params.description)}">`,
    params.keywords?.length ? `<meta name="keywords" content="${escapeHtml(params.keywords.join(', '))}">` : '',
    params.robots ? `<meta name="robots" content="${params.robots}">` : '',
    params.author ? `<meta name="author" content="${escapeHtml(params.author)}">` : '',
    `<link rel="canonical" href="${canonical}">`,

    // Open Graph
    `<meta property="og:title" content="${escapeHtml(params.title)}">`,
    `<meta property="og:description" content="${escapeHtml(params.description)}">`,
    `<meta property="og:url" content="${params.url}">`,
    `<meta property="og:type" content="${params.type}">`,
    `<meta property="og:locale" content="${params.locale}">`,
    params.site_name ? `<meta property="og:site_name" content="${escapeHtml(params.site_name)}">` : '',
    params.image ? `<meta property="og:image" content="${params.image}">` : '',
    params.published_time ? `<meta property="article:published_time" content="${params.published_time}">` : '',
    params.modified_time ? `<meta property="article:modified_time" content="${params.modified_time}">` : '',

    // Twitter Card
    `<meta name="twitter:card" content="${params.twitter_card}">`,
    `<meta name="twitter:title" content="${escapeHtml(params.title)}">`,
    `<meta name="twitter:description" content="${escapeHtml(params.description)}">`,
    params.twitter_site ? `<meta name="twitter:site" content="${params.twitter_site}">` : '',
    params.twitter_creator ? `<meta name="twitter:creator" content="${params.twitter_creator}">` : '',
    params.image ? `<meta name="twitter:image" content="${params.image}">` : '',
  ].filter(Boolean);

  const validation = {
    title_length: params.title.length,
    title_optimal: params.title.length >= 30 && params.title.length <= 60,
    description_length: params.description.length,
    description_optimal: params.description.length >= 120 && params.description.length <= 160,
    has_image: !!params.image,
    has_canonical: true,
  };

  return {
    html: htmlTags.join('\n'),
    json: {
      title: params.title,
      description: params.description,
      canonical,
      og: {
        title: params.title,
        description: params.description,
        url: params.url,
        type: params.type,
        image: params.image,
      },
      twitter: {
        card: params.twitter_card,
        title: params.title,
        description: params.description,
        image: params.image,
      },
    },
    validation,
  };
}

async function analyzeMetaTags(url: string) {
  // In production, fetch the URL and parse meta tags
  return {
    url,
    found_tags: {
      title: null,
      description: null,
      canonical: null,
      og_tags: [],
      twitter_tags: [],
    },
    issues: [
      { type: 'missing', tag: 'og:image', severity: 'warning' },
    ],
    score: 75,
    recommendations: [
      'Add an og:image for better social sharing',
      'Consider adding Twitter Card meta tags',
    ],
  };
}

function generateOptimizationSuggestions(params: z.infer<typeof metaTagsOptimizeSchema>) {
  const keyword = params.target_keyword.toLowerCase();

  return {
    url: params.url,
    target_keyword: params.target_keyword,
    suggestions: {
      title: [
        `${params.target_keyword} - Complete Guide & Best Practices`,
        `How to Master ${params.target_keyword} in 2024`,
        `${params.target_keyword}: Everything You Need to Know`,
      ],
      description: [
        `Discover everything about ${keyword}. Learn expert tips, best practices, and proven strategies to succeed with ${keyword}.`,
        `Looking for ${keyword}? Our comprehensive guide covers all aspects of ${keyword} with practical examples and expert advice.`,
      ],
    },
    keyword_placement: {
      in_title: params.current_title?.toLowerCase().includes(keyword) || false,
      in_description: params.current_description?.toLowerCase().includes(keyword) || false,
      recommendations: [
        'Include target keyword near the beginning of title',
        'Mention keyword naturally in meta description',
        'Use keyword variations in content',
      ],
    },
  };
}

function generateSearchPreview(title: string, description: string, url: string) {
  const truncatedTitle = title.length > 60 ? title.substring(0, 57) + '...' : title;
  const truncatedDescription = description.length > 160 ? description.substring(0, 157) + '...' : description;
  const displayUrl = new URL(url).hostname + new URL(url).pathname;

  return {
    google: {
      title: truncatedTitle,
      url: displayUrl,
      description: truncatedDescription,
    },
    character_counts: {
      title: title.length,
      description: description.length,
    },
    warnings: [
      ...(title.length > 60 ? ['Title may be truncated in search results'] : []),
      ...(description.length > 160 ? ['Description may be truncated in search results'] : []),
      ...(title.length < 30 ? ['Title is shorter than recommended (30-60 chars)'] : []),
      ...(description.length < 120 ? ['Description is shorter than recommended (120-160 chars)'] : []),
    ],
  };
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export { router as metaTagRoutes };
