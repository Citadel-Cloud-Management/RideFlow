/**
 * Structured Data / Schema.org Routes
 * JSON-LD generation and validation for rich snippets
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { logger } from '../utils/logger';
import { AppError } from '../middleware/errorHandler';

const router = Router();

// Validation schemas
const articleSchemaInput = z.object({
  type: z.literal('Article'),
  headline: z.string().min(1).max(110),
  description: z.string().min(1).max(300),
  author: z.object({
    name: z.string(),
    url: z.string().url().optional(),
  }),
  publisher: z.object({
    name: z.string(),
    logo: z.string().url(),
  }),
  image: z.string().url(),
  datePublished: z.string(),
  dateModified: z.string().optional(),
  url: z.string().url(),
});

const productSchemaInput = z.object({
  type: z.literal('Product'),
  name: z.string().min(1),
  description: z.string().min(1),
  image: z.array(z.string().url()),
  brand: z.string(),
  sku: z.string().optional(),
  price: z.number(),
  currency: z.string().default('USD'),
  availability: z.enum(['InStock', 'OutOfStock', 'PreOrder']).default('InStock'),
  rating: z.object({
    value: z.number().min(0).max(5),
    count: z.number().min(0),
  }).optional(),
  url: z.string().url(),
});

const faqSchemaInput = z.object({
  type: z.literal('FAQPage'),
  questions: z.array(z.object({
    question: z.string().min(1),
    answer: z.string().min(1),
  })).min(1),
});

const organizationSchemaInput = z.object({
  type: z.literal('Organization'),
  name: z.string().min(1),
  url: z.string().url(),
  logo: z.string().url(),
  description: z.string().optional(),
  address: z.object({
    street: z.string().optional(),
    city: z.string().optional(),
    region: z.string().optional(),
    postalCode: z.string().optional(),
    country: z.string().optional(),
  }).optional(),
  contactPoint: z.object({
    telephone: z.string().optional(),
    email: z.string().email().optional(),
    contactType: z.string().optional(),
  }).optional(),
  sameAs: z.array(z.string().url()).optional(),
});

const breadcrumbSchemaInput = z.object({
  type: z.literal('BreadcrumbList'),
  items: z.array(z.object({
    name: z.string(),
    url: z.string().url(),
  })).min(1),
});

const schemaGenerateInput = z.discriminatedUnion('type', [
  articleSchemaInput,
  productSchemaInput,
  faqSchemaInput,
  organizationSchemaInput,
  breadcrumbSchemaInput,
]);

const validateSchemaInput = z.object({
  schema: z.record(z.unknown()),
});

// POST /api/v1/seo/schema/generate - Generate JSON-LD schema
router.post('/generate', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validated = schemaGenerateInput.parse(req.body);
    const requestId = req.requestId;

    logger.info({ requestId, action: 'generate_schema', type: validated.type });

    const schema = generateJsonLd(validated);

    res.json({
      request_id: requestId,
      status: 'success',
      data: {
        json_ld: schema,
        html: `<script type="application/ld+json">\n${JSON.stringify(schema, null, 2)}\n</script>`,
      },
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/seo/schema/validate - Validate JSON-LD schema
router.post('/validate', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validated = validateSchemaInput.parse(req.body);
    const requestId = req.requestId;

    logger.info({ requestId, action: 'validate_schema' });

    const validation = validateSchema(validated.schema);

    res.json({
      request_id: requestId,
      status: 'success',
      data: validation,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/seo/schema/extract - Extract schema from URL
router.get('/extract', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { url } = req.query;

    if (!url || typeof url !== 'string') {
      throw new AppError(400, 'URL parameter is required');
    }

    logger.info({ requestId: req.requestId, action: 'extract_schema', url });

    const schemas = await extractSchemaFromUrl(url);

    res.json({
      request_id: req.requestId,
      status: 'success',
      data: schemas,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/seo/schema/types - List available schema types
router.get('/types', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const types = getAvailableSchemaTypes();

    res.json({
      status: 'success',
      data: types,
    });
  } catch (error) {
    next(error);
  }
});

// Helper functions
function generateJsonLd(input: z.infer<typeof schemaGenerateInput>): Record<string, unknown> {
  const baseSchema = {
    '@context': 'https://schema.org',
  };

  switch (input.type) {
    case 'Article':
      return {
        ...baseSchema,
        '@type': 'Article',
        headline: input.headline,
        description: input.description,
        image: input.image,
        datePublished: input.datePublished,
        dateModified: input.dateModified || input.datePublished,
        author: {
          '@type': 'Person',
          name: input.author.name,
          url: input.author.url,
        },
        publisher: {
          '@type': 'Organization',
          name: input.publisher.name,
          logo: {
            '@type': 'ImageObject',
            url: input.publisher.logo,
          },
        },
        mainEntityOfPage: {
          '@type': 'WebPage',
          '@id': input.url,
        },
      };

    case 'Product':
      return {
        ...baseSchema,
        '@type': 'Product',
        name: input.name,
        description: input.description,
        image: input.image,
        brand: {
          '@type': 'Brand',
          name: input.brand,
        },
        sku: input.sku,
        offers: {
          '@type': 'Offer',
          price: input.price,
          priceCurrency: input.currency,
          availability: `https://schema.org/${input.availability}`,
          url: input.url,
        },
        ...(input.rating && {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: input.rating.value,
            reviewCount: input.rating.count,
          },
        }),
      };

    case 'FAQPage':
      return {
        ...baseSchema,
        '@type': 'FAQPage',
        mainEntity: input.questions.map(q => ({
          '@type': 'Question',
          name: q.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: q.answer,
          },
        })),
      };

    case 'Organization':
      return {
        ...baseSchema,
        '@type': 'Organization',
        name: input.name,
        url: input.url,
        logo: input.logo,
        description: input.description,
        ...(input.address && {
          address: {
            '@type': 'PostalAddress',
            streetAddress: input.address.street,
            addressLocality: input.address.city,
            addressRegion: input.address.region,
            postalCode: input.address.postalCode,
            addressCountry: input.address.country,
          },
        }),
        ...(input.contactPoint && {
          contactPoint: {
            '@type': 'ContactPoint',
            telephone: input.contactPoint.telephone,
            email: input.contactPoint.email,
            contactType: input.contactPoint.contactType,
          },
        }),
        sameAs: input.sameAs,
      };

    case 'BreadcrumbList':
      return {
        ...baseSchema,
        '@type': 'BreadcrumbList',
        itemListElement: input.items.map((item, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: item.name,
          item: item.url,
        })),
      };
  }
}

function validateSchema(schema: Record<string, unknown>) {
  const errors: Array<{ field: string; message: string }> = [];
  const warnings: Array<{ field: string; message: string }> = [];

  // Basic validation
  if (!schema['@context']) {
    errors.push({ field: '@context', message: '@context is required' });
  }

  if (!schema['@type']) {
    errors.push({ field: '@type', message: '@type is required' });
  }

  // Type-specific validation
  const type = schema['@type'];
  if (type === 'Article') {
    if (!schema.headline) errors.push({ field: 'headline', message: 'headline is required for Article' });
    if (!schema.author) errors.push({ field: 'author', message: 'author is required for Article' });
    if (!schema.datePublished) errors.push({ field: 'datePublished', message: 'datePublished is required for Article' });
    if (!schema.image) warnings.push({ field: 'image', message: 'image is recommended for rich results' });
  }

  if (type === 'Product') {
    if (!schema.name) errors.push({ field: 'name', message: 'name is required for Product' });
    if (!schema.offers) errors.push({ field: 'offers', message: 'offers is required for Product' });
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    schema_type: type,
  };
}

async function extractSchemaFromUrl(url: string) {
  // In production, fetch URL and parse JSON-LD
  return {
    url,
    schemas: [],
    found_types: [],
  };
}

function getAvailableSchemaTypes() {
  return {
    supported_types: [
      {
        type: 'Article',
        description: 'News, blog posts, and other written content',
        required_fields: ['headline', 'author', 'datePublished'],
        recommended_fields: ['image', 'publisher', 'dateModified'],
      },
      {
        type: 'Product',
        description: 'Products for sale',
        required_fields: ['name', 'offers'],
        recommended_fields: ['image', 'brand', 'aggregateRating', 'sku'],
      },
      {
        type: 'FAQPage',
        description: 'Frequently asked questions',
        required_fields: ['mainEntity'],
        recommended_fields: [],
      },
      {
        type: 'Organization',
        description: 'Business or organization information',
        required_fields: ['name', 'url'],
        recommended_fields: ['logo', 'address', 'contactPoint', 'sameAs'],
      },
      {
        type: 'BreadcrumbList',
        description: 'Navigation breadcrumbs',
        required_fields: ['itemListElement'],
        recommended_fields: [],
      },
    ],
  };
}

export { router as schemaRoutes };
