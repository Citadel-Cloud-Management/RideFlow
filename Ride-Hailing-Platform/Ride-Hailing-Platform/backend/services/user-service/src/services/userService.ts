import { prisma } from '../database/prisma';
import { logger } from '../utils/logger';
import {
  User,
  Profile,
  Favorite,
  Address,
  UserPreference,
  NotificationSetting,
  EmergencyContact,
  UserRole,
  UserStatus,
  FavoriteType,
} from '@prisma/client';

// ===========================================
// TYPE DEFINITIONS
// ===========================================

export type UserWithProfile = User & {
  profile: Profile | null;
};

export type UserWithRelations = User & {
  profile: Profile | null;
  favorites: Favorite[];
  addresses: Address[];
  preferences: UserPreference[];
  notifications: NotificationSetting | null;
  emergencyContacts: EmergencyContact[];
};

export interface CreateUserInput {
  email: string;
  phone?: string;
  firstName: string;
  lastName: string;
  role?: UserRole;
  profilePhotoUrl?: string;
}

export interface UpdateUserInput {
  email?: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
  profilePhotoUrl?: string;
  preferredLanguage?: string;
  timezone?: string;
  phoneVerified?: boolean;
  emailVerified?: boolean;
}

export interface CreateProfileInput {
  bio?: string;
  dateOfBirth?: Date;
  gender?: 'male' | 'female' | 'other' | 'prefer_not_to_say';
  occupation?: string;
  company?: string;
}

export interface CreateFavoriteInput {
  name: string;
  address: string;
  placeId?: string;
  latitude: number;
  longitude: number;
  type?: FavoriteType;
  icon?: string;
  isDefault?: boolean;
}

export interface CreateAddressInput {
  label?: string;
  streetAddress: string;
  apartment?: string;
  city: string;
  state: string;
  country?: string;
  postalCode?: string;
  placeId?: string;
  latitude: number;
  longitude: number;
  isDefault?: boolean;
}

export interface CreateEmergencyContactInput {
  name: string;
  phone: string;
  relationship?: string;
  isPrimary?: boolean;
  notifyOnRide?: boolean;
}

// ===========================================
// USER SERVICE CLASS
// ===========================================

class UserService {
  // ===========================================
  // USER CRUD OPERATIONS
  // ===========================================

  async create(data: CreateUserInput): Promise<User> {
    logger.info('Creating new user', { email: data.email });

    const user = await prisma.user.create({
      data: {
        email: data.email,
        phone: data.phone,
        firstName: data.firstName,
        lastName: data.lastName,
        role: data.role || 'rider',
        profilePhotoUrl: data.profilePhotoUrl,
        profile: {
          create: {}, // Create empty profile
        },
        notifications: {
          create: {}, // Create default notification settings
        },
      },
    });

    logger.info('User created successfully', { userId: user.id });
    return user;
  }

  async findById(id: string): Promise<UserWithProfile | null> {
    logger.debug('Finding user by ID', { id });

    return prisma.user.findFirst({
      where: {
        id,
        deletedAt: null,
      },
      include: {
        profile: true,
      },
    });
  }

  async findByIdWithRelations(id: string): Promise<UserWithRelations | null> {
    return prisma.user.findFirst({
      where: {
        id,
        deletedAt: null,
      },
      include: {
        profile: true,
        favorites: true,
        addresses: true,
        preferences: true,
        notifications: true,
        emergencyContacts: true,
      },
    });
  }

  async findByEmail(email: string): Promise<User | null> {
    return prisma.user.findFirst({
      where: {
        email,
        deletedAt: null,
      },
    });
  }

  async findByPhone(phone: string): Promise<User | null> {
    return prisma.user.findFirst({
      where: {
        phone,
        deletedAt: null,
      },
    });
  }

  async update(id: string, data: UpdateUserInput): Promise<User | null> {
    logger.info('Updating user', { userId: id });

    try {
      const user = await prisma.user.update({
        where: { id },
        data,
      });

      logger.info('User updated successfully', { userId: id });
      return user;
    } catch (error) {
      logger.error('Failed to update user', { userId: id, error });
      return null;
    }
  }

