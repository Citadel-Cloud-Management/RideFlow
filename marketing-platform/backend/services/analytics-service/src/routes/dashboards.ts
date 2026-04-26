import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { Client as OpenSearchClient } from '@opensearch-project/opensearch';
import { asyncHandler, NotFoundError, ValidationError } from '../middleware/errorHandler';
import { logger } from '../utils/logger';

const router = Router();

// OpenSearch Client
const opensearchClient = new OpenSearchClient({
  node: process.env.OPENSEARCH_ENDPOINT || 'http://localhost:9200',
});

const DASHBOARDS_INDEX = 'analytics-dashboards';

// Validation Schemas
const widgetConfigSchema = z.object({
  type: z.enum([
    'line_chart',
    'bar_chart',
    'pie_chart',
    'area_chart',
    'metric_card',
    'table',
    'heatmap',
    'funnel',
    'map',
  ]),
  title: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  dataSource: z.object({
    index: z.string(),
    query: z.record(z.unknown()).optional(),
    aggregation: z.record(z.unknown()).optional(),
    metrics: z.array(z.string()).optional(),
    dimensions: z.array(z.string()).optional(),
    timeField: z.string().default('timestamp'),
  }),
  visualization: z.object({
    colors: z.array(z.string()).optional(),
    showLegend: z.boolean().default(true),
    showTooltip: z.boolean().default(true),
    xAxisLabel: z.string().optional(),
    yAxisLabel: z.string().optional(),
    format: z.enum(['number', 'percentage', 'currency', 'duration']).default('number'),
    currencyCode: z.string().length(3).optional(),
  }).optional(),
  position: z.object({
    x: z.number().min(0),
    y: z.number().min(0),
    width: z.number().min(1).max(12),
    height: z.number().min(1).max(8),
  }),
  refreshInterval: z.number().min(0).default(60), // seconds, 0 = no auto-refresh
  filters: z.array(z.object({
    field: z.string(),
    operator: z.enum(['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in', 'contains']),
    value: z.unknown(),
  })).optional(),
});

const dashboardSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  widgets: z.array(widgetConfigSchema).default([]),
  layout: z.object({
    columns: z.number().min(1).max(12).default(12),
    rowHeight: z.number().min(50).max(200).default(100),
  }).optional(),
  filters: z.array(z.object({
    id: z.string(),
    name: z.string(),
    field: z.string(),
    type: z.enum(['select', 'multi-select', 'date-range', 'search']),
    defaultValue: z.unknown().optional(),
  })).optional(),
  timeRange: z.object({
    type: z.enum(['relative', 'absolute']),
    value: z.string(), // e.g., "7d", "30d", or ISO date range
  }).optional(),
  isPublic: z.boolean().default(false),
  tags: z.array(z.string()).optional(),
});

const updateDashboardSchema = dashboardSchema.partial();

