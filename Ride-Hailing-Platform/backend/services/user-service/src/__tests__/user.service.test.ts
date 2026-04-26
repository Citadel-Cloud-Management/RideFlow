import { describe, it, expect, vi, beforeEach } from 'vitest';

describe('User Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('User Validation', () => {
    const validateEmail = (email: string): boolean => {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      return emailRegex.test(email);
    };

    const validatePhone = (phone: string): boolean => {
      const phoneRegex = /^\+?[1-9]\d{9,14}$/;
      return phoneRegex.test(phone);
    };

    const validateName = (name: string): boolean => {
      return name.length >= 2 && name.length <= 50 && /^[a-zA-Z\s'-]+$/.test(name);
    };

    it('should validate email addresses', () => {
      expect(validateEmail('user@example.com')).toBe(true);
      expect(validateEmail('user.name@domain.co.uk')).toBe(true);
      expect(validateEmail('invalid')).toBe(false);
      expect(validateEmail('missing@domain')).toBe(false);
      expect(validateEmail('@nodomain.com')).toBe(false);
      expect(validateEmail('')).toBe(false);
    });

    it('should validate phone numbers', () => {
      expect(validatePhone('+2348012345678')).toBe(true);
      expect(validatePhone('2348012345678')).toBe(true);
      expect(validatePhone('+1234567890')).toBe(true);
      expect(validatePhone('123')).toBe(false);
      expect(validatePhone('abcdefghij')).toBe(false);
    });

    it('should validate names', () => {
      expect(validateName('John')).toBe(true);
      expect(validateName('Mary-Jane')).toBe(true);
      expect(validateName("O'Brien")).toBe(true);
      expect(validateName('A')).toBe(false); // Too short
      expect(validateName('John123')).toBe(false); // Numbers not allowed
      expect(validateName('')).toBe(false);
    });
  });

  describe('User Roles', () => {
    type UserRole = 'rider' | 'driver' | 'admin';
    type UserStatus = 'active' | 'inactive' | 'suspended' | 'pending';

    const isValidRole = (role: string): role is UserRole => {
      return ['rider', 'driver', 'admin'].includes(role);
    };

    const isValidStatus = (status: string): status is UserStatus => {
      return ['active', 'inactive', 'suspended', 'pending'].includes(status);
    };

    const canAccessAdminFeatures = (role: UserRole): boolean => {
      return role === 'admin';
    };

    const canDrive = (role: UserRole): boolean => {
      return role === 'driver';
    };

    it('should validate user roles', () => {
      expect(isValidRole('rider')).toBe(true);
      expect(isValidRole('driver')).toBe(true);
      expect(isValidRole('admin')).toBe(true);
      expect(isValidRole('superuser')).toBe(false);
      expect(isValidRole('')).toBe(false);
    });

    it('should validate user status', () => {
      expect(isValidStatus('active')).toBe(true);
      expect(isValidStatus('inactive')).toBe(true);
      expect(isValidStatus('suspended')).toBe(true);
      expect(isValidStatus('pending')).toBe(true);
      expect(isValidStatus('deleted')).toBe(false);
    });

    it('should check admin access', () => {
      expect(canAccessAdminFeatures('admin')).toBe(true);
      expect(canAccessAdminFeatures('rider')).toBe(false);
      expect(canAccessAdminFeatures('driver')).toBe(false);
    });

    it('should check driver permissions', () => {
      expect(canDrive('driver')).toBe(true);
      expect(canDrive('rider')).toBe(false);
      expect(canDrive('admin')).toBe(false);
    });
  });

  describe('Rating System', () => {
    const calculateNewAverageRating = (
      currentRating: number,
      ratingsCount: number,
      newRating: number
    ): number => {
      const totalRatings = currentRating * ratingsCount;
      const newCount = ratingsCount + 1;
      const newAverage = (totalRatings + newRating) / newCount;
      return parseFloat(newAverage.toFixed(2));
    };

    const isValidRating = (rating: number): boolean => {
      return rating >= 1 && rating <= 5 && Number.isInteger(rating);
    };

    it('should calculate new average rating', () => {
      // User with 4.5 rating from 10 reviews gets a 5-star
      const newAvg = calculateNewAverageRating(4.5, 10, 5);
      expect(newAvg).toBe(4.55);
    });

    it('should handle first rating', () => {
      const newAvg = calculateNewAverageRating(0, 0, 4);
      expect(newAvg).toBe(4);
    });

    it('should validate rating values', () => {
      expect(isValidRating(1)).toBe(true);
      expect(isValidRating(5)).toBe(true);
      expect(isValidRating(3)).toBe(true);
      expect(isValidRating(0)).toBe(false);
      expect(isValidRating(6)).toBe(false);
      expect(isValidRating(3.5)).toBe(false);
    });
  });

  describe('Favorites Management', () => {
    type FavoriteType = 'home' | 'work' | 'other';

    interface Favorite {
      id: string;
      name: string;
      address: string;
      latitude: number;
      longitude: number;
      type: FavoriteType;
      isDefault: boolean;
    }

    const validateCoordinates = (lat: number, lon: number): boolean => {
      return lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
    };

    const getDefaultFavorite = (favorites: Favorite[], type: FavoriteType): Favorite | null => {
      return favorites.find(f => f.type === type && f.isDefault) || null;
    };

    const sortFavorites = (favorites: Favorite[]): Favorite[] => {
      return [...favorites].sort((a, b) => {
        // Defaults first
        if (a.isDefault && !b.isDefault) return -1;
        if (!a.isDefault && b.isDefault) return 1;
        // Then by name
        return a.name.localeCompare(b.name);
      });
    };

    it('should validate coordinates', () => {
      expect(validateCoordinates(40.7128, -74.006)).toBe(true);
      expect(validateCoordinates(0, 0)).toBe(true);
      expect(validateCoordinates(-90, -180)).toBe(true);
      expect(validateCoordinates(90, 180)).toBe(true);
      expect(validateCoordinates(91, 0)).toBe(false);
      expect(validateCoordinates(0, 181)).toBe(false);
    });

    it('should find default favorite by type', () => {
      const favorites: Favorite[] = [
        { id: '1', name: 'Home', address: '123 Main St', latitude: 40.7, longitude: -74.0, type: 'home', isDefault: true },
        { id: '2', name: 'Office', address: '456 Work Ave', latitude: 40.8, longitude: -74.1, type: 'work', isDefault: false },
        { id: '3', name: 'Main Office', address: '789 Corp Blvd', latitude: 40.9, longitude: -74.2, type: 'work', isDefault: true },
      ];

      expect(getDefaultFavorite(favorites, 'home')?.name).toBe('Home');
      expect(getDefaultFavorite(favorites, 'work')?.name).toBe('Main Office');
      expect(getDefaultFavorite(favorites, 'other')).toBeNull();
    });

    it('should sort favorites with defaults first', () => {
      const favorites: Favorite[] = [
        { id: '1', name: 'Gym', address: 'Gym St', latitude: 40.7, longitude: -74.0, type: 'other', isDefault: false },
        { id: '2', name: 'Home', address: 'Home St', latitude: 40.8, longitude: -74.1, type: 'home', isDefault: true },
        { id: '3', name: 'Office', address: 'Work St', latitude: 40.9, longitude: -74.2, type: 'work', isDefault: false },
      ];

      const sorted = sortFavorites(favorites);
      expect(sorted[0].name).toBe('Home'); // Default first
      expect(sorted[1].name).toBe('Gym'); // Then alphabetical
      expect(sorted[2].name).toBe('Office');
    });
  });

  describe('Emergency Contacts', () => {
    interface EmergencyContact {
      id: string;
      name: string;
      phone: string;
      relationship?: string;
      isPrimary: boolean;
      notifyOnRide: boolean;
    }

    const validateEmergencyContact = (contact: Partial<EmergencyContact>): { valid: boolean; errors: string[] } => {
      const errors: string[] = [];

      if (!contact.name || contact.name.length < 2) {
        errors.push('Name must be at least 2 characters');
      }

      if (!contact.phone || !/^\+?[1-9]\d{9,14}$/.test(contact.phone)) {
        errors.push('Invalid phone number');
      }

      return { valid: errors.length === 0, errors };
    };

    const getPrimaryContact = (contacts: EmergencyContact[]): EmergencyContact | null => {
      return contacts.find(c => c.isPrimary) || contacts[0] || null;
    };

    const getNotifyContacts = (contacts: EmergencyContact[]): EmergencyContact[] => {
      return contacts.filter(c => c.notifyOnRide);
    };

    it('should validate emergency contact', () => {
      const validContact = { name: 'John Doe', phone: '+2348012345678' };
      const invalidContact = { name: 'J', phone: '123' };

      expect(validateEmergencyContact(validContact).valid).toBe(true);
      expect(validateEmergencyContact(invalidContact).valid).toBe(false);
      expect(validateEmergencyContact(invalidContact).errors).toHaveLength(2);
    });

    it('should find primary contact', () => {
      const contacts: EmergencyContact[] = [
        { id: '1', name: 'Mom', phone: '+1234567890', isPrimary: false, notifyOnRide: true },
        { id: '2', name: 'Dad', phone: '+0987654321', isPrimary: true, notifyOnRide: false },
      ];

      expect(getPrimaryContact(contacts)?.name).toBe('Dad');
    });

    it('should fall back to first contact if no primary', () => {
      const contacts: EmergencyContact[] = [
        { id: '1', name: 'Mom', phone: '+1234567890', isPrimary: false, notifyOnRide: true },
        { id: '2', name: 'Dad', phone: '+0987654321', isPrimary: false, notifyOnRide: false },
      ];

      expect(getPrimaryContact(contacts)?.name).toBe('Mom');
    });

    it('should get contacts to notify on ride', () => {
      const contacts: EmergencyContact[] = [
        { id: '1', name: 'Mom', phone: '+1234567890', isPrimary: true, notifyOnRide: true },
        { id: '2', name: 'Dad', phone: '+0987654321', isPrimary: false, notifyOnRide: false },
        { id: '3', name: 'Sister', phone: '+1122334455', isPrimary: false, notifyOnRide: true },
      ];

      const notifyList = getNotifyContacts(contacts);
      expect(notifyList).toHaveLength(2);
      expect(notifyList.map(c => c.name)).toContain('Mom');
      expect(notifyList.map(c => c.name)).toContain('Sister');
    });
  });

  describe('User Preferences', () => {
    interface UserPreference {
      key: string;
      value: any;
    }

    const DEFAULT_PREFERENCES: Record<string, any> = {
      language: 'en',
      timezone: 'Africa/Lagos',
      currency: 'NGN',
      pushNotifications: true,
      emailNotifications: true,
      smsNotifications: false,
      darkMode: false,
      mapType: 'standard',
    };

    const getPreference = (preferences: UserPreference[], key: string): any => {
      const pref = preferences.find(p => p.key === key);
      return pref?.value ?? DEFAULT_PREFERENCES[key] ?? null;
    };

    const mergePreferences = (userPrefs: UserPreference[]): Record<string, any> => {
      const result = { ...DEFAULT_PREFERENCES };
      userPrefs.forEach(pref => {
        result[pref.key] = pref.value;
      });
      return result;
    };

    it('should get preference with fallback to default', () => {
      const userPrefs: UserPreference[] = [
        { key: 'language', value: 'fr' },
      ];

      expect(getPreference(userPrefs, 'language')).toBe('fr');
      expect(getPreference(userPrefs, 'timezone')).toBe('Africa/Lagos'); // Default
      expect(getPreference(userPrefs, 'unknown')).toBeNull();
    });

    it('should merge user preferences with defaults', () => {
      const userPrefs: UserPreference[] = [
        { key: 'language', value: 'es' },
        { key: 'darkMode', value: true },
      ];

      const merged = mergePreferences(userPrefs);
      expect(merged.language).toBe('es');
      expect(merged.darkMode).toBe(true);
      expect(merged.timezone).toBe('Africa/Lagos'); // Unchanged default
    });
  });

  describe('Notification Settings', () => {
    interface NotificationSettings {
      pushEnabled: boolean;
      emailEnabled: boolean;
      smsEnabled: boolean;
      rideUpdates: boolean;
      promotions: boolean;
      tripReceipts: boolean;
      driverArrival: boolean;
      rideReminders: boolean;
    }

    const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
      pushEnabled: true,
      emailEnabled: true,
      smsEnabled: false,
      rideUpdates: true,
      promotions: false,
      tripReceipts: true,
      driverArrival: true,
      rideReminders: true,
    };

    const shouldSendNotification = (
      settings: NotificationSettings,
      type: 'push' | 'email' | 'sms',
      category: keyof NotificationSettings
    ): boolean => {
      const channelEnabled = {
        push: settings.pushEnabled,
        email: settings.emailEnabled,
        sms: settings.smsEnabled,
      };

      if (!channelEnabled[type]) return false;
      if (typeof settings[category] !== 'boolean') return false;

      return settings[category] as boolean;
    };

    it('should respect channel settings', () => {
      const settings = { ...DEFAULT_NOTIFICATION_SETTINGS };

      expect(shouldSendNotification(settings, 'push', 'rideUpdates')).toBe(true);
      expect(shouldSendNotification(settings, 'sms', 'rideUpdates')).toBe(false); // SMS disabled
    });

    it('should respect category settings', () => {
      const settings = { ...DEFAULT_NOTIFICATION_SETTINGS };

      expect(shouldSendNotification(settings, 'email', 'tripReceipts')).toBe(true);
      expect(shouldSendNotification(settings, 'email', 'promotions')).toBe(false); // Promotions disabled
    });
  });

  describe('Address Management', () => {
    interface Address {
      id: string;
      label?: string;
      streetAddress: string;
      apartment?: string;
      city: string;
      state: string;
      country: string;
      postalCode?: string;
      latitude: number;
      longitude: number;
      isDefault: boolean;
    }

    const formatAddress = (address: Address): string => {
      const parts = [address.streetAddress];
      if (address.apartment) parts.push(address.apartment);
      parts.push(address.city);
      parts.push(address.state);
      if (address.postalCode) parts.push(address.postalCode);
      parts.push(address.country);
      return parts.join(', ');
    };

    const validateAddress = (address: Partial<Address>): { valid: boolean; errors: string[] } => {
      const errors: string[] = [];

      if (!address.streetAddress || address.streetAddress.length < 5) {
        errors.push('Street address is required');
      }
      if (!address.city) {
        errors.push('City is required');
      }
      if (!address.state) {
        errors.push('State is required');
      }
      if (address.latitude !== undefined && (address.latitude < -90 || address.latitude > 90)) {
        errors.push('Invalid latitude');
      }
      if (address.longitude !== undefined && (address.longitude < -180 || address.longitude > 180)) {
        errors.push('Invalid longitude');
      }

      return { valid: errors.length === 0, errors };
    };

    it('should format address correctly', () => {
      const address: Address = {
        id: '1',
        label: 'Home',
        streetAddress: '123 Main Street',
        apartment: 'Apt 4B',
        city: 'Lagos',
        state: 'Lagos State',
        country: 'Nigeria',
        postalCode: '100001',
        latitude: 6.5244,
        longitude: 3.3792,
        isDefault: true,
      };

      const formatted = formatAddress(address);
      expect(formatted).toBe('123 Main Street, Apt 4B, Lagos, Lagos State, 100001, Nigeria');
    });

    it('should format address without optional fields', () => {
      const address: Address = {
        id: '1',
        streetAddress: '123 Main Street',
        city: 'Lagos',
        state: 'Lagos State',
        country: 'Nigeria',
        latitude: 6.5244,
        longitude: 3.3792,
        isDefault: false,
      };

      const formatted = formatAddress(address);
      expect(formatted).toBe('123 Main Street, Lagos, Lagos State, Nigeria');
    });

    it('should validate address', () => {
      const validAddress = {
        streetAddress: '123 Main Street',
        city: 'Lagos',
        state: 'Lagos State',
        latitude: 6.5244,
        longitude: 3.3792,
      };

      const invalidAddress = {
        streetAddress: '123',
        city: '',
        state: 'Lagos State',
      };

      expect(validateAddress(validAddress).valid).toBe(true);
      expect(validateAddress(invalidAddress).valid).toBe(false);
      expect(validateAddress(invalidAddress).errors).toContain('City is required');
    });
  });

  describe('User Search', () => {
    interface User {
      id: string;
      email: string;
      firstName: string;
      lastName: string;
      phone?: string;
    }

    const searchUsers = (users: User[], query: string): User[] => {
      const lowerQuery = query.toLowerCase();
      return users.filter(user =>
        user.email.toLowerCase().includes(lowerQuery) ||
        user.firstName.toLowerCase().includes(lowerQuery) ||
        user.lastName.toLowerCase().includes(lowerQuery) ||
        (user.phone && user.phone.includes(query))
      );
    };

    const paginateResults = <T>(items: T[], page: number, limit: number): { items: T[]; total: number; totalPages: number } => {
      const start = (page - 1) * limit;
      const end = start + limit;
      return {
        items: items.slice(start, end),
        total: items.length,
        totalPages: Math.ceil(items.length / limit),
      };
    };

    it('should search users by email', () => {
      const users: User[] = [
        { id: '1', email: 'john@example.com', firstName: 'John', lastName: 'Doe' },
        { id: '2', email: 'jane@example.com', firstName: 'Jane', lastName: 'Doe' },
        { id: '3', email: 'bob@other.com', firstName: 'Bob', lastName: 'Smith' },
      ];

      const results = searchUsers(users, 'example.com');
      expect(results).toHaveLength(2);
    });

    it('should search users by name', () => {
      const users: User[] = [
        { id: '1', email: 'john@example.com', firstName: 'John', lastName: 'Doe' },
        { id: '2', email: 'jane@example.com', firstName: 'Jane', lastName: 'Doe' },
        { id: '3', email: 'bob@other.com', firstName: 'Bob', lastName: 'Smith' },
      ];

      const results = searchUsers(users, 'Doe');
      expect(results).toHaveLength(2);
    });

    it('should paginate results', () => {
      const items = Array.from({ length: 25 }, (_, i) => ({ id: i }));

      const page1 = paginateResults(items, 1, 10);
      expect(page1.items).toHaveLength(10);
      expect(page1.total).toBe(25);
      expect(page1.totalPages).toBe(3);

      const page3 = paginateResults(items, 3, 10);
      expect(page3.items).toHaveLength(5);
    });
  });

  describe('Soft Delete', () => {
    interface User {
      id: string;
      status: 'active' | 'inactive' | 'suspended';
      deletedAt: Date | null;
    }

    const softDelete = (user: User): User => {
      return {
        ...user,
        status: 'inactive',
        deletedAt: new Date(),
      };
    };

    const isDeleted = (user: User): boolean => {
      return user.deletedAt !== null;
    };

    const filterActive = (users: User[]): User[] => {
      return users.filter(u => !isDeleted(u));
    };

    it('should soft delete user', () => {
      const user: User = { id: '1', status: 'active', deletedAt: null };
      const deleted = softDelete(user);

      expect(deleted.status).toBe('inactive');
      expect(deleted.deletedAt).not.toBeNull();
      expect(user.deletedAt).toBeNull(); // Original unchanged
    });

    it('should identify deleted users', () => {
      const activeUser: User = { id: '1', status: 'active', deletedAt: null };
      const deletedUser: User = { id: '2', status: 'inactive', deletedAt: new Date() };

      expect(isDeleted(activeUser)).toBe(false);
      expect(isDeleted(deletedUser)).toBe(true);
    });

    it('should filter active users', () => {
      const users: User[] = [
        { id: '1', status: 'active', deletedAt: null },
        { id: '2', status: 'inactive', deletedAt: new Date() },
        { id: '3', status: 'active', deletedAt: null },
      ];

      const active = filterActive(users);
      expect(active).toHaveLength(2);
      expect(active.map(u => u.id)).toEqual(['1', '3']);
    });
  });
});
