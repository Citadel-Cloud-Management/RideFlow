import { describe, it, expect, vi, beforeEach } from 'vitest';
import { userService } from '../services/userService';
import { prisma } from '../database/prisma';

// Mock Prisma client
vi.mock('../database/prisma', () => ({
  prisma: {
    user: {
      create: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      count: vi.fn(),
    },
    profile: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
      update: vi.fn(),
    },
    favorite: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
      updateMany: vi.fn(),
    },
    address: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
      updateMany: vi.fn(),
    },
    userPreference: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      upsert: vi.fn(),
      deleteMany: vi.fn(),
    },
    notificationSetting: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
    },
    emergencyContact: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
      updateMany: vi.fn(),
    },
  },
}));

// Mock logger
vi.mock('../utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('UserService - CRUD Operations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('create', () => {
    it('should create a new user with default profile and notification settings', async () => {
      const mockUser = {
        id: 'user-123',
        email: 'test@example.com',
        phone: '+2348012345678',
        firstName: 'John',
        lastName: 'Doe',
        role: 'rider',
        status: 'active',
        profilePhotoUrl: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      (prisma.user.create as any).mockResolvedValue(mockUser);

      const result = await userService.create({
        email: 'test@example.com',
        phone: '+2348012345678',
        firstName: 'John',
        lastName: 'Doe',
      });

      expect(result).toEqual(mockUser);
      expect(prisma.user.create).toHaveBeenCalledWith({
        data: {
          email: 'test@example.com',
          phone: '+2348012345678',
          firstName: 'John',
          lastName: 'Doe',
          role: 'rider',
          profilePhotoUrl: undefined,
          profile: {
            create: {},
          },
          notifications: {
            create: {},
          },
        },
      });
    });

    it('should create user with custom role', async () => {
      const mockUser = {
        id: 'user-456',
        email: 'driver@example.com',
        firstName: 'Jane',
        lastName: 'Driver',
        role: 'driver',
        status: 'active',
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      (prisma.user.create as any).mockResolvedValue(mockUser);

      const result = await userService.create({
        email: 'driver@example.com',
        firstName: 'Jane',
        lastName: 'Driver',
        role: 'driver',
      });

      expect(result.role).toBe('driver');
    });
  });

  describe('findById', () => {
    it('should find user by ID with profile', async () => {
      const mockUser = {
        id: 'user-123',
        email: 'test@example.com',
        firstName: 'John',
        lastName: 'Doe',
        deletedAt: null,
        profile: {
          id: 'profile-123',
          userId: 'user-123',
          bio: 'Test bio',
          rating: 4.5,
        },
      };

      (prisma.user.findFirst as any).mockResolvedValue(mockUser);

      const result = await userService.findById('user-123');

      expect(result).toEqual(mockUser);
      expect(prisma.user.findFirst).toHaveBeenCalledWith({
        where: {
          id: 'user-123',
          deletedAt: null,
        },
        include: {
          profile: true,
        },
      });
    });

    it('should return null for non-existent user', async () => {
      (prisma.user.findFirst as any).mockResolvedValue(null);

      const result = await userService.findById('non-existent');

      expect(result).toBeNull();
    });

    it('should not find soft-deleted users', async () => {
      (prisma.user.findFirst as any).mockResolvedValue(null);

      await userService.findById('deleted-user');

      expect(prisma.user.findFirst).toHaveBeenCalledWith({
        where: {
          id: 'deleted-user',
          deletedAt: null,
        },
        include: {
          profile: true,
        },
      });
    });
  });

  describe('update', () => {
    it('should update user information', async () => {
      const updatedUser = {
        id: 'user-123',
        email: 'newemail@example.com',
        firstName: 'John',
        lastName: 'Updated',
        phone: '+2348012345678',
      };

      (prisma.user.update as any).mockResolvedValue(updatedUser);

      const result = await userService.update('user-123', {
        email: 'newemail@example.com',
        lastName: 'Updated',
      });

      expect(result).toEqual(updatedUser);
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-123' },
        data: {
          email: 'newemail@example.com',
          lastName: 'Updated',
        },
      });
    });

    it('should return null on update error', async () => {
      (prisma.user.update as any).mockRejectedValue(new Error('Update failed'));

      const result = await userService.update('user-123', { firstName: 'Test' });

      expect(result).toBeNull();
    });
  });

  describe('delete', () => {
    it('should soft delete user', async () => {
      const deletedUser = {
        id: 'user-123',
        status: 'inactive',
        deletedAt: new Date(),
      };

      (prisma.user.update as any).mockResolvedValue(deletedUser);

      await userService.delete('user-123');

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-123' },
        data: {
          deletedAt: expect.any(Date),
          status: 'inactive',
        },
      });
    });
  });

  describe('hardDelete', () => {
    it('should permanently delete user', async () => {
      (prisma.user.delete as any).mockResolvedValue({});

      await userService.hardDelete('user-123');

      expect(prisma.user.delete).toHaveBeenCalledWith({
        where: { id: 'user-123' },
      });
    });
  });
});