const queryDashboardsSchema = z.object({
  search: z.string().optional(),
  tags: z.string().optional(), // comma-separated
  isPublic: z.coerce.boolean().optional(),
  createdBy: z.string().optional(),
  limit: z.coerce.number().min(1).max(100).default(20),
  offset: z.coerce.number().min(0).default(0),
  sortBy: z.enum(['name', 'createdAt', 'updatedAt']).default('updatedAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

// Routes

/**
 * POST /api/v1/analytics/dashboards
 * Create a new dashboard
 */
router.post(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const validated = dashboardSchema.parse(req.body);
    const userId = req.headers['x-user-id'] as string || 'anonymous';

    const dashboard = {
      id: uuidv4(),
      ...validated,
      createdBy: userId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      version: 1,
    };

    await opensearchClient.index({
      index: DASHBOARDS_INDEX,
      id: dashboard.id,
      body: dashboard,
      refresh: true,
    });

    logger.info('Dashboard created', { dashboardId: dashboard.id, name: dashboard.name });

    res.status(201).json({
      success: true,
      data: dashboard,
    });
  })
);

/**
 * GET /api/v1/analytics/dashboards
 * List dashboards
 */
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const params = queryDashboardsSchema.parse(req.query);
    const userId = req.headers['x-user-id'] as string;

    const must: any[] = [];
    const should: any[] = [];

    if (params.search) {
      must.push({
        multi_match: {
          query: params.search,
          fields: ['name^3', 'description', 'tags'],
          fuzziness: 'AUTO',
        },
      });
    }

    if (params.tags) {
      const tagList = params.tags.split(',').map((t) => t.trim());
      must.push({ terms: { tags: tagList } });
    }

    if (params.isPublic !== undefined) {
      must.push({ term: { isPublic: params.isPublic } });
    }

    if (params.createdBy) {
      must.push({ term: { createdBy: params.createdBy } });
    }

    // Access control: show public dashboards or owned by user
    if (userId) {
      should.push({ term: { isPublic: true } });
      should.push({ term: { createdBy: userId } });
    } else {
      must.push({ term: { isPublic: true } });
    }

    const query = {
      query: {
        bool: {
          must: must.length > 0 ? must : [{ match_all: {} }],
          ...(should.length > 0 && { should, minimum_should_match: 1 }),
        },
      },
      sort: [{ [params.sortBy]: { order: params.sortOrder } }],
      from: params.offset,
      size: params.limit,
    };

    const response = await opensearchClient.search({
      index: DASHBOARDS_INDEX,
      body: query,
    });

    const dashboards = response.body.hits.hits.map((hit: any) => ({
      id: hit._id,
      ...hit._source,
    }));

    res.json({
      success: true,
      data: {
        dashboards,
        total: response.body.hits.total.value,
        limit: params.limit,
        offset: params.offset,
      },
    });
  })
);

/**
 * GET /api/v1/analytics/dashboards/:dashboardId
 * Get a single dashboard
 */
router.get(
  '/:dashboardId',
  asyncHandler(async (req: Request, res: Response) => {
    const { dashboardId } = req.params;

    try {
      const response = await opensearchClient.get({
        index: DASHBOARDS_INDEX,
        id: dashboardId,
      });

      const dashboard = {
        id: response.body._id,
        ...response.body._source,
      };

      res.json({
        success: true,
        data: dashboard,
      });
    } catch (error: any) {
      if (error.meta?.statusCode === 404) {
        throw new NotFoundError('Dashboard');
      }
      throw error;
    }
  })
);

/**
 * PUT /api/v1/analytics/dashboards/:dashboardId
 * Update a dashboard
 */
router.put(
  '/:dashboardId',
  asyncHandler(async (req: Request, res: Response) => {
    const { dashboardId } = req.params;
    const validated = updateDashboardSchema.parse(req.body);
    const userId = req.headers['x-user-id'] as string;

    // Get existing dashboard
    let existing;
    try {
      const response = await opensearchClient.get({
        index: DASHBOARDS_INDEX,
        id: dashboardId,
      });
      existing = response.body._source;
    } catch (error: any) {
      if (error.meta?.statusCode === 404) {
        throw new NotFoundError('Dashboard');
      }
      throw error;
    }

    // Check ownership
    if (userId && existing.createdBy !== userId) {
      throw new ValidationError('You do not have permission to update this dashboard');
    }

    const updatedDashboard = {
      ...existing,
      ...validated,
      id: dashboardId,
      updatedAt: new Date().toISOString(),
      version: existing.version + 1,
    };

    await opensearchClient.index({
      index: DASHBOARDS_INDEX,
      id: dashboardId,
      body: updatedDashboard,
      refresh: true,
    });

    logger.info('Dashboard updated', { dashboardId, version: updatedDashboard.version });

    res.json({
      success: true,
      data: updatedDashboard,
    });
  })
);

/**
 * DELETE /api/v1/analytics/dashboards/:dashboardId
 * Delete a dashboard
 */
router.delete(
  '/:dashboardId',
  asyncHandler(async (req: Request, res: Response) => {
    const { dashboardId } = req.params;
    const userId = req.headers['x-user-id'] as string;

    // Get existing dashboard
    let existing;
    try {
      const response = await opensearchClient.get({
        index: DASHBOARDS_INDEX,
        id: dashboardId,
      });
      existing = response.body._source;
    } catch (error: any) {
      if (error.meta?.statusCode === 404) {
        throw new NotFoundError('Dashboard');
      }
      throw error;
    }

    // Check ownership
    if (userId && existing.createdBy !== userId) {
      throw new ValidationError('You do not have permission to delete this dashboard');
    }

    await opensearchClient.delete({
      index: DASHBOARDS_INDEX,
      id: dashboardId,
      refresh: true,
    });

    logger.info('Dashboard deleted', { dashboardId });

    res.json({
      success: true,
      data: {
        message: 'Dashboard deleted successfully',
      },
    });
  })
);

