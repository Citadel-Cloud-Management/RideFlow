import { Request, Response, NextFunction } from 'express';
import { userService } from '../services/userService';
import { uploadService } from '../services/uploadService';
import { AppError } from '../middleware/errorHandler';
import { logger } from '../utils/logger';

// Note: Request.user type is defined in middleware/auth.ts
// Use req.user?.id (not userId) as set by auth middleware

class UserController {
  // ===========================================
  // USER CRUD
  // ===========================================

  async getCurrentUser(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user?.id;
      if (!userId) {
        throw new AppError(401, 'Not authenticated');
      }

      const user = await userService.findByIdWithRelations(userId);
      if (!user) {
        throw new AppError(404, 'User not found');
      }

      res.json({ success: true, data: user });
    } catch (error) {
      next(error);
    }
  }

  async getUser(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const user = await userService.findById(id);

      if (!user) {
        throw new AppError(404, 'User not found');
      }

      res.json({ success: true, data: user });
    } catch (error) {
      next(error);
    }
  }

  async updateUser(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;

      // Check authorization
      if (req.user?.id !== id && req.user?.role !== 'admin') {
        throw new AppError(403, 'Not authorized to update this user');
      }

      // MASS ASSIGNMENT PROTECTION: Only allow specific fields to be updated
      const allowedFields = [
        'firstName',
        'lastName',
        'phone',
        'profilePhotoUrl',
        'preferredLanguage',
        'timezone',
      ];

      // Admin-only fields
      const adminOnlyFields = ['email', 'role', 'status', 'emailVerified', 'phoneVerified'];

      // Build sanitized update object
      const sanitizedData: Record<string, any> = {};

      for (const field of allowedFields) {
        if (req.body[field] !== undefined) {
          sanitizedData[field] = req.body[field];
        }
      }

      // Allow admin to update additional fields
      if (req.user?.role === 'admin') {
        for (const field of adminOnlyFields) {
          if (req.body[field] !== undefined) {
            sanitizedData[field] = req.body[field];
          }
        }
      }

      // Log if blocked fields were attempted
      const blockedFields = Object.keys(req.body).filter(
        (field) => !allowedFields.includes(field) && !adminOnlyFields.includes(field)
      );
      if (blockedFields.length > 0) {
        logger.warn('Mass assignment attempt blocked', {
          userId: req.user?.id,
          targetUserId: id,
          blockedFields,
        });
      }

      if (Object.keys(sanitizedData).length === 0) {
        throw new AppError(400, 'No valid fields to update');
      }

      const user = await userService.update(id, sanitizedData);
      if (!user) {
        throw new AppError(404, 'User not found');
      }

      res.json({ success: true, data: user });
    } catch (error) {
      next(error);
    }
  }

  async deleteUser(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;

      if (req.user?.id !== id && req.user?.role !== 'admin') {
        throw new AppError(403, 'Not authorized to delete this user');
      }

      await userService.delete(id);
      res.json({ success: true, message: 'User deleted successfully' });
    } catch (error) {
      next(error);
    }
  }

  async listUsers(req: Request, res: Response, next: NextFunction) {
    try {
      const { page, limit, role, status, orderBy, orderDir } = req.query;

      const result = await userService.listUsers({
        page: page ? parseInt(page as string) : undefined,
        limit: limit ? parseInt(limit as string) : undefined,
        role: role as any,
        status: status as any,
        orderBy: orderBy as any,
        orderDir: orderDir as any,
      });

      res.json({
        success: true,
        data: result.users,
        pagination: {
          total: result.total,
          page: page ? parseInt(page as string) : 1,
          limit: limit ? parseInt(limit as string) : 20,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  async searchUsers(req: Request, res: Response, next: NextFunction) {
    try {
      const { q, limit } = req.query;

      if (!q) {
        throw new AppError(400, 'Search query is required');
      }

      const users = await userService.searchUsers(
        q as string,
        limit ? parseInt(limit as string) : 20
      );

      res.json({ success: true, data: users });
    } catch (error) {
      next(error);
    }
  }

  // ===========================================
  // PROFILE
  // ===========================================

  async getProfile(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const profile = await userService.getProfile(id);

      res.json({ success: true, data: profile });
    } catch (error) {
      next(error);
    }
  }

  async updateProfile(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;

      if (req.user?.id !== id && req.user?.role !== 'admin') {
        throw new AppError(403, 'Not authorized');
      }

      const profile = await userService.updateProfile(id, req.body);
      res.json({ success: true, data: profile });
    } catch (error) {
      next(error);
    }
  }

  async completeProfile(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user?.id;
      if (!userId) {
        throw new AppError(401, 'Not authenticated');
      }

      const { firstName, lastName, email } = req.body;

      // Update user with required info
      const user = await userService.update(userId, {
        firstName,
        lastName,
        email,
      });

      if (!user) {
        throw new AppError(404, 'User not found');
      }

      res.json({ success: true, data: user });
    } catch (error) {
      next(error);
    }
  }

  async uploadAvatar(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;

      if (req.user?.id !== id && req.user?.role !== 'admin') {
        throw new AppError(403, 'Not authorized');
      }

      // Check if file was uploaded (multer middleware adds file to req)
      const file = (req as any).file;
      if (!file) {
        throw new AppError(400, 'No file uploaded. Please provide an image file.');
      }

      // Validate file type
      const allowedMimeTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
      if (!allowedMimeTypes.includes(file.mimetype)) {
        throw new AppError(400, 'Invalid file type. Allowed types: JPEG, PNG, GIF, WEBP');
      }

      // Validate file size (max 5MB)
      const maxSize = 5 * 1024 * 1024; // 5MB
      if (file.size > maxSize) {
        throw new AppError(400, 'File too large. Maximum size is 5MB.');
      }

      // Upload to storage (S3 or local)
      const result = await uploadService.uploadAvatar(
        {
          buffer: file.buffer,
          mimetype: file.mimetype,
          originalname: file.originalname,
          size: file.size,
        },
        id
      );

      if (!result.success) {
        throw new AppError(500, result.error || 'Failed to upload avatar');
      }

      // Update user's profile photo URL
      const user = await userService.update(id, {
        profilePhotoUrl: result.url,
      });

      if (!user) {
        throw new AppError(404, 'User not found');
      }

      logger.info('Avatar uploaded successfully', { userId: id, url: result.url });

      res.json({
        success: true,
        data: {
          url: result.url,
          key: result.key,
          message: 'Avatar uploaded successfully',
        },
      });
    } catch (error) {
      next(error);
    }
  }

  // ===========================================
  // FAVORITES
  // ===========================================

  async getFavorites(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const favorites = await userService.getFavorites(id);

      res.json({ success: true, data: favorites });
    } catch (error) {
      next(error);
    }
  }

  async addFavorite(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;

      if (req.user?.id !== id && req.user?.role !== 'admin') {
        throw new AppError(403, 'Not authorized');
      }

      const favorite = await userService.addFavorite(id, req.body);
      res.status(201).json({ success: true, data: favorite });
    } catch (error) {
      next(error);
    }
  }

  async updateFavorite(req: Request, res: Response, next: NextFunction) {
    try {
      const { id, favoriteId } = req.params;

      if (req.user?.id !== id && req.user?.role !== 'admin') {
        throw new AppError(403, 'Not authorized');
      }

      const favorite = await userService.updateFavorite(id, favoriteId, req.body);
      if (!favorite) {
        throw new AppError(404, 'Favorite not found');
      }

      res.json({ success: true, data: favorite });
    } catch (error) {
      next(error);
    }
  }

  async removeFavorite(req: Request, res: Response, next: NextFunction) {
    try {
      const { id, favoriteId } = req.params;

      if (req.user?.id !== id && req.user?.role !== 'admin') {
        throw new AppError(403, 'Not authorized');
      }

      await userService.removeFavorite(id, favoriteId);
      res.json({ success: true, message: 'Favorite removed' });
    } catch (error) {
      next(error);
    }
  }

  // ===========================================
  // ADDRESSES
  // ===========================================

  async getAddresses(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const addresses = await userService.getAddresses(id);

      res.json({ success: true, data: addresses });
    } catch (error) {
      next(error);
    }
  }

  async addAddress(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;

      if (req.user?.id !== id && req.user?.role !== 'admin') {
        throw new AppError(403, 'Not authorized');
      }

      const address = await userService.addAddress(id, req.body);
      res.status(201).json({ success: true, data: address });
    } catch (error) {
      next(error);
    }
  }

  async updateAddress(req: Request, res: Response, next: NextFunction) {
    try {
      const { id, addressId } = req.params;

      if (req.user?.id !== id && req.user?.role !== 'admin') {
        throw new AppError(403, 'Not authorized');
      }

      const address = await userService.updateAddress(id, addressId, req.body);
      if (!address) {
        throw new AppError(404, 'Address not found');
      }

      res.json({ success: true, data: address });
    } catch (error) {
      next(error);
    }
  }

  async removeAddress(req: Request, res: Response, next: NextFunction) {
    try {
      const { id, addressId } = req.params;

      if (req.user?.id !== id && req.user?.role !== 'admin') {
        throw new AppError(403, 'Not authorized');
      }

      await userService.removeAddress(id, addressId);
      res.json({ success: true, message: 'Address removed' });
    } catch (error) {
      next(error);
    }
  }

  // ===========================================
  // PREFERENCES
  // ===========================================

  async getPreferences(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const preferences = await userService.getPreferences(id);

      // Convert to object format
      const prefsObject = preferences.reduce((acc, pref) => {
        acc[pref.key] = pref.value;
        return acc;
      }, {} as Record<string, any>);

      res.json({ success: true, data: prefsObject });
    } catch (error) {
      next(error);
    }
  }

  async setPreferences(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;

      if (req.user?.id !== id && req.user?.role !== 'admin') {
        throw new AppError(403, 'Not authorized');
      }

      // Set multiple preferences at once
      const prefs = req.body;
      const results = await Promise.all(
        Object.entries(prefs).map(([key, value]) =>
          userService.setPreference(id, key, value)
        )
      );

      res.json({ success: true, data: results });
    } catch (error) {
      next(error);
    }
  }

  async removePreference(req: Request, res: Response, next: NextFunction) {
    try {
      const { id, key } = req.params;

      if (req.user?.id !== id && req.user?.role !== 'admin') {
        throw new AppError(403, 'Not authorized');
      }

      await userService.removePreference(id, key);
      res.json({ success: true, message: 'Preference removed' });
    } catch (error) {
      next(error);
    }
  }

  // ===========================================
  // NOTIFICATION SETTINGS
  // ===========================================

  async getNotificationSettings(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const settings = await userService.getNotificationSettings(id);

      res.json({ success: true, data: settings });
    } catch (error) {
      next(error);
    }
  }

  async updateNotificationSettings(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;

      if (req.user?.id !== id && req.user?.role !== 'admin') {
        throw new AppError(403, 'Not authorized');
      }

      const settings = await userService.updateNotificationSettings(id, req.body);
      res.json({ success: true, data: settings });
    } catch (error) {
      next(error);
    }
  }

  // ===========================================
  // EMERGENCY CONTACTS
  // ===========================================

  async getEmergencyContacts(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const contacts = await userService.getEmergencyContacts(id);

      res.json({ success: true, data: contacts });
    } catch (error) {
      next(error);
    }
  }

  async addEmergencyContact(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;

      if (req.user?.id !== id && req.user?.role !== 'admin') {
        throw new AppError(403, 'Not authorized');
      }

      const contact = await userService.addEmergencyContact(id, req.body);
      res.status(201).json({ success: true, data: contact });
    } catch (error) {
      next(error);
    }
  }

  async updateEmergencyContact(req: Request, res: Response, next: NextFunction) {
    try {
      const { id, contactId } = req.params;

      if (req.user?.id !== id && req.user?.role !== 'admin') {
        throw new AppError(403, 'Not authorized');
      }

      const contact = await userService.updateEmergencyContact(id, contactId, req.body);
      if (!contact) {
        throw new AppError(404, 'Emergency contact not found');
      }

      res.json({ success: true, data: contact });
    } catch (error) {
      next(error);
    }
  }

  async removeEmergencyContact(req: Request, res: Response, next: NextFunction) {
    try {
      const { id, contactId } = req.params;

      if (req.user?.id !== id && req.user?.role !== 'admin') {
        throw new AppError(403, 'Not authorized');
      }

      await userService.removeEmergencyContact(id, contactId);
      res.json({ success: true, message: 'Emergency contact removed' });
    } catch (error) {
      next(error);
    }
  }

  // ===========================================
  // GDPR COMPLIANCE
  // ===========================================

  /**
   * GDPR Article 20 - Right to Data Portability
   * Export all user data in a portable JSON format
   */
  async exportMyData(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user?.id;
      if (!userId) {
        throw new AppError(401, 'Not authenticated');
      }

      const data = await userService.exportUserData(userId);
      if (!data) {
        throw new AppError(404, 'User not found');
      }

      // Set headers for file download
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="rideflow-data-export-${userId}.json"`);

      logger.info('GDPR: User data export requested', { userId });

      res.json({
        success: true,
        data,
        meta: {
          gdprArticle: 'Article 20 - Right to Data Portability',
          exportedAt: data.exportedAt,
          format: 'JSON',
        },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GDPR Article 17 - Right to Erasure (Right to be Forgotten)
   * Request permanent deletion of all user data
   */
  async deleteMyData(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user?.id;
      if (!userId) {
        throw new AppError(401, 'Not authenticated');
      }

      const { confirmation } = req.body;

      // Require explicit confirmation
      if (confirmation !== 'DELETE_ALL_MY_DATA') {
        throw new AppError(400, 'Deletion requires confirmation. Send { "confirmation": "DELETE_ALL_MY_DATA" }');
      }

      logger.warn('GDPR: User data deletion requested', { userId });

      const result = await userService.deleteUserDataPermanently(userId);

      res.json({
        success: true,
        data: result,
        meta: {
          gdprArticle: 'Article 17 - Right to Erasure',
          message: 'All your data has been permanently deleted',
        },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GDPR - Anonymize data (alternative to deletion)
   * Keeps records but removes all PII
   */
  async anonymizeMyData(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user?.id;
      if (!userId) {
        throw new AppError(401, 'Not authenticated');
      }

      const { confirmation } = req.body;

      if (confirmation !== 'ANONYMIZE_MY_DATA') {
        throw new AppError(400, 'Anonymization requires confirmation. Send { "confirmation": "ANONYMIZE_MY_DATA" }');
      }

      logger.warn('GDPR: User data anonymization requested', { userId });

      const result = await userService.anonymizeUserData(userId);

      res.json({
        success: true,
        data: result,
        meta: {
          gdprArticle: 'Article 17 - Right to Erasure (via anonymization)',
          message: 'Your personal data has been anonymized',
        },
      });
    } catch (error) {
      next(error);
    }
  }
}

export const userController = new UserController();
