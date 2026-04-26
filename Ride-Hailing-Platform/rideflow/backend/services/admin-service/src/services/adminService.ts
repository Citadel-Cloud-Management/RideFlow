import { v4 as uuidv4 } from 'uuid';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { logger } from '../config/logger';
import { config } from '../config/index';
import { getPermissionsForRole } from '../config/permissions';
import {
  AdminUser,
  AdminRole,
  AdminPermission,
  Promotion,
  SupportTicket,
  TicketMessage,
  AuditLog,


} from '../types/index';
import { DashboardStats, PeriodStats } from './statisticsService';
import {
  adminStore,
  promotionStore,
  ticketStore,
  auditStore,
  statsStore,
} from '../database/redis';
import { serviceClients } from './serviceClients';
import { statisticsService } from './statisticsService';

// Password storage (in production, use database)
const adminPasswords: Map<string, string> = new Map();

// ===========================================
// ADMIN SERVICE
// ===========================================

export class AdminService {
  // ===========================================
  // AUTHENTICATION
  // ===========================================

  async createAdmin(params: {
    email: string;
    password: string;
    name: string;
    role: AdminRole;
    createdBy: string;
  }): Promise<AdminUser> {
    const { email, password, name, role, createdBy } = params;

    // Check if email exists
    const existing = await adminStore.getByEmail(email);
    if (existing) {
      throw new Error('Email already registered');
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 12);

    const admin: AdminUser = {
      id: uuidv4(),
      email,
      name,
      role,
      permissions: getPermissionsForRole(role),
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    await adminStore.save(admin);
    adminPasswords.set(admin.id, hashedPassword);

    // Audit log
    await this.logAction({
      adminId: createdBy,
      adminName: 'System',
      action: 'CREATE_ADMIN',
      resource: 'admin',
      resourceId: admin.id,
      details: { email, role },
    });

    logger.info({ adminId: admin.id, email }, 'Admin created');

    return admin;
  }

  async login(email: string, password: string, ipAddress: string, userAgent: string): Promise<{
    admin: AdminUser;
    token: string;
  }> {
    const admin = await adminStore.getByEmail(email);
    if (!admin) {
      throw new Error('Invalid credentials');
    }

    if (!admin.isActive) {
      throw new Error('Account is disabled');
    }

    const hashedPassword = adminPasswords.get(admin.id);
    if (!hashedPassword) {
      throw new Error('Invalid credentials');
    }

    const isValid = await bcrypt.compare(password, hashedPassword);
    if (!isValid) {
      throw new Error('Invalid credentials');
    }

    // Update last login
    await adminStore.updateLastLogin(admin.id);

    // Generate token
    const token = jwt.sign(
      {
        adminId: admin.id,
        role: admin.role,
        permissions: admin.permissions,
      },
      config.jwt.adminSecret,
      { expiresIn: '24h' }
    );

    // Audit log
    await this.logAction({
      adminId: admin.id,
      adminName: admin.name,
      action: 'LOGIN',
      resource: 'session',
      ipAddress,
      userAgent,
    });

    logger.info({ adminId: admin.id }, 'Admin logged in');

    return { admin, token };
  }

  // ===========================================
  // DASHBOARD & STATISTICS
  // ===========================================

async getDashboardStats(forceRefresh = false): Promise<DashboardStats> {
    return statisticsService.getDashboardStats(forceRefresh);
  }

  async getPeriodStats(startDate: Date, endDate: Date, granularity: 'day' | 'week' | 'month' = 'day'): Promise<PeriodStats[]> {
    return statisticsService.getPeriodStats(startDate, endDate, granularity);
  }

  async getRealTimeMetrics() {
    return statisticsService.getRealTimeMetrics();
  }

  async getServiceHealth() {
    return statisticsService.getServiceHealth();
  }

  // ===========================================
  // USER MANAGEMENT
  // ===========================================

  async getUsers(params: {
    page: number;
    limit: number;
    search?: string;
    status?: string;
  }) {
    return serviceClients.user.getUsers(params);
  }

  async getUserDetails(userId: string) {
    return serviceClients.user.getUserDetails(userId);
  }

  async updateUserStatus(userId: string, status: string, reason: string, adminId: string) {
    const result = await serviceClients.user.updateStatus(userId, status, reason);

    await this.logAction({
      adminId,
      adminName: 'Admin',
      action: `USER_${status.toUpperCase()}`,
      resource: 'user',
      resourceId: userId,
      details: { status, reason },
    });

    return result;
  }

  // ===========================================
  // DRIVER MANAGEMENT
  // ===========================================

  async getDrivers(params: {
    page: number;
    limit: number;
    search?: string;
    status?: string;
  }) {
    return serviceClients.driver.getDrivers(params);
  }

  async getDriverDetails(driverId: string) {
    return serviceClients.driver.getDriverDetails(driverId);
  }

  async approveDriver(driverId: string, adminId: string) {
    const result = await serviceClients.driver.updateStatus(driverId, 'approved');

    await this.logAction({
      adminId,
      adminName: 'Admin',
      action: 'APPROVE_DRIVER',
      resource: 'driver',
      resourceId: driverId,
    });

    return result;
  }

  async suspendDriver(driverId: string, reason: string, adminId: string) {
    const result = await serviceClients.driver.updateStatus(driverId, 'suspended', reason);

    await this.logAction({
      adminId,
      adminName: 'Admin',
      action: 'SUSPEND_DRIVER',
      resource: 'driver',
      resourceId: driverId,
      details: { reason },
    });

    return result;
  }

  // ===========================================
  // RIDE MANAGEMENT
  // ===========================================

  async getRides(params: {
    page: number;
    limit: number;
    search?: string;
    status?: string;
    startDate?: string;
    endDate?: string;
  }) {
    return serviceClients.ride.getRides(params);
  }

  async getRideDetails(rideId: string) {
    return serviceClients.ride.getRideDetails(rideId);
  }

  async cancelRide(rideId: string, reason: string, adminId: string) {
    const result = await serviceClients.ride.cancelRide(rideId, reason);

    await this.logAction({
      adminId,
      adminName: 'Admin',
      action: 'CANCEL_RIDE',
      resource: 'ride',
      resourceId: rideId,
      details: { reason },
    });

    return result;
  }

  // ===========================================
  // PROMOTIONS
  // ===========================================

  async createPromotion(params: Omit<Promotion, 'id' | 'usageCount' | 'createdAt'>, adminId: string): Promise<Promotion> {
    const promotion: Promotion = {
      ...params,
      id: uuidv4(),
      usageCount: 0,
      createdAt: new Date(),
    };

    await promotionStore.save(promotion);

    await this.logAction({
      adminId,
      adminName: 'Admin',
      action: 'CREATE_PROMOTION',
      resource: 'promotion',
      resourceId: promotion.id,
      details: { code: promotion.code, type: promotion.type },
    });

    logger.info({ promotionId: promotion.id, code: promotion.code }, 'Promotion created');

    return promotion;
  }

  async getPromotions(): Promise<Promotion[]> {
    return promotionStore.getAll();
  }

  async updatePromotion(id: string, updates: Partial<Promotion>, adminId: string): Promise<Promotion> {
    const promotion = await promotionStore.getById(id);
    if (!promotion) {
      throw new Error('Promotion not found');
    }

    const updated = { ...promotion, ...updates };
    await promotionStore.save(updated);

    await this.logAction({
      adminId,
      adminName: 'Admin',
      action: 'UPDATE_PROMOTION',
      resource: 'promotion',
      resourceId: id,
      details: updates,
    });

    return updated;
  }

  async deletePromotion(id: string, adminId: string): Promise<void> {
    await promotionStore.delete(id);

    await this.logAction({
      adminId,
      adminName: 'Admin',
      action: 'DELETE_PROMOTION',
      resource: 'promotion',
      resourceId: id,
    });
  }

  // ===========================================
  // SUPPORT TICKETS
  // ===========================================

  async getTickets(params: {
    status?: string;
    priority?: string;
    limit?: number;
  }): Promise<SupportTicket[]> {
    const tickets = await ticketStore.getAll(params.limit || 50);

    return tickets.filter((t) => {
      if (params.status && t.status !== params.status) return false;
      if (params.priority && t.priority !== params.priority) return false;
      return true;
    });
  }

  async getTicketDetails(ticketId: string): Promise<{
    ticket: SupportTicket;
    messages: TicketMessage[];
  }> {
    const ticket = await ticketStore.getById(ticketId);
    if (!ticket) {
      throw new Error('Ticket not found');
    }

    const messages = await ticketStore.getMessages(ticketId);

    return { ticket, messages };
  }

  async replyToTicket(
    ticketId: string,
    adminId: string,
    adminName: string,
    message: string
  ): Promise<TicketMessage> {
    const ticket = await ticketStore.getById(ticketId);
    if (!ticket) {
      throw new Error('Ticket not found');
    }

    const ticketMessage: TicketMessage = {
      id: uuidv4(),
      ticketId,
      senderId: adminId,
      senderName: adminName,
      senderType: 'admin',
      message,
      createdAt: new Date(),
    };

    await ticketStore.addMessage(ticketMessage);

    // Update ticket status
    ticket.status = 'in_progress';
    ticket.assignedTo = adminId;
    ticket.updatedAt = new Date();
    await ticketStore.save(ticket);

    return ticketMessage;
  }

  async updateTicketStatus(
    ticketId: string,
    status: SupportTicket['status'],
    adminId: string
  ): Promise<SupportTicket> {
    const ticket = await ticketStore.getById(ticketId);
    if (!ticket) {
      throw new Error('Ticket not found');
    }

    ticket.status = status;
    ticket.updatedAt = new Date();
    await ticketStore.save(ticket);

    await this.logAction({
      adminId,
      adminName: 'Admin',
      action: 'UPDATE_TICKET_STATUS',
      resource: 'ticket',
      resourceId: ticketId,
      details: { status },
    });

    return ticket;
  }

  // ===========================================
  // AUDIT LOGS
  // ===========================================

  async logAction(params: {
    adminId: string;
    adminName: string;
    action: string;
    resource: string;
    resourceId?: string;
    details?: Record<string, any>;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<void> {
    const log: AuditLog = {
      id: uuidv4(),
      adminId: params.adminId,
      adminName: params.adminName,
      action: params.action,
      resource: params.resource,
      resourceId: params.resourceId,
      details: params.details,
      ipAddress: params.ipAddress || 'unknown',
      userAgent: params.userAgent || 'unknown',
      createdAt: new Date(),
    };

    await auditStore.log(log);
  }

  async getAuditLogs(limit = 100): Promise<AuditLog[]> {
    return auditStore.getRecent(limit);
  }

  // ===========================================
  // ADMIN MANAGEMENT
  // ===========================================

  async getAdmins(): Promise<AdminUser[]> {
    return adminStore.getAll();
  }

  async updateAdmin(id: string, updates: Partial<AdminUser>, adminId: string): Promise<AdminUser> {
    const admin = await adminStore.getById(id);
    if (!admin) {
      throw new Error('Admin not found');
    }

    const updated: AdminUser = {
      ...admin,
      ...updates,
      updatedAt: new Date(),
    };

    // Update permissions if role changed
    if (updates.role && updates.role !== admin.role) {
      updated.permissions = getPermissionsForRole(updates.role);
    }

    await adminStore.save(updated);

    await this.logAction({
      adminId,
      adminName: 'Admin',
      action: 'UPDATE_ADMIN',
      resource: 'admin',
      resourceId: id,
      details: updates,
    });

    return updated;
  }

  async deleteAdmin(id: string, adminId: string): Promise<void> {
    if (id === adminId) {
      throw new Error('Cannot delete your own account');
    }

    await adminStore.delete(id);
    adminPasswords.delete(id);

    await this.logAction({
      adminId,
      adminName: 'Admin',
      action: 'DELETE_ADMIN',
      resource: 'admin',
      resourceId: id,
    });
  }
}

export const adminService = new AdminService();

// Create default super admin on startup (ONLY when explicitly enabled)
// SECURITY: Disabled by default. Use secure provisioning in production.
(async () => {
  const enableDefaultAdmin = process.env.ENABLE_DEFAULT_ADMIN === 'true';
  const defaultAdminEmail = process.env.DEFAULT_ADMIN_EMAIL || 'admin@rideflow.com';
  const defaultAdminPassword = process.env.DEFAULT_ADMIN_PASSWORD;

  if (!enableDefaultAdmin) {
    logger.info('Default admin creation disabled. Set ENABLE_DEFAULT_ADMIN=true to enable.');
    return;
  }

  if (!defaultAdminPassword || defaultAdminPassword.length < 12) {
    logger.error('DEFAULT_ADMIN_PASSWORD must be set (min 12 chars) when ENABLE_DEFAULT_ADMIN=true');
    return;
  }

  const existingAdmin = await adminStore.getByEmail(defaultAdminEmail);
  if (!existingAdmin) {
    try {
      await adminService.createAdmin({
        email: defaultAdminEmail,
        password: defaultAdminPassword,
        name: 'Super Admin',
        role: AdminRole.SUPER_ADMIN,
        createdBy: 'system',
      });
      logger.warn({
        email: defaultAdminEmail,
        timestamp: new Date().toISOString(),
      }, 'SECURITY WARNING: Default admin account created. Disable ENABLE_DEFAULT_ADMIN in production.');
    } catch (error) {
      logger.error({ error }, 'Failed to create default admin');
    }
  }
})();