/**
 * POST /api/v1/analytics/dashboards/:dashboardId/widgets
 * Add a widget to a dashboard
 */
router.post(
  '/:dashboardId/widgets',
  asyncHandler(async (req: Request, res: Response) => {
    const { dashboardId } = req.params;
    const validated = widgetConfigSchema.parse(req.body);

    // Get existing dashboard
    let existing;
    try {
      const response = await opensearchClient.get({
        index: DASHBOARDS_INDEX,
        id: dashboardId,
      });
      existing = response.body._source;
    } catch (error: any) {
      if (error.meta?.statusCode === 404) {
        throw new NotFoundError('Dashboard');
      }
      throw error;
    }

    const widget = {
      id: uuidv4(),
      ...validated,
    };

    const widgets = [...(existing.widgets || []), widget];

    await opensearchClient.update({
      index: DASHBOARDS_INDEX,
      id: dashboardId,
      body: {
        doc: {
          widgets,
          updatedAt: new Date().toISOString(),
          version: existing.version + 1,
        },
      },
      refresh: true,
    });

    logger.info('Widget added to dashboard', { dashboardId, widgetId: widget.id });

    res.status(201).json({
      success: true,
      data: widget,
    });
  })
);

/**
 * PUT /api/v1/analytics/dashboards/:dashboardId/widgets/:widgetId
 * Update a widget in a dashboard
 */
router.put(
  '/:dashboardId/widgets/:widgetId',
  asyncHandler(async (req: Request, res: Response) => {
    const { dashboardId, widgetId } = req.params;
    const validated = widgetConfigSchema.partial().parse(req.body);

    // Get existing dashboard
    let existing;
    try {
      const response = await opensearchClient.get({
        index: DASHBOARDS_INDEX,
        id: dashboardId,
      });
      existing = response.body._source;
    } catch (error: any) {
      if (error.meta?.statusCode === 404) {
        throw new NotFoundError('Dashboard');
      }
      throw error;
    }

    const widgetIndex = existing.widgets?.findIndex((w: any) => w.id === widgetId);
    if (widgetIndex === undefined || widgetIndex === -1) {
      throw new NotFoundError('Widget');
    }

    const updatedWidget = {
      ...existing.widgets[widgetIndex],
      ...validated,
      id: widgetId,
    };

    const widgets = [...existing.widgets];
    widgets[widgetIndex] = updatedWidget;

    await opensearchClient.update({
      index: DASHBOARDS_INDEX,
      id: dashboardId,
      body: {
        doc: {
          widgets,
          updatedAt: new Date().toISOString(),
          version: existing.version + 1,
        },
      },
      refresh: true,
    });

    logger.info('Widget updated', { dashboardId, widgetId });

    res.json({
      success: true,
      data: updatedWidget,
    });
  })
);

/**
 * DELETE /api/v1/analytics/dashboards/:dashboardId/widgets/:widgetId
 * Remove a widget from a dashboard
 */
router.delete(
  '/:dashboardId/widgets/:widgetId',
  asyncHandler(async (req: Request, res: Response) => {
    const { dashboardId, widgetId } = req.params;

    // Get existing dashboard
    let existing;
    try {
      const response = await opensearchClient.get({
        index: DASHBOARDS_INDEX,
        id: dashboardId,
      });
      existing = response.body._source;
    } catch (error: any) {
      if (error.meta?.statusCode === 404) {
        throw new NotFoundError('Dashboard');
      }
      throw error;
    }

    const widgets = existing.widgets?.filter((w: any) => w.id !== widgetId) || [];

    if (widgets.length === existing.widgets?.length) {
      throw new NotFoundError('Widget');
    }

    await opensearchClient.update({
      index: DASHBOARDS_INDEX,
      id: dashboardId,
      body: {
        doc: {
          widgets,
          updatedAt: new Date().toISOString(),
          version: existing.version + 1,
        },
      },
      refresh: true,
    });

    logger.info('Widget removed from dashboard', { dashboardId, widgetId });

    res.json({
      success: true,
      data: {
        message: 'Widget removed successfully',
      },
    });
  })
);