  async delete(id: string): Promise<void> {
    logger.info('Soft deleting user', { userId: id });

    await prisma.user.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        status: 'inactive',
      },
    });

    logger.info('User soft deleted', { userId: id });
  }

  async hardDelete(id: string): Promise<void> {
    logger.warn('Hard deleting user', { userId: id });

    await prisma.user.delete({
      where: { id },
    });

    logger.info('User permanently deleted', { userId: id });
  }

  // ===========================================
  // PROFILE OPERATIONS
  // ===========================================

  async getProfile(userId: string): Promise<Profile | null> {
    return prisma.profile.findUnique({
      where: { userId },
    });
  }

  async updateProfile(userId: string, data: CreateProfileInput): Promise<Profile> {
    return prisma.profile.upsert({
      where: { userId },
      update: data,
      create: {
        userId,
        ...data,
      },
    });
  }

  async updateRating(userId: string, newRating: number): Promise<Profile> {
    const profile = await prisma.profile.findUnique({
      where: { userId },
    });

    if (!profile) {
      throw new Error('Profile not found');
    }

    // Calculate new average rating
    const totalRatings = profile.rating * profile.ratingsCount;
    const newCount = profile.ratingsCount + 1;
    const newAverage = (totalRatings + newRating) / newCount;

    return prisma.profile.update({
      where: { userId },
      data: {
        rating: parseFloat(newAverage.toFixed(2)),
        ratingsCount: newCount,
      },
    });
  }

  async incrementRideCount(userId: string): Promise<void> {
    await prisma.profile.update({
      where: { userId },
      data: {
        totalRides: { increment: 1 },
      },
    });
  }

  // ===========================================
  // FAVORITES OPERATIONS
  // ===========================================

  async getFavorites(userId: string): Promise<Favorite[]> {
    return prisma.favorite.findMany({
      where: { userId },
      orderBy: [
        { isDefault: 'desc' },
        { createdAt: 'desc' },
      ],
    });
  }

  async addFavorite(userId: string, data: CreateFavoriteInput): Promise<Favorite> {
    logger.info('Adding favorite', { userId, name: data.name });

    // If setting as default, unset other defaults of same type
    if (data.isDefault) {
      await prisma.favorite.updateMany({
        where: {
          userId,
          type: data.type || 'other',
          isDefault: true,
        },
        data: { isDefault: false },
      });
    }

    return prisma.favorite.create({
      data: {
        userId,
        name: data.name,
        address: data.address,
        placeId: data.placeId,
        latitude: data.latitude,
        longitude: data.longitude,
        type: data.type || 'other',
        icon: data.icon,
        isDefault: data.isDefault || false,
      },
    });
  }

  async updateFavorite(userId: string, favoriteId: string, data: Partial<CreateFavoriteInput>): Promise<Favorite | null> {
    const favorite = await prisma.favorite.findFirst({
      where: { id: favoriteId, userId },
    });

    if (!favorite) {
      return null;
    }

    return prisma.favorite.update({
      where: { id: favoriteId },
      data,
    });
  }

  async removeFavorite(userId: string, favoriteId: string): Promise<void> {
    await prisma.favorite.deleteMany({
      where: {
        id: favoriteId,
        userId,
      },
    });

    logger.info('Favorite removed', { userId, favoriteId });
  }

  async getDefaultFavorite(userId: string, type: FavoriteType): Promise<Favorite | null> {
    return prisma.favorite.findFirst({
      where: {
        userId,
        type,
        isDefault: true,
      },
    });
  }

  // ===========================================
  // ADDRESS OPERATIONS
  // ===========================================

  async getAddresses(userId: string): Promise<Address[]> {
    return prisma.address.findMany({
      where: { userId },
      orderBy: [
        { isDefault: 'desc' },
        { createdAt: 'desc' },
      ],
    });
  }

  async addAddress(userId: string, data: CreateAddressInput): Promise<Address> {
    if (data.isDefault) {
      await prisma.address.updateMany({
        where: { userId, isDefault: true },
        data: { isDefault: false },
      });
    }

    return prisma.address.create({
      data: {
        userId,
        ...data,
        country: data.country || 'Nigeria',
      },
    });
  }

  async updateAddress(userId: string, addressId: string, data: Partial<CreateAddressInput>): Promise<Address | null> {
    const address = await prisma.address.findFirst({
      where: { id: addressId, userId },
    });

    if (!address) {
      return null;
    }

    return prisma.address.update({
      where: { id: addressId },
      data,
    });
  }

  async removeAddress(userId: string, addressId: string): Promise<void> {
    await prisma.address.deleteMany({
      where: { id: addressId, userId },
    });
  }

  // ===========================================
  // PREFERENCES OPERATIONS
  // ===========================================

  async getPreferences(userId: string): Promise<UserPreference[]> {
    return prisma.userPreference.findMany({
      where: { userId },
    });
  }

  async getPreference(userId: string, key: string): Promise<UserPreference | null> {
    return prisma.userPreference.findUnique({
      where: {
        userId_key: { userId, key },
      },
    });
  }

  async setPreference(userId: string, key: string, value: any): Promise<UserPreference> {
    return prisma.userPreference.upsert({
      where: {
        userId_key: { userId, key },
      },
      update: { value },
      create: { userId, key, value },
    });
  }

  async removePreference(userId: string, key: string): Promise<void> {
    await prisma.userPreference.deleteMany({
      where: { userId, key },
    });
  }

  // ===========================================
  // NOTIFICATION SETTINGS OPERATIONS
  // ===========================================

  async getNotificationSettings(userId: string): Promise<NotificationSetting | null> {
    return prisma.notificationSetting.findUnique({
      where: { userId },
    });
  }

  async updateNotificationSettings(
    userId: string,
    data: Partial<Omit<NotificationSetting, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>
  ): Promise<NotificationSetting> {
    return prisma.notificationSetting.upsert({
      where: { userId },
      update: data,
      create: {
        userId,
        ...data,
      },
    });
  }

  // ===========================================
  // EMERGENCY CONTACTS OPERATIONS
  // ===========================================

  async getEmergencyContacts(userId: string): Promise<EmergencyContact[]> {
    return prisma.emergencyContact.findMany({
      where: { userId },
      orderBy: [
        { isPrimary: 'desc' },
        { createdAt: 'asc' },
      ],
    });
  }

  async addEmergencyContact(userId: string, data: CreateEmergencyContactInput): Promise<EmergencyContact> {
    if (data.isPrimary) {
      await prisma.emergencyContact.updateMany({
        where: { userId, isPrimary: true },
        data: { isPrimary: false },
      });
    }

    return prisma.emergencyContact.create({
      data: {
        userId,
        ...data,
      },
    });
  }

  async updateEmergencyContact(
    userId: string,
    contactId: string,
    data: Partial<CreateEmergencyContactInput>
  ): Promise<EmergencyContact | null> {
    const contact = await prisma.emergencyContact.findFirst({
      where: { id: contactId, userId },
    });

    if (!contact) {
      return null;
    }

    if (data.isPrimary) {
      await prisma.emergencyContact.updateMany({
        where: { userId, isPrimary: true, id: { not: contactId } },
        data: { isPrimary: false },
      });
    }

    return prisma.emergencyContact.update({
      where: { id: contactId },
      data,
    });
  }

  async removeEmergencyContact(userId: string, contactId: string): Promise<void> {
    await prisma.emergencyContact.deleteMany({
      where: { id: contactId, userId },
    });
  }

  // ===========================================
  // SEARCH AND QUERY OPERATIONS
  // ===========================================

  async searchUsers(query: string, limit: number = 20): Promise<User[]> {
    return prisma.user.findMany({
      where: {
        deletedAt: null,
        OR: [
          { email: { contains: query, mode: 'insensitive' } },
          { firstName: { contains: query, mode: 'insensitive' } },
          { lastName: { contains: query, mode: 'insensitive' } },
          { phone: { contains: query } },
        ],
      },
      take: limit,
    });
  }

  async listUsers(options: {
    page?: number;
    limit?: number;
    role?: UserRole;
    status?: UserStatus;
    orderBy?: 'createdAt' | 'firstName' | 'lastName';
    orderDir?: 'asc' | 'desc';
  }): Promise<{ users: User[]; total: number }> {
    const {
      page = 1,
      limit = 20,
      role,
      status,
      orderBy = 'createdAt',
      orderDir = 'desc',
    } = options;

    const where = {
      deletedAt: null,
      ...(role && { role }),
      ...(status && { status }),
    };

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { [orderBy]: orderDir },
      }),
      prisma.user.count({ where }),
    ]);

    return { users, total };
  }
}

export const userService = new UserService();
export default userService;
