import { Router, Request, Response, NextFunction } from 'express';
import { adminService } from '../services/adminService';
import { adminAuthMiddleware, requirePermission, requireRole } from '../middleware/auth';
import { logger } from '../config/logger';
import { AdminPermission, AdminRole } from '../types/index';
import {
  standardAdminRateLimit,
  sensitiveOperationsRateLimit,
  bulkOperationsRateLimit,
  loginRateLimit,
  adminManagementRateLimit,
} from '../middleware/rateLimit';

const router = Router();

// ===========================================
// AUTHENTICATION
// ===========================================

/**
 * Admin login
 * POST /api/v1/admin/auth/login
 * Rate limit: 5 requests per 15 minutes
 */
router.post('/auth/login', loginRateLimit, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        error: 'Email and password are required',
      });
    }

    const result = await adminService.login(
      email,
      password,
      req.ip || 'unknown',
      req.headers['user-agent'] || 'unknown'
    );

    res.json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    if (error.message.includes('Invalid') || error.message.includes('disabled')) {
      return res.status(401).json({
        success: false,
        error: error.message,
      });
    }
    next(error);
  }
});

/**
 * Get current admin profile
 * GET /api/v1/admin/auth/me
 * Requires: Admin authentication
 */
router.get('/auth/me', adminAuthMiddleware, async (req: Request, res: Response) => {
  res.json({
    success: true,
    data: {
      admin: {
        id: req.admin?.id,
        role: req.admin?.role,
        permissions: req.admin?.permissions,
      },
    },
  });
});

// ===========================================
// DASHBOARD
// ===========================================

/**
 * Get dashboard stats
 * GET /api/v1/admin/dashboard/stats
 * Rate limit: Standard (100 requests per 15 minutes)
 */
