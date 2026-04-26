/**
 * Content Optimization Routes
 * SEO scoring, readability analysis, content suggestions
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { logger } from '../utils/logger';

const router = Router();

// Validation schemas
const analyzeContentSchema = z.object({
  content: z.string().min(1),
  focus_keyword: z.string().optional(),
  content_type: z.enum(['article', 'landing_page', 'product_description', 'social_post']).default('article'),
});

const improveContentSchema = z.object({
  content: z.string().min(1),
  target_score: z.number().min(0).max(100).default(80),
  focus_areas: z.array(z.enum(['readability', 'seo', 'engagement', 'clarity'])).optional(),
});

// POST /api/v1/content/optimization/analyze - Analyze content quality
router.post('/analyze', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validated = analyzeContentSchema.parse(req.body);

    logger.info({ requestId: req.requestId, action: 'analyze_content' });

    const analysis = await analyzeContent(validated);

    res.json({
      request_id: req.requestId,
      status: 'success',
      data: analysis,
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/content/optimization/readability - Get readability score
router.post('/readability', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { content } = req.body;

    if (!content) {
      res.status(400).json({ error: 'Content is required' });
      return;
    }

    logger.info({ requestId: req.requestId, action: 'check_readability' });

    const readability = calculateReadability(content);

    res.json({
      request_id: req.requestId,
      status: 'success',
      data: readability,
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/content/optimization/seo-score - Get SEO score
router.post('/seo-score', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { content, focus_keyword, meta_title, meta_description } = req.body;

    logger.info({ requestId: req.requestId, action: 'calculate_seo_score' });

    const seoScore = calculateSeoScore(content, focus_keyword, meta_title, meta_description);

    res.json({
      request_id: req.requestId,
      status: 'success',
      data: seoScore,
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/content/optimization/suggestions - Get improvement suggestions
router.post('/suggestions', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validated = improveContentSchema.parse(req.body);

    logger.info({ requestId: req.requestId, action: 'get_suggestions' });

    const suggestions = await generateSuggestions(validated);

    res.json({
      request_id: req.requestId,
      status: 'success',
      data: suggestions,
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/content/optimization/headline - Generate headline suggestions
router.post('/headline', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { topic, keywords, tone = 'professional', count = 5 } = req.body;

    logger.info({ requestId: req.requestId, action: 'generate_headlines' });

    const headlines = generateHeadlineSuggestions(topic, keywords, tone, count);

    res.json({
      request_id: req.requestId,
      status: 'success',
      data: headlines,
    });
  } catch (error) {
    next(error);
  }
});

// Helper functions
async function analyzeContent(params: z.infer<typeof analyzeContentSchema>) {
  const words = params.content.split(/\s+/).length;
  const sentences = params.content.split(/[.!?]+/).length;
  const paragraphs = params.content.split(/\n\n+/).length;

  return {
    overall_score: 75,
    metrics: {
      word_count: words,
      sentence_count: sentences,
      paragraph_count: paragraphs,
      avg_sentence_length: Math.round(words / sentences),
      reading_time: Math.ceil(words / 200),
    },
    scores: {
      readability: 72,
      seo: params.focus_keyword ? 68 : 50,
      engagement: 78,
      structure: 80,
    },
    issues: [
      { type: 'warning', category: 'readability', message: 'Some sentences are too long' },
      { type: 'info', category: 'seo', message: 'Consider adding more subheadings' },
    ],
    strengths: [
      'Good paragraph structure',
      'Appropriate content length',
    ],
  };
}

function calculateReadability(content: string) {
  const words = content.split(/\s+/).length;
  const sentences = content.split(/[.!?]+/).filter(s => s.trim()).length;
  const syllables = countSyllables(content);

  // Flesch Reading Ease
  const fleschScore = 206.835 - 1.015 * (words / sentences) - 84.6 * (syllables / words);

  // Flesch-Kincaid Grade Level
  const gradeLevel = 0.39 * (words / sentences) + 11.8 * (syllables / words) - 15.59;

  return {
    flesch_reading_ease: Math.round(Math.max(0, Math.min(100, fleschScore))),
    flesch_kincaid_grade: Math.round(Math.max(0, gradeLevel) * 10) / 10,
    interpretation: getReadabilityInterpretation(fleschScore),
    recommendations: [
      fleschScore < 60 ? 'Use shorter sentences' : null,
      fleschScore < 50 ? 'Use simpler words' : null,
    ].filter(Boolean),
  };
}

function countSyllables(text: string): number {
  const words = text.toLowerCase().split(/\s+/);
  return words.reduce((count, word) => {
    word = word.replace(/[^a-z]/g, '');
    if (word.length <= 3) return count + 1;
    const vowels = word.match(/[aeiouy]+/g);
    return count + (vowels ? vowels.length : 1);
  }, 0);
}

function getReadabilityInterpretation(score: number): string {
  if (score >= 90) return 'Very Easy';
  if (score >= 80) return 'Easy';
  if (score >= 70) return 'Fairly Easy';
  if (score >= 60) return 'Standard';
  if (score >= 50) return 'Fairly Difficult';
  if (score >= 30) return 'Difficult';
  return 'Very Difficult';
}

function calculateSeoScore(content: string, focusKeyword?: string, metaTitle?: string, metaDescription?: string) {
  const checks = [];
  let score = 50;

  if (focusKeyword) {
    const keywordInContent = content.toLowerCase().includes(focusKeyword.toLowerCase());
    const keywordDensity = (content.toLowerCase().split(focusKeyword.toLowerCase()).length - 1) / content.split(/\s+/).length * 100;

    checks.push({
      name: 'Keyword in content',
      passed: keywordInContent,
      impact: keywordInContent ? 10 : -10,
    });

    checks.push({
      name: 'Keyword density',
      passed: keywordDensity >= 1 && keywordDensity <= 3,
      value: `${keywordDensity.toFixed(1)}%`,
      impact: keywordDensity >= 1 && keywordDensity <= 3 ? 10 : -5,
    });

    if (keywordInContent) score += 10;
    if (keywordDensity >= 1 && keywordDensity <= 3) score += 10;
  }

  if (metaTitle) {
    const titleLength = metaTitle.length;
    const optimalTitle = titleLength >= 30 && titleLength <= 60;
    checks.push({
      name: 'Meta title length',
      passed: optimalTitle,
      value: `${titleLength} characters`,
      impact: optimalTitle ? 10 : -5,
    });
    if (optimalTitle) score += 10;
  }

  if (metaDescription) {
    const descLength = metaDescription.length;
    const optimalDesc = descLength >= 120 && descLength <= 160;
    checks.push({
      name: 'Meta description length',
      passed: optimalDesc,
      value: `${descLength} characters`,
      impact: optimalDesc ? 10 : -5,
    });
    if (optimalDesc) score += 10;
  }

  return {
    score: Math.min(100, Math.max(0, score)),
    checks,
    recommendations: checks.filter(c => !c.passed).map(c => `Improve: ${c.name}`),
  };
}

async function generateSuggestions(params: z.infer<typeof improveContentSchema>) {
  return {
    current_score: 72,
    target_score: params.target_score,
    suggestions: [
      {
        category: 'readability',
        priority: 'high',
        suggestion: 'Break up long paragraphs into smaller chunks',
        impact: '+5 points',
      },
      {
        category: 'engagement',
        priority: 'medium',
        suggestion: 'Add a compelling introduction hook',
        impact: '+3 points',
      },
      {
        category: 'seo',
        priority: 'medium',
        suggestion: 'Include the focus keyword in the first paragraph',
        impact: '+4 points',
      },
    ],
    estimated_new_score: 84,
  };
}

function generateHeadlineSuggestions(topic: string, _keywords: string[], tone: string, count: number) {
  const templates = [
    `How to Master ${topic} in ${new Date().getFullYear()}`,
    `The Ultimate Guide to ${topic}`,
    `${count} Essential Tips for ${topic}`,
    `Why ${topic} Matters More Than Ever`,
    `${topic}: Everything You Need to Know`,
  ];

  return {
    topic,
    tone,
    suggestions: templates.slice(0, count).map((headline, i) => ({
      headline,
      score: 85 - i * 5,
      characteristics: ['Power word', 'Number', 'Promise'].slice(0, 3 - i),
    })),
  };
}

export { router as optimizationRoutes };