/**
 * POST /api/v1/analytics/dashboards/:dashboardId/clone
 * Clone a dashboard
 */
router.post(
  '/:dashboardId/clone',
  asyncHandler(async (req: Request, res: Response) => {
    const { dashboardId } = req.params;
    const { name } = req.body;
    const userId = req.headers['x-user-id'] as string || 'anonymous';

    // Get existing dashboard
    let existing;
    try {
      const response = await opensearchClient.get({
        index: DASHBOARDS_INDEX,
        id: dashboardId,
      });
      existing = response.body._source;
    } catch (error: any) {
      if (error.meta?.statusCode === 404) {
        throw new NotFoundError('Dashboard');
      }
      throw error;
    }

    const clonedDashboard = {
      ...existing,
      id: uuidv4(),
      name: name || `${existing.name} (Copy)`,
      createdBy: userId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      version: 1,
      isPublic: false, // Cloned dashboards are private by default
    };

    // Generate new IDs for widgets
    clonedDashboard.widgets = clonedDashboard.widgets?.map((w: any) => ({
      ...w,
      id: uuidv4(),
    })) || [];

    await opensearchClient.index({
      index: DASHBOARDS_INDEX,
      id: clonedDashboard.id,
      body: clonedDashboard,
      refresh: true,
    });

    logger.info('Dashboard cloned', { originalId: dashboardId, newId: clonedDashboard.id });

    res.status(201).json({
      success: true,
      data: clonedDashboard,
    });
  })
);

/**
 * GET /api/v1/analytics/dashboards/:dashboardId/data
 * Execute all widget queries and return dashboard data
 */
router.get(
  '/:dashboardId/data',
  asyncHandler(async (req: Request, res: Response) => {
    const { dashboardId } = req.params;
    const timeRange = req.query.timeRange as string;

    // Get dashboard
    let dashboard;
    try {
      const response = await opensearchClient.get({
        index: DASHBOARDS_INDEX,
        id: dashboardId,
      });
      dashboard = response.body._source;
    } catch (error: any) {
      if (error.meta?.statusCode === 404) {
        throw new NotFoundError('Dashboard');
      }
      throw error;
    }

    // Execute queries for all widgets
    const widgetData: Record<string, any> = {};

    for (const widget of dashboard.widgets || []) {
      try {
        const query: any = {
          query: widget.dataSource.query || { match_all: {} },
          size: widget.type === 'table' ? 100 : 0,
        };

        // Add time range filter if provided
        if (timeRange) {
          query.query = {
            bool: {
              must: [widget.dataSource.query || { match_all: {} }],
              filter: [
                {
                  range: {
                    [widget.dataSource.timeField]: {
                      gte: `now-${timeRange}`,
                      lte: 'now',
                    },
                  },
                },
              ],
            },
          };
        }

        // Add aggregations
        if (widget.dataSource.aggregation) {
          query.aggs = widget.dataSource.aggregation;
        }

        const response = await opensearchClient.search({
          index: widget.dataSource.index,
          body: query,
        });

        widgetData[widget.id] = {
          widgetId: widget.id,
          title: widget.title,
          type: widget.type,
          data: response.body.aggregations || response.body.hits.hits,
          total: response.body.hits.total.value,
          executedAt: new Date().toISOString(),
        };
      } catch (error: any) {
        logger.error('Widget query failed', { widgetId: widget.id, error: error.message });
        widgetData[widget.id] = {
          widgetId: widget.id,
          title: widget.title,
          type: widget.type,
          error: 'Failed to fetch widget data',
          executedAt: new Date().toISOString(),
        };
      }
    }

    res.json({
      success: true,
      data: {
        dashboardId,
        name: dashboard.name,
        widgets: widgetData,
        fetchedAt: new Date().toISOString(),
      },
    });
  })
);

export default router;