describe('UserService - Batch Operations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getUsersByIds', () => {
    it('should fetch multiple users by IDs', async () => {
      const mockUsers = [
        { id: 'user-1', email: 'user1@test.com', firstName: 'User', lastName: 'One', role: 'rider', status: 'active', createdAt: new Date() },
        { id: 'user-2', email: 'user2@test.com', firstName: 'User', lastName: 'Two', role: 'rider', status: 'active', createdAt: new Date() },
      ];

      (prisma.user.findMany as any).mockResolvedValue(mockUsers);

      const result = await userService.getUsersByIds(['user-1', 'user-2', 'user-3']);

      expect(result).toHaveLength(2);
      expect(result[0].id).toBe('user-1');
      expect(result[1].id).toBe('user-2');
    });

    it('should return empty array for empty input', async () => {
      const result = await userService.getUsersByIds([]);

      expect(result).toEqual([]);
      expect(prisma.user.findMany).not.toHaveBeenCalled();
    });

    it('should return users in same order as input IDs', async () => {
      const mockUsers = [
        { id: 'user-2', email: 'user2@test.com', firstName: 'User', lastName: 'Two', role: 'rider', status: 'active', createdAt: new Date() },
        { id: 'user-1', email: 'user1@test.com', firstName: 'User', lastName: 'One', role: 'rider', status: 'active', createdAt: new Date() },
      ];

      (prisma.user.findMany as any).mockResolvedValue(mockUsers);

      const result = await userService.getUsersByIds(['user-1', 'user-2']);

      expect(result[0].id).toBe('user-1');
      expect(result[1].id).toBe('user-2');
    });
  });

  describe('getUsersByIdsWithNulls', () => {
    it('should preserve null for missing users', async () => {
      const mockUsers = [
        { id: 'user-1', email: 'user1@test.com', firstName: 'User', lastName: 'One', role: 'rider', status: 'active', createdAt: new Date() },
      ];

      (prisma.user.findMany as any).mockResolvedValue(mockUsers);

      const result = await userService.getUsersByIdsWithNulls(['user-1', 'user-missing', 'user-2']);

      expect(result).toHaveLength(3);
      expect(result[0]?.id).toBe('user-1');
      expect(result[1]).toBeNull();
      expect(result[2]).toBeNull();
    });
  });
});

describe('UserService - Profile Operations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('updateProfile', () => {
    it('should update existing profile', async () => {
      const mockProfile = {
        id: 'profile-123',
        userId: 'user-123',
        bio: 'Updated bio',
        dateOfBirth: new Date('1990-01-01'),
        gender: 'male',
      };

      (prisma.profile.upsert as any).mockResolvedValue(mockProfile);

      const result = await userService.updateProfile('user-123', {
        bio: 'Updated bio',
        dateOfBirth: new Date('1990-01-01'),
        gender: 'male',
      });

      expect(result).toEqual(mockProfile);
      expect(prisma.profile.upsert).toHaveBeenCalled();
    });
  });

  describe('updateRating', () => {
    it('should calculate and update average rating', async () => {
      const existingProfile = {
        id: 'profile-123',
        userId: 'user-123',
        rating: 4.5,
        ratingsCount: 10,
      };

      const updatedProfile = {
        ...existingProfile,
        rating: 4.55,
        ratingsCount: 11,
      };

      (prisma.profile.findUnique as any).mockResolvedValue(existingProfile);
      (prisma.profile.update as any).mockResolvedValue(updatedProfile);

      const result = await userService.updateRating('user-123', 5);

      // (4.5 * 10 + 5) / 11 = 4.55
      expect(result.rating).toBe(4.55);
      expect(result.ratingsCount).toBe(11);
    });

    it('should throw error if profile not found', async () => {
      (prisma.profile.findUnique as any).mockResolvedValue(null);

      await expect(userService.updateRating('user-123', 5)).rejects.toThrow('Profile not found');
    });
  });

  describe('incrementRideCount', () => {
    it('should increment total rides', async () => {
      (prisma.profile.update as any).mockResolvedValue({});

      await userService.incrementRideCount('user-123');

      expect(prisma.profile.update).toHaveBeenCalledWith({
        where: { userId: 'user-123' },
        data: {
          totalRides: { increment: 1 },
        },
      });
    });
  });
});

