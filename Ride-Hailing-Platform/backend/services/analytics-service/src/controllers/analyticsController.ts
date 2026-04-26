import { Request, Response, NextFunction } from 'express';
import { analyticsService } from '../services/analyticsService';
import { logger } from '../config/logger';
import { AppError } from '../types/index';

// ===========================================
// ANALYTICS CONTROLLER
// ===========================================
export const analyticsController = {
  // ===========================================
  // EVENT TRACKING
  // ===========================================

  /**
   * Track new event
   * POST /events
   */
  async trackEvent(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { eventType, eventSource, userId, driverId, rideId, properties, timestamp } = req.body;

      const eventId = await analyticsService.trackEvent({
        eventType,
        eventSource,
        userId,
        driverId,
        rideId,
        properties,
        timestamp: timestamp ? new Date(timestamp) : undefined,
      });

      res.status(201).json({
        success: true,
        data: {
          eventId,
          status: 'tracked',
          timestamp: new Date().toISOString(),
        },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Query events with filters
   * GET /events
   */
  async queryEvents(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const {
        eventType,
        eventSource,
        userId,
        driverId,
        rideId,
        startDate,
        endDate,
        limit,
        offset,
      } = req.query;

      const result = await analyticsService.queryEvents({
        eventType: eventType as string,
        eventSource: eventSource as string,
        userId: userId as string,
        driverId: driverId as string,
        rideId: rideId as string,
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
        limit: limit ? parseInt(limit as string, 10) : undefined,
        offset: offset ? parseInt(offset as string, 10) : undefined,
      });

      res.json({
        success: true,
        data: {
          events: result.events,
          total: result.total,
          limit: limit ? parseInt(limit as string, 10) : 100,
          offset: offset ? parseInt(offset as string, 10) : 0,
          filters: {
            eventType,
            eventSource,
            userId,
            startDate,
            endDate,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Get specific event
   * GET /events/:id
   */
  async getEvent(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;

      const event = await analyticsService.getEvent(id);

      if (!event) {
        throw new AppError('Event not found', 404);
      }

      res.json({
        success: true,
        data: { event },
      });
    } catch (error) {
      next(error);
    }
  },

  // ===========================================
  // METRICS
  // ===========================================

  /**
   * Get ride metrics
   * GET /metrics/rides
   */
  async getRideMetrics(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { startDate, endDate, granularity, vehicleType, city } = req.query;

      const metrics = await analyticsService.getRideMetrics({
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
        granularity: granularity as 'hour' | 'day' | 'week' | 'month',
        filters: {
          vehicleType,
          city,
        },
      });

      res.json({
        success: true,
        data: { metrics },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Get user metrics
   * GET /metrics/users
   */
  async getUserMetrics(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { startDate, endDate, granularity, userType } = req.query;

      const metrics = await analyticsService.getUserMetrics({
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
        granularity: granularity as 'hour' | 'day' | 'week' | 'month',
        filters: {
          userType,
        },
      });

      res.json({
        success: true,
        data: { metrics },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Get driver metrics
   * GET /metrics/drivers
   */
  async getDriverMetrics(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { startDate, endDate, granularity, status, city } = req.query;

      const metrics = await analyticsService.getDriverMetrics({
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
        granularity: granularity as 'hour' | 'day' | 'week' | 'month',
        filters: {
          status,
          city,
        },
      });

      res.json({
        success: true,
        data: { metrics },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Get revenue metrics
   * GET /metrics/revenue
   */
  async getRevenueMetrics(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { startDate, endDate, granularity, paymentMethod, vehicleType, city } = req.query;

      const metrics = await analyticsService.getRevenueMetrics({
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
        granularity: granularity as 'hour' | 'day' | 'week' | 'month',
        filters: {
          paymentMethod,
          vehicleType,
          city,
        },
      });

      res.json({
        success: true,
        data: { metrics },
      });
    } catch (error) {
      next(error);
    }
  },

  // ===========================================
  // AGGREGATIONS
  // ===========================================

  /**
   * Get daily aggregations
   * GET /aggregations/daily
   */
  async getDailyAggregations(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { startDate, endDate, metrics, dimensions } = req.query;

      const aggregations = await analyticsService.getDailyAggregations({
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
        groupBy: dimensions ? (dimensions as string).split(',') : undefined,
      });

      res.json({
        success: true,
        data: {
          aggregations,
          period: {
            startDate: startDate || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
            endDate: endDate || new Date().toISOString(),
          },
          granularity: 'daily',
        },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Get weekly aggregations
   * GET /aggregations/weekly
   */
  async getWeeklyAggregations(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { startDate, endDate, metrics, dimensions, weeks } = req.query;

      const aggregations = await analyticsService.getWeeklyAggregations({
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
        groupBy: dimensions ? (dimensions as string).split(',') : undefined,
        weeks: weeks ? parseInt(weeks as string, 10) : undefined,
      });

      res.json({
        success: true,
        data: {
          aggregations,
          period: {
            startDate: startDate || new Date(Date.now() - 12 * 7 * 24 * 60 * 60 * 1000).toISOString(),
            endDate: endDate || new Date().toISOString(),
          },
          granularity: 'weekly',
        },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Get monthly aggregations
   * GET /aggregations/monthly
   */
  async getMonthlyAggregations(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { startDate, endDate, metrics, dimensions, months } = req.query;

      const aggregations = await analyticsService.getMonthlyAggregations({
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
        groupBy: dimensions ? (dimensions as string).split(',') : undefined,
        months: months ? parseInt(months as string, 10) : undefined,
      });

      res.json({
        success: true,
        data: {
          aggregations,
          period: {
            startDate: startDate || new Date(Date.now() - 12 * 30 * 24 * 60 * 60 * 1000).toISOString(),
            endDate: endDate || new Date().toISOString(),
          },
          granularity: 'monthly',
        },
      });
    } catch (error) {
      next(error);
    }
  },

  // ===========================================
  // DASHBOARDS
  // ===========================================

  /**
   * Get overview dashboard
   * GET /dashboards/overview
   */
  async getOverviewDashboard(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { startDate, endDate, compareWithPrevious } = req.query;

      const dashboard = await analyticsService.getOverviewDashboard(
        startDate ? new Date(startDate as string) : undefined,
        endDate ? new Date(endDate as string) : undefined,
        compareWithPrevious === 'true'
      );

      res.json({
        success: true,
        data: { dashboard },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Get operations dashboard
   * GET /dashboards/operations
   */
  async getOperationsDashboard(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { startDate, endDate, region, includeAlerts } = req.query;

      const dashboard = await analyticsService.getOperationsDashboard(
        startDate ? new Date(startDate as string) : undefined,
        endDate ? new Date(endDate as string) : undefined,
        region as string
      );

      res.json({
        success: true,
        data: { dashboard },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Get finance dashboard
   * GET /dashboards/finance
   */
  async getFinanceDashboard(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { startDate, endDate, currency, breakdown } = req.query;

      const dashboard = await analyticsService.getFinanceDashboard(
        startDate ? new Date(startDate as string) : undefined,
        endDate ? new Date(endDate as string) : undefined,
        currency as string
      );

      res.json({
        success: true,
        data: { dashboard },
      });
    } catch (error) {
      next(error);
    }
  },

  // ===========================================
  // REPORTS
  // ===========================================

  /**
   * Generate custom report
   * POST /reports/generate
   */
  async generateReport(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { reportType, startDate, endDate, filters, format, scheduledEmail, options } = req.body;

      const report = await analyticsService.generateReport(
        {
          reportType,
          startDate: new Date(startDate),
          endDate: new Date(endDate),
          filters,
          format,
          scheduledEmail,
          options,
        },
        req.user?.id
      );

      res.status(202).json({
        success: true,
        data: {
          reportId: report.id,
          status: report.status,
          reportType: report.reportType,
          format: report.format,
          period: {
            startDate: report.period.startDate.toISOString(),
            endDate: report.period.endDate.toISOString(),
          },
          estimatedCompletion: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
          downloadUrl: null,
        },
        message: 'Report generation has been queued',
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Get generated report
   * GET /reports/:id
   */
  async getReport(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;

      const report = await analyticsService.getReport(id);

      if (!report) {
        throw new AppError('Report not found', 404);
      }

      res.json({
        success: true,
        data: {
          report: {
            id: report.id,
            reportType: report.reportType,
            status: report.status,
            format: report.format,
            period: {
              startDate: report.period.startDate.toISOString(),
              endDate: report.period.endDate.toISOString(),
            },
            createdAt: report.createdAt.toISOString(),
            completedAt: report.completedAt?.toISOString(),
            downloadUrl: report.downloadUrl,
            expiresAt: report.expiresAt?.toISOString(),
            data: report.data,
            error: report.error,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * List reports
   * GET /reports
   */
  async listReports(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { page, limit, status, reportType, startDate, endDate } = req.query;

      const result = await analyticsService.listReports({
        page: page ? parseInt(page as string, 10) : undefined,
        limit: limit ? parseInt(limit as string, 10) : undefined,
        status: status as 'pending' | 'processing' | 'completed' | 'failed',
        reportType: reportType as any,
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
      });

      const pageNum = page ? parseInt(page as string, 10) : 1;
      const limitNum = limit ? parseInt(limit as string, 10) : 20;

      res.json({
        success: true,
        data: {
          reports: result.reports,
        },
        meta: {
          page: pageNum,
          limit: limitNum,
          total: result.total,
          totalPages: Math.ceil(result.total / limitNum),
        },
      });
    } catch (error) {
      next(error);
    }
  },
};

export default analyticsController;
