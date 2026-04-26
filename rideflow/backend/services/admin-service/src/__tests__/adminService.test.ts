import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { AdminService } from '../services/adminService';
import { AdminRole, AdminPermission } from '../types/index';

// Mock dependencies
jest.mock('bcryptjs');
jest.mock('jsonwebtoken');
jest.mock('uuid', () => ({
  v4: jest.fn(() => 'mock-uuid-1234'),
}));

// Mock Redis stores
const mockAdminStore = {
  getByEmail: jest.fn(),
  getById: jest.fn(),
  getAll: jest.fn(),
  save: jest.fn(),
  delete: jest.fn(),
  updateLastLogin: jest.fn(),
};

const mockPromotionStore = {
  getAll: jest.fn(),
  getById: jest.fn(),
  save: jest.fn(),
  delete: jest.fn(),
};

const mockTicketStore = {
  getAll: jest.fn(),
  getById: jest.fn(),
  save: jest.fn(),
  getMessages: jest.fn(),
  addMessage: jest.fn(),
};

const mockAuditStore = {
  log: jest.fn(),
  getRecent: jest.fn(),
};

jest.mock('../database/redis', () => ({
  adminStore: mockAdminStore,
  promotionStore: mockPromotionStore,
  ticketStore: mockTicketStore,
  auditStore: mockAuditStore,
  statsStore: {},
}));

// Mock statistics service
jest.mock('../services/statisticsService', () => ({
  statisticsService: {
    getDashboardStats: jest.fn(),
    getPeriodStats: jest.fn(),
    getRealTimeMetrics: jest.fn(),
    getServiceHealth: jest.fn(),
  },
}));

// Mock service clients
jest.mock('../services/serviceClients', () => ({
  serviceClients: {
    user: {
      getStats: jest.fn(),
      getUsers: jest.fn(),
      getUserDetails: jest.fn(),
      updateStatus: jest.fn(),
    },
    driver: {
      getStats: jest.fn(),
      getDrivers: jest.fn(),
      getDriverDetails: jest.fn(),
      updateStatus: jest.fn(),
    },
    ride: {
      getStats: jest.fn(),
      getRides: jest.fn(),
      getRideDetails: jest.fn(),
      cancelRide: jest.fn(),
    },
    payment: {
      getStats: jest.fn(),
    },
  },
}));