describe('UserService - Favorites Operations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getFavorites', () => {
    it('should return user favorites sorted by default first', async () => {
      const mockFavorites = [
        { id: 'fav-1', name: 'Home', isDefault: true, createdAt: new Date('2024-01-01') },
        { id: 'fav-2', name: 'Work', isDefault: false, createdAt: new Date('2024-01-02') },
      ];

      (prisma.favorite.findMany as any).mockResolvedValue(mockFavorites);

      const result = await userService.getFavorites('user-123');

      expect(result).toEqual(mockFavorites);
      expect(prisma.favorite.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-123' },
        orderBy: [
          { isDefault: 'desc' },
          { createdAt: 'desc' },
        ],
      });
    });
  });

  describe('addFavorite', () => {
    it('should add a favorite location', async () => {
      const newFavorite = {
        id: 'fav-123',
        userId: 'user-123',
        name: 'Home',
        address: '123 Main St',
        latitude: 6.5244,
        longitude: 3.3792,
        type: 'home',
        isDefault: false,
      };

      (prisma.favorite.create as any).mockResolvedValue(newFavorite);

      const result = await userService.addFavorite('user-123', {
        name: 'Home',
        address: '123 Main St',
        latitude: 6.5244,
        longitude: 3.3792,
        type: 'home',
      });

      expect(result).toEqual(newFavorite);
    });

    it('should unset other defaults when setting as default', async () => {
      const newFavorite = {
        id: 'fav-123',
        userId: 'user-123',
        name: 'New Home',
        type: 'home',
        isDefault: true,
      };

      (prisma.favorite.updateMany as any).mockResolvedValue({});
      (prisma.favorite.create as any).mockResolvedValue(newFavorite);

      await userService.addFavorite('user-123', {
        name: 'New Home',
        address: '123 Main St',
        latitude: 6.5244,
        longitude: 3.3792,
        type: 'home',
        isDefault: true,
      });

      expect(prisma.favorite.updateMany).toHaveBeenCalledWith({
        where: {
          userId: 'user-123',
          type: 'home',
          isDefault: true,
        },
        data: { isDefault: false },
      });
    });
  });

  describe('removeFavorite', () => {
    it('should remove a favorite', async () => {
      (prisma.favorite.deleteMany as any).mockResolvedValue({});

      await userService.removeFavorite('user-123', 'fav-456');

      expect(prisma.favorite.deleteMany).toHaveBeenCalledWith({
        where: {
          id: 'fav-456',
          userId: 'user-123',
        },
      });
    });
  });

  describe('getDefaultFavorite', () => {
    it('should get default favorite of specific type', async () => {
      const mockFavorite = {
        id: 'fav-123',
        name: 'Home',
        type: 'home',
        isDefault: true,
      };

      (prisma.favorite.findFirst as any).mockResolvedValue(mockFavorite);

      const result = await userService.getDefaultFavorite('user-123', 'home');

      expect(result).toEqual(mockFavorite);
      expect(prisma.favorite.findFirst).toHaveBeenCalledWith({
        where: {
          userId: 'user-123',
          type: 'home',
          isDefault: true,
        },
      });
    });
  });
});

describe('UserService - Emergency Contacts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('addEmergencyContact', () => {
    it('should add emergency contact', async () => {
      const newContact = {
        id: 'contact-123',
        userId: 'user-123',
        name: 'Mom',
        phone: '+2348012345678',
        isPrimary: false,
      };

      (prisma.emergencyContact.create as any).mockResolvedValue(newContact);

      const result = await userService.addEmergencyContact('user-123', {
        name: 'Mom',
        phone: '+2348012345678',
      });

      expect(result).toEqual(newContact);
    });

    it('should unset other primary contacts when setting as primary', async () => {
      const newContact = {
        id: 'contact-123',
        userId: 'user-123',
        name: 'Dad',
        phone: '+2348012345678',
        isPrimary: true,
      };

      (prisma.emergencyContact.updateMany as any).mockResolvedValue({});
      (prisma.emergencyContact.create as any).mockResolvedValue(newContact);

      await userService.addEmergencyContact('user-123', {
        name: 'Dad',
        phone: '+2348012345678',
        isPrimary: true,
      });

      expect(prisma.emergencyContact.updateMany).toHaveBeenCalledWith({
        where: {
          userId: 'user-123',
          isPrimary: true,
        },
        data: { isPrimary: false },
      });
    });
  });

  describe('updateEmergencyContact', () => {
    it('should update emergency contact', async () => {
      const existingContact = {
        id: 'contact-123',
        userId: 'user-123',
        name: 'Mom',
        phone: '+2348012345678',
      };

      const updatedContact = {
        ...existingContact,
        phone: '+2349087654321',
      };

      (prisma.emergencyContact.findFirst as any).mockResolvedValue(existingContact);
      (prisma.emergencyContact.update as any).mockResolvedValue(updatedContact);

      const result = await userService.updateEmergencyContact('user-123', 'contact-123', {
        phone: '+2349087654321',
      });

      expect(result?.phone).toBe('+2349087654321');
    });

    it('should return null if contact not found', async () => {
      (prisma.emergencyContact.findFirst as any).mockResolvedValue(null);

      const result = await userService.updateEmergencyContact('user-123', 'nonexistent', {
        phone: '+2349087654321',
      });

      expect(result).toBeNull();
    });
  });
});