router.get('/dashboard/stats', standardAdminRateLimit, requirePermission(AdminPermission.VIEW_ANALYTICS), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const stats = await adminService.getDashboardStats();

    res.json({
      success: true,
      data: { stats },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Get period stats
 * GET /api/v1/admin/dashboard/period-stats
 * Rate limit: Standard (100 requests per 15 minutes)
 */
router.get('/dashboard/period-stats', standardAdminRateLimit, requirePermission(AdminPermission.VIEW_ANALYTICS), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { startDate, endDate } = req.query;

    const stats = await adminService.getPeriodStats(
      startDate ? new Date(startDate as string) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
      endDate ? new Date(endDate as string) : new Date()
    );

    res.json({
      success: true,
      data: { stats },
    });
  } catch (error) {
    next(error);
  }
});

// ===========================================
// USER MANAGEMENT
// ===========================================

/**
 * Get users
 * GET /api/v1/admin/users
 * Rate limit: Standard (100 requests per 15 minutes)
 */
router.get('/users', standardAdminRateLimit, requirePermission(AdminPermission.VIEW_USERS), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { page = '1', limit = '20', search, status } = req.query;

    const result = await adminService.getUsers({
      page: parseInt(page as string, 10),
      limit: parseInt(limit as string, 10),
      search: search as string,
      status: status as string,
    });

    res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Get user details
 * GET /api/v1/admin/users/:userId
 * Rate limit: Standard (100 requests per 15 minutes)
 */
router.get('/users/:userId', standardAdminRateLimit, requirePermission(AdminPermission.VIEW_USERS), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { userId } = req.params;
    const user = await adminService.getUserDetails(userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        error: 'User not found',
      });
    }

    res.json({
      success: true,
      data: { user },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Update user status
 * PATCH /api/v1/admin/users/:userId/status
 * Rate limit: Sensitive (20 requests per 15 minutes)
 */
router.patch('/users/:userId/status', sensitiveOperationsRateLimit, requirePermission(AdminPermission.BAN_USERS), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { userId } = req.params;
    const { status, reason } = req.body;

    await adminService.updateUserStatus(userId, status, reason, req.admin!.id);

    res.json({
      success: true,
      message: `User status updated to ${status}`,
    });
  } catch (error) {
    next(error);
  }
});

// ===========================================
// DRIVER MANAGEMENT
// ===========================================

/**
 * Get drivers
 * GET /api/v1/admin/drivers
 * Rate limit: Standard (100 requests per 15 minutes)
 */
router.get('/drivers', standardAdminRateLimit, requirePermission(AdminPermission.VIEW_DRIVERS), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { page = '1', limit = '20', search, status } = req.query;

    const result = await adminService.getDrivers({
      page: parseInt(page as string, 10),
      limit: parseInt(limit as string, 10),
      search: search as string,
      status: status as string,
    });

    res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Get driver details
 * GET /api/v1/admin/drivers/:driverId
 * Rate limit: Standard (100 requests per 15 minutes)
 */
router.get('/drivers/:driverId', standardAdminRateLimit, requirePermission(AdminPermission.VIEW_DRIVERS), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { driverId } = req.params;
    const driver = await adminService.getDriverDetails(driverId);

    if (!driver) {
      return res.status(404).json({
        success: false,
        error: 'Driver not found',
      });
    }

    res.json({
      success: true,
      data: { driver },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Approve driver
 * POST /api/v1/admin/drivers/:driverId/approve
 * Rate limit: Sensitive (20 requests per 15 minutes)
 */
router.post('/drivers/:driverId/approve', sensitiveOperationsRateLimit, requirePermission(AdminPermission.APPROVE_DRIVERS), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { driverId } = req.params;
    await adminService.approveDriver(driverId, req.admin!.id);

    res.json({
      success: true,
      message: 'Driver approved',
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Suspend driver
 * POST /api/v1/admin/drivers/:driverId/suspend
 * Rate limit: Sensitive (20 requests per 15 minutes)
 */
router.post('/drivers/:driverId/suspend', sensitiveOperationsRateLimit, requirePermission(AdminPermission.SUSPEND_DRIVERS), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { driverId } = req.params;
    const { reason } = req.body;

    await adminService.suspendDriver(driverId, reason, req.admin!.id);

    res.json({
      success: true,
      message: 'Driver suspended',
    });
  } catch (error) {
    next(error);
  }
});

// ===========================================
// RIDE MANAGEMENT
// ===========================================

/**
 * Get rides
 * GET /api/v1/admin/rides
 * Rate limit: Standard (100 requests per 15 minutes)
 */
router.get('/rides', standardAdminRateLimit, requirePermission(AdminPermission.VIEW_RIDES), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { page = '1', limit = '20', search, status, startDate, endDate } = req.query;

    const result = await adminService.getRides({
      page: parseInt(page as string, 10),
      limit: parseInt(limit as string, 10),
      search: search as string,
      status: status as string,
      startDate: startDate as string,
      endDate: endDate as string,
    });

    res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Get ride details
 * GET /api/v1/admin/rides/:rideId
 * Rate limit: Standard (100 requests per 15 minutes)
 */
router.get('/rides/:rideId', standardAdminRateLimit, requirePermission(AdminPermission.VIEW_RIDES), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { rideId } = req.params;
    const ride = await adminService.getRideDetails(rideId);

    if (!ride) {
      return res.status(404).json({
        success: false,
        error: 'Ride not found',
      });
    }

    res.json({
      success: true,
      data: { ride },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Cancel ride
 * POST /api/v1/admin/rides/:rideId/cancel
 * Rate limit: Sensitive (20 requests per 15 minutes)
 */
router.post('/rides/:rideId/cancel', sensitiveOperationsRateLimit, requirePermission(AdminPermission.CANCEL_RIDES), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { rideId } = req.params;
    const { reason } = req.body;

    await adminService.cancelRide(rideId, reason, req.admin!.id);

    res.json({
      success: true,
      message: 'Ride cancelled',
    });
  } catch (error) {
    next(error);
  }
});

// ===========================================
// PROMOTIONS
// ===========================================

/**
 * Get promotions
 * GET /api/v1/admin/promotions
 * Rate limit: Standard (100 requests per 15 minutes)
 */
router.get('/promotions', standardAdminRateLimit, requirePermission(AdminPermission.MANAGE_PROMOTIONS), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const promotions = await adminService.getPromotions();

    res.json({
      success: true,
      data: { promotions },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Create promotion
 * POST /api/v1/admin/promotions
 * Rate limit: Sensitive (20 requests per 15 minutes)
 */
router.post('/promotions', sensitiveOperationsRateLimit, requirePermission(AdminPermission.MANAGE_PROMOTIONS), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const promotion = await adminService.createPromotion(req.body, req.admin!.id);

    res.status(201).json({
      success: true,
      data: { promotion },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Update promotion
 * PATCH /api/v1/admin/promotions/:promotionId
 * Rate limit: Sensitive (20 requests per 15 minutes)
 */
router.patch('/promotions/:promotionId', sensitiveOperationsRateLimit, requirePermission(AdminPermission.MANAGE_PROMOTIONS), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { promotionId } = req.params;
    const promotion = await adminService.updatePromotion(promotionId, req.body, req.admin!.id);

    res.json({
      success: true,
      data: { promotion },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Delete promotion
 * DELETE /api/v1/admin/promotions/:promotionId
 * Rate limit: Sensitive (20 requests per 15 minutes)
 */
router.delete('/promotions/:promotionId', sensitiveOperationsRateLimit, requirePermission(AdminPermission.MANAGE_PROMOTIONS), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { promotionId } = req.params;
    await adminService.deletePromotion(promotionId, req.admin!.id);

    res.json({
      success: true,
      message: 'Promotion deleted',
    });
  } catch (error) {
    next(error);
  }
});

// ===========================================
// SUPPORT TICKETS
// ===========================================

/**
 * Get tickets
 * GET /api/v1/admin/tickets
 * Rate limit: Standard (100 requests per 15 minutes)
 */
router.get('/tickets', standardAdminRateLimit, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { status, priority, limit } = req.query;

    const tickets = await adminService.getTickets({
      status: status as string,
      priority: priority as string,
      limit: limit ? parseInt(limit as string, 10) : undefined,
    });

    res.json({
      success: true,
      data: { tickets },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Get ticket details
 * GET /api/v1/admin/tickets/:ticketId
 * Rate limit: Standard (100 requests per 15 minutes)
 */
router.get('/tickets/:ticketId', standardAdminRateLimit, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { ticketId } = req.params;
    const result = await adminService.getTicketDetails(ticketId);

    res.json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    if (error.message.includes('not found')) {
      return res.status(404).json({
        success: false,
        error: error.message,
      });
    }
    next(error);
  }
});

/**
 * Reply to ticket
 * POST /api/v1/admin/tickets/:ticketId/reply
 * Rate limit: Standard (100 requests per 15 minutes)
 */
router.post('/tickets/:ticketId/reply', standardAdminRateLimit, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { ticketId } = req.params;
    const { message } = req.body;

    const reply = await adminService.replyToTicket(
      ticketId,
      req.admin!.id,
      'Admin', // Would get from admin profile
      message
    );

    res.json({
      success: true,
      data: { message: reply },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Update ticket status
 * PATCH /api/v1/admin/tickets/:ticketId/status
 * Rate limit: Sensitive (20 requests per 15 minutes)
 */
router.patch('/tickets/:ticketId/status', sensitiveOperationsRateLimit, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { ticketId } = req.params;
    const { status } = req.body;

    const ticket = await adminService.updateTicketStatus(ticketId, status, req.admin!.id);

    res.json({
      success: true,
      data: { ticket },
    });
  } catch (error) {
    next(error);
  }
});

// ===========================================
// AUDIT LOGS
// ===========================================

/**
 * Get audit logs
 * GET /api/v1/admin/audit-logs
 * Rate limit: Standard (100 requests per 15 minutes)
 */
router.get('/audit-logs', standardAdminRateLimit, requirePermission(AdminPermission.VIEW_LOGS), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { limit = '100' } = req.query;
    const logs = await adminService.getAuditLogs(parseInt(limit as string, 10));

    res.json({
      success: true,
      data: { logs },
    });
  } catch (error) {
    next(error);
  }
});

// ===========================================
// ADMIN MANAGEMENT
// ===========================================

/**
 * Get admins
 * GET /api/v1/admin/admins
 * Rate limit: Standard (100 requests per 15 minutes)
 */
router.get('/admins', standardAdminRateLimit, requirePermission(AdminPermission.MANAGE_ADMINS), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const admins = await adminService.getAdmins();

    res.json({
      success: true,
      data: { admins },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Create admin
 * POST /api/v1/admin/admins
 * Rate limit: Admin Management (5 requests per 15 minutes)
 */
router.post('/admins', adminManagementRateLimit, requireRole(AdminRole.SUPER_ADMIN), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email, password, name, role } = req.body;

    const admin = await adminService.createAdmin({
      email,
      password,
      name,
      role,
      createdBy: req.admin!.id,
    });

    res.status(201).json({
      success: true,
      data: { admin },
    });
  } catch (error: any) {
    if (error.message.includes('already registered')) {
      return res.status(409).json({
        success: false,
        error: error.message,
      });
    }
    next(error);
  }
});

/**
 * Update admin
 * PATCH /api/v1/admin/admins/:adminId
 * Rate limit: Admin Management (5 requests per 15 minutes)
 */
router.patch('/admins/:adminId', adminManagementRateLimit, requireRole(AdminRole.SUPER_ADMIN), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { adminId } = req.params;
    const admin = await adminService.updateAdmin(adminId, req.body, req.admin!.id);

    res.json({
      success: true,
      data: { admin },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Delete admin
 * DELETE /api/v1/admin/admins/:adminId
 * Rate limit: Admin Management (5 requests per 15 minutes)
 */
router.delete('/admins/:adminId', adminManagementRateLimit, requireRole(AdminRole.SUPER_ADMIN), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { adminId } = req.params;
    await adminService.deleteAdmin(adminId, req.admin!.id);

    res.json({
      success: true,
      message: 'Admin deleted',
    });
  } catch (error: any) {
    if (error.message.includes('Cannot delete')) {
      return res.status(400).json({
        success: false,
        error: error.message,
      });
    }
    next(error);
  }
});

export default router;