describe('AdminService', () => {
  let adminService: AdminService;
  const mockBcrypt = bcrypt as jest.Mocked<typeof bcrypt>;
  const mockJwt = jwt as jest.Mocked<typeof jwt>;

  beforeEach(() => {
    jest.clearAllMocks();
    adminService = new AdminService();

    mockBcrypt.hash = jest.fn().mockResolvedValue('hashed-password');
    mockBcrypt.compare = jest.fn().mockResolvedValue(true);
    mockJwt.sign = jest.fn().mockReturnValue('mock-jwt-token');
  });

  describe('createAdmin', () => {
    const validAdminData = {
      email: 'admin@example.com',
      password: 'SecureAdmin123!',
      name: 'Test Admin',
      role: AdminRole.ADMIN,
      createdBy: 'system',
    };

    it('should successfully create a new admin', async () => {
      mockAdminStore.getByEmail.mockResolvedValue(null);
      mockAdminStore.save.mockResolvedValue(undefined);

      const result = await adminService.createAdmin(validAdminData);

      expect(result).toBeDefined();
      expect(result.email).toBe(validAdminData.email);
      expect(result.name).toBe(validAdminData.name);
      expect(result.role).toBe(validAdminData.role);
      expect(mockBcrypt.hash).toHaveBeenCalledWith(validAdminData.password, 12);
    });

    it('should reject creation if email already exists', async () => {
      mockAdminStore.getByEmail.mockResolvedValue({
        id: 'existing-admin',
        email: validAdminData.email,
      });

      await expect(adminService.createAdmin(validAdminData))
        .rejects.toThrow('Email already registered');
    });

    it('should log the creation action', async () => {
      mockAdminStore.getByEmail.mockResolvedValue(null);
      mockAdminStore.save.mockResolvedValue(undefined);

      await adminService.createAdmin(validAdminData);

      expect(mockAuditStore.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'CREATE_ADMIN',
          resource: 'admin',
        })
      );
    });

    it('should set correct permissions based on role', async () => {
      mockAdminStore.getByEmail.mockResolvedValue(null);
      mockAdminStore.save.mockResolvedValue(undefined);

      const result = await adminService.createAdmin(validAdminData);

      expect(result.permissions).toBeDefined();
      expect(Array.isArray(result.permissions)).toBe(true);
    });
  });

  describe('login', () => {
    const loginCredentials = {
      email: 'admin@example.com',
      password: 'password123',
      ipAddress: '127.0.0.1',
      userAgent: 'test-agent',
    };

    const existingAdmin = {
      id: 'admin-123',
      email: 'admin@example.com',
      name: 'Test Admin',
      role: AdminRole.ADMIN,
      permissions: [AdminPermission.MANAGE_USERS],
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    it('should successfully login with valid credentials', async () => {
      mockAdminStore.getByEmail.mockResolvedValue(existingAdmin);
      mockBcrypt.compare.mockResolvedValue(true);

      const result = await adminService.login(
        loginCredentials.email,
        loginCredentials.password,
        loginCredentials.ipAddress,
        loginCredentials.userAgent
      );

      expect(result.admin).toBeDefined();
      expect(result.token).toBeDefined();
      expect(mockJwt.sign).toHaveBeenCalled();
    });

    it('should reject login with invalid email', async () => {
      mockAdminStore.getByEmail.mockResolvedValue(null);

      await expect(
        adminService.login(
          'wrong@example.com',
          loginCredentials.password,
          loginCredentials.ipAddress,
          loginCredentials.userAgent
        )
      ).rejects.toThrow('Invalid credentials');
    });

    it('should reject login with wrong password', async () => {
      mockAdminStore.getByEmail.mockResolvedValue(existingAdmin);
      mockBcrypt.compare.mockResolvedValue(false);

      await expect(
        adminService.login(
          loginCredentials.email,
          'wrong-password',
          loginCredentials.ipAddress,
          loginCredentials.userAgent
        )
      ).rejects.toThrow('Invalid credentials');
    });

    it('should reject login for inactive admin', async () => {
      mockAdminStore.getByEmail.mockResolvedValue({
        ...existingAdmin,
        isActive: false,
      });

      await expect(
        adminService.login(
          loginCredentials.email,
          loginCredentials.password,
          loginCredentials.ipAddress,
          loginCredentials.userAgent
        )
      ).rejects.toThrow('disabled');
    });

    it('should log successful login', async () => {
      mockAdminStore.getByEmail.mockResolvedValue(existingAdmin);
      mockBcrypt.compare.mockResolvedValue(true);

      await adminService.login(
        loginCredentials.email,
        loginCredentials.password,
        loginCredentials.ipAddress,
        loginCredentials.userAgent
      );

      expect(mockAuditStore.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'LOGIN',
          resource: 'session',
          ipAddress: loginCredentials.ipAddress,
        })
      );
    });

    it('should update last login timestamp', async () => {
      mockAdminStore.getByEmail.mockResolvedValue(existingAdmin);
      mockBcrypt.compare.mockResolvedValue(true);

      await adminService.login(
        loginCredentials.email,
        loginCredentials.password,
        loginCredentials.ipAddress,
        loginCredentials.userAgent
      );

      expect(mockAdminStore.updateLastLogin).toHaveBeenCalledWith(existingAdmin.id);
    });
  });

  describe('getAdmins', () => {
    it('should return all admins', async () => {
      const mockAdmins = [
        { id: 'admin-1', email: 'admin1@example.com', role: AdminRole.ADMIN },
        { id: 'admin-2', email: 'admin2@example.com', role: AdminRole.SUPPORT },
      ];
      mockAdminStore.getAll.mockResolvedValue(mockAdmins);

      const result = await adminService.getAdmins();

      expect(result).toEqual(mockAdmins);
      expect(mockAdminStore.getAll).toHaveBeenCalled();
    });
  });

  describe('updateAdmin', () => {
    const adminId = 'admin-123';
    const existingAdmin = {
      id: adminId,
      email: 'admin@example.com',
      name: 'Test Admin',
      role: AdminRole.ADMIN,
      permissions: [AdminPermission.MANAGE_USERS],
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    it('should successfully update admin', async () => {
      mockAdminStore.getById.mockResolvedValue(existingAdmin);
      mockAdminStore.save.mockResolvedValue(undefined);

      const updates = { name: 'Updated Name' };
      const result = await adminService.updateAdmin(adminId, updates, 'updater-123');

      expect(result.name).toBe(updates.name);
      expect(mockAdminStore.save).toHaveBeenCalled();
    });

    it('should reject update for non-existent admin', async () => {
      mockAdminStore.getById.mockResolvedValue(null);

      await expect(
        adminService.updateAdmin(adminId, { name: 'New Name' }, 'updater-123')
      ).rejects.toThrow('Admin not found');
    });

    it('should update permissions when role changes', async () => {
      mockAdminStore.getById.mockResolvedValue(existingAdmin);
      mockAdminStore.save.mockResolvedValue(undefined);

      const result = await adminService.updateAdmin(
        adminId,
        { role: AdminRole.SUPER_ADMIN },
        'updater-123'
      );

      expect(result.permissions).toBeDefined();
    });

    it('should log update action', async () => {
      mockAdminStore.getById.mockResolvedValue(existingAdmin);
      mockAdminStore.save.mockResolvedValue(undefined);

      await adminService.updateAdmin(adminId, { name: 'New Name' }, 'updater-123');

      expect(mockAuditStore.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'UPDATE_ADMIN',
          resource: 'admin',
          resourceId: adminId,
        })
      );
    });
  });

  describe('deleteAdmin', () => {
    it('should delete admin', async () => {
      mockAdminStore.delete.mockResolvedValue(undefined);

      await adminService.deleteAdmin('admin-to-delete', 'deleter-123');

      expect(mockAdminStore.delete).toHaveBeenCalledWith('admin-to-delete');
    });

    it('should prevent self-deletion', async () => {
      await expect(
        adminService.deleteAdmin('admin-123', 'admin-123')
      ).rejects.toThrow('Cannot delete your own account');
    });

    it('should log deletion', async () => {
      mockAdminStore.delete.mockResolvedValue(undefined);

      await adminService.deleteAdmin('admin-to-delete', 'deleter-123');

      expect(mockAuditStore.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'DELETE_ADMIN',
          resource: 'admin',
          resourceId: 'admin-to-delete',
        })
      );
    });
  });

  describe('Promotions', () => {
    describe('createPromotion', () => {
      const promotionData = {
        code: 'SUMMER20',
        type: 'percentage' as const,
        value: 20,
        minOrderAmount: 1000,
        maxDiscount: 500,
        validFrom: new Date(),
        validTo: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        isActive: true,
      };

      it('should create promotion successfully', async () => {
        mockPromotionStore.save.mockResolvedValue(undefined);

        const result = await adminService.createPromotion(promotionData, 'admin-123');

        expect(result.code).toBe(promotionData.code);
        expect(result.type).toBe(promotionData.type);
        expect(result.usageCount).toBe(0);
      });

      it('should log promotion creation', async () => {
        mockPromotionStore.save.mockResolvedValue(undefined);

        await adminService.createPromotion(promotionData, 'admin-123');

        expect(mockAuditStore.log).toHaveBeenCalledWith(
          expect.objectContaining({
            action: 'CREATE_PROMOTION',
            resource: 'promotion',
          })
        );
      });
    });

    describe('getPromotions', () => {
      it('should return all promotions', async () => {
        const mockPromotions = [
          { id: 'promo-1', code: 'PROMO1' },
          { id: 'promo-2', code: 'PROMO2' },
        ];
        mockPromotionStore.getAll.mockResolvedValue(mockPromotions);

        const result = await adminService.getPromotions();

        expect(result).toEqual(mockPromotions);
      });
    });

    describe('updatePromotion', () => {
      it('should update promotion', async () => {
        const existingPromo = {
          id: 'promo-123',
          code: 'OLDCODE',
          value: 10,
        };
        mockPromotionStore.getById.mockResolvedValue(existingPromo);
        mockPromotionStore.save.mockResolvedValue(undefined);

        const result = await adminService.updatePromotion(
          'promo-123',
          { value: 25 },
          'admin-123'
        );

        expect(result.value).toBe(25);
      });

      it('should throw for non-existent promotion', async () => {
        mockPromotionStore.getById.mockResolvedValue(null);

        await expect(
          adminService.updatePromotion('non-existent', { value: 25 }, 'admin-123')
        ).rejects.toThrow('Promotion not found');
      });
    });

    describe('deletePromotion', () => {
      it('should delete promotion', async () => {
        mockPromotionStore.delete.mockResolvedValue(undefined);

        await adminService.deletePromotion('promo-123', 'admin-123');

        expect(mockPromotionStore.delete).toHaveBeenCalledWith('promo-123');
      });
    });
  });

  describe('Support Tickets', () => {
    describe('getTickets', () => {
      it('should return tickets with filters', async () => {
        const mockTickets = [
          { id: 'ticket-1', status: 'open', priority: 'high' },
          { id: 'ticket-2', status: 'open', priority: 'low' },
          { id: 'ticket-3', status: 'closed', priority: 'high' },
        ];
        mockTicketStore.getAll.mockResolvedValue(mockTickets);

        const result = await adminService.getTickets({ status: 'open' });

        expect(result).toHaveLength(2);
        expect(result.every(t => t.status === 'open')).toBe(true);
      });

      it('should filter by priority', async () => {
        const mockTickets = [
          { id: 'ticket-1', status: 'open', priority: 'high' },
          { id: 'ticket-2', status: 'open', priority: 'low' },
        ];
        mockTicketStore.getAll.mockResolvedValue(mockTickets);

        const result = await adminService.getTickets({ priority: 'high' });

        expect(result).toHaveLength(1);
        expect(result[0].priority).toBe('high');
      });
    });

    describe('getTicketDetails', () => {
      it('should return ticket with messages', async () => {
        const mockTicket = { id: 'ticket-123', subject: 'Test' };
        const mockMessages = [
          { id: 'msg-1', message: 'Hello' },
          { id: 'msg-2', message: 'Response' },
        ];
        mockTicketStore.getById.mockResolvedValue(mockTicket);
        mockTicketStore.getMessages.mockResolvedValue(mockMessages);

        const result = await adminService.getTicketDetails('ticket-123');

        expect(result.ticket).toEqual(mockTicket);
        expect(result.messages).toEqual(mockMessages);
      });

      it('should throw for non-existent ticket', async () => {
        mockTicketStore.getById.mockResolvedValue(null);

        await expect(
          adminService.getTicketDetails('non-existent')
        ).rejects.toThrow('Ticket not found');
      });
    });

    describe('replyToTicket', () => {
      it('should add reply and update ticket status', async () => {
        const mockTicket = {
          id: 'ticket-123',
          status: 'open',
        };
        mockTicketStore.getById.mockResolvedValue(mockTicket);
        mockTicketStore.addMessage.mockResolvedValue(undefined);
        mockTicketStore.save.mockResolvedValue(undefined);

        const result = await adminService.replyToTicket(
          'ticket-123',
          'admin-123',
          'Admin Name',
          'This is a reply'
        );

        expect(result.message).toBe('This is a reply');
        expect(result.senderType).toBe('admin');
        expect(mockTicket.status).toBe('in_progress');
      });
    });

    describe('updateTicketStatus', () => {
      it('should update ticket status', async () => {
        const mockTicket = { id: 'ticket-123', status: 'open' };
        mockTicketStore.getById.mockResolvedValue(mockTicket);
        mockTicketStore.save.mockResolvedValue(undefined);

        const result = await adminService.updateTicketStatus(
          'ticket-123',
          'resolved',
          'admin-123'
        );

        expect(result.status).toBe('resolved');
      });
    });
  });

  describe('Audit Logs', () => {
    describe('getAuditLogs', () => {
      it('should return recent audit logs', async () => {
        const mockLogs = [
          { id: 'log-1', action: 'LOGIN' },
          { id: 'log-2', action: 'UPDATE_USER' },
        ];
        mockAuditStore.getRecent.mockResolvedValue(mockLogs);

        const result = await adminService.getAuditLogs(100);

        expect(result).toEqual(mockLogs);
        expect(mockAuditStore.getRecent).toHaveBeenCalledWith(100);
      });

      it('should use default limit', async () => {
        mockAuditStore.getRecent.mockResolvedValue([]);

        await adminService.getAuditLogs();

        expect(mockAuditStore.getRecent).toHaveBeenCalledWith(100);
      });
    });
  });
});