describe('UserService - Preferences', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('setPreference', () => {
    it('should create or update preference', async () => {
      const preference = {
        id: 'pref-123',
        userId: 'user-123',
        key: 'language',
        value: 'en',
      };

      (prisma.userPreference.upsert as any).mockResolvedValue(preference);

      const result = await userService.setPreference('user-123', 'language', 'en');

      expect(result).toEqual(preference);
      expect(prisma.userPreference.upsert).toHaveBeenCalledWith({
        where: {
          userId_key: { userId: 'user-123', key: 'language' },
        },
        update: { value: 'en' },
        create: { userId: 'user-123', key: 'language', value: 'en' },
      });
    });
  });

  describe('getPreference', () => {
    it('should get specific preference', async () => {
      const preference = {
        id: 'pref-123',
        userId: 'user-123',
        key: 'language',
        value: 'fr',
      };

      (prisma.userPreference.findUnique as any).mockResolvedValue(preference);

      const result = await userService.getPreference('user-123', 'language');

      expect(result).toEqual(preference);
    });
  });
});

describe('UserService - Search and Pagination', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('searchUsers', () => {
    it('should search users by query', async () => {
      const mockUsers = [
        { id: 'user-1', email: 'john@example.com', firstName: 'John', lastName: 'Doe' },
        { id: 'user-2', email: 'jane@example.com', firstName: 'Jane', lastName: 'Doe' },
      ];

      (prisma.user.findMany as any).mockResolvedValue(mockUsers);

      const result = await userService.searchUsers('john');

      expect(result).toEqual(mockUsers);
      expect(prisma.user.findMany).toHaveBeenCalledWith({
        where: {
          deletedAt: null,
          OR: expect.any(Array),
        },
        take: 20,
      });
    });
  });

  describe('listUsers', () => {
    it('should list users with pagination', async () => {
      const mockUsers = [
        { id: 'user-1', email: 'user1@test.com', firstName: 'User', lastName: 'One' },
        { id: 'user-2', email: 'user2@test.com', firstName: 'User', lastName: 'Two' },
      ];

      (prisma.user.findMany as any).mockResolvedValue(mockUsers);
      (prisma.user.count as any).mockResolvedValue(25);

      const result = await userService.listUsers({
        page: 2,
        limit: 10,
      });

      expect(result.users).toEqual(mockUsers);
      expect(result.total).toBe(25);
      expect(prisma.user.findMany).toHaveBeenCalledWith({
        where: { deletedAt: null },
        skip: 10,
        take: 10,
        orderBy: { createdAt: 'desc' },
      });
    });

    it('should filter by role and status', async () => {
      (prisma.user.findMany as any).mockResolvedValue([]);
      (prisma.user.count as any).mockResolvedValue(0);

      await userService.listUsers({
        role: 'driver',
        status: 'active',
      });

      expect(prisma.user.findMany).toHaveBeenCalledWith({
        where: {
          deletedAt: null,
          role: 'driver',
          status: 'active',
        },
        skip: 0,
        take: 20,
        orderBy: { createdAt: 'desc' },
      });
    });
  });
});

describe('UserService - Edge Cases', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should handle database errors gracefully in findById', async () => {
    (prisma.user.findFirst as any).mockRejectedValue(new Error('Database error'));

    await expect(userService.findById('user-123')).rejects.toThrow('Database error');
  });

  it('should handle concurrent favorite updates', async () => {
    (prisma.favorite.updateMany as any).mockResolvedValue({});
    (prisma.favorite.create as any).mockResolvedValue({ id: 'fav-123' });

    // Simulate concurrent requests
    await Promise.all([
      userService.addFavorite('user-123', {
        name: 'Home',
        address: '123 Main St',
        latitude: 6.5244,
        longitude: 3.3792,
        type: 'home',
        isDefault: true,
      }),
      userService.addFavorite('user-123', {
        name: 'Home 2',
        address: '456 Oak St',
        latitude: 6.5244,
        longitude: 3.3792,
        type: 'home',
        isDefault: true,
      }),
    ]);

    // Both should call updateMany to unset defaults
    expect(prisma.favorite.updateMany).toHaveBeenCalledTimes(2);
  });
});
