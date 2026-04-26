/**
 * Avatar Controller
 * Handles avatar upload endpoints including pre-signed URLs and deletion
 */

import { Request, Response, NextFunction } from 'express';
import { userService } from '../services/userService';
import { s3Service } from '../services/s3Service';
import { uploadService } from '../services/uploadService';
import { AppError } from '../middleware/errorHandler';
import { logger } from '../utils/logger';

class AvatarController {
  /**
   * Get pre-signed URL for direct avatar upload to S3
   * This allows clients to upload directly to S3 without going through the server
   *
   * POST /api/users/:id/avatar/presigned-url
   * Body: { contentType: "image/jpeg" }
   */
  async getPresignedUploadUrl(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;

      if (req.user?.id !== id && req.user?.role !== 'admin') {
        throw new AppError(403, 'Not authorized');
      }

      const { contentType } = req.body;

      if (!contentType) {
        throw new AppError(400, 'contentType is required');
      }

      // Validate content type
      const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
      if (!allowedTypes.includes(contentType)) {
        throw new AppError(400, `Invalid content type. Allowed: ${allowedTypes.join(', ')}`);
      }

      // Check if S3 is configured
      if (!s3Service.isConfigured()) {
        throw new AppError(503, 'S3 storage is not configured. Use direct upload instead.');
      }

      const result = await s3Service.getPresignedUploadUrl(id, 'avatar', contentType);

      if (!result.success) {
        throw new AppError(500, result.error || 'Failed to generate pre-signed URL');
      }

      logger.info('Pre-signed avatar upload URL generated', { userId: id });

      res.json({
        success: true,
        data: {
          uploadUrl: result.uploadUrl,
          downloadUrl: result.downloadUrl,
          key: result.key,
          expiresIn: result.expiresIn,
          instructions: {
            method: 'PUT',
            headers: {
              'Content-Type': contentType,
            },
            note: 'Upload the file directly to uploadUrl using PUT method',
          },
        },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Confirm that a direct upload was completed and update user profile
   *
   * POST /api/users/:id/avatar/confirm
   * Body: { key: "avatars/user-id/uuid.webp" }
   */
  async confirmDirectUpload(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;

      if (req.user?.id !== id && req.user?.role !== 'admin') {
        throw new AppError(403, 'Not authorized');
      }

      const { key } = req.body;

      if (!key) {
        throw new AppError(400, 'key is required');
      }

      // Verify the key belongs to this user
      if (!key.startsWith(`avatars/${id}/`)) {
        throw new AppError(403, 'Invalid key for this user');
      }

      // Confirm the upload exists in S3
      const result = await s3Service.confirmUpload(key);

      if (!result.success) {
        throw new AppError(400, result.error || 'Upload confirmation failed');
      }

      // Get current user to check for existing avatar
      const currentUser = await userService.findById(id);
      const oldAvatarUrl = currentUser?.profilePhotoUrl;

      // Update user's profile photo URL
      const user = await userService.update(id, {
        profilePhotoUrl: result.url,
      });

      if (!user) {
        throw new AppError(404, 'User not found');
      }

      // Delete old avatar if exists (async, don't wait)
      if (oldAvatarUrl && oldAvatarUrl !== result.url) {
        s3Service.deleteAvatarByUrl(oldAvatarUrl).catch((err: Error) => {
          logger.warn('Failed to delete old avatar', { oldAvatarUrl, error: err.message });
        });
      }

      logger.info('Avatar upload confirmed', { userId: id, url: result.url });

      res.json({
        success: true,
        data: {
          url: result.url,
          key: result.key,
          metadata: result.metadata,
          message: 'Avatar uploaded successfully',
        },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Delete user's avatar
   *
   * DELETE /api/users/:id/avatar
   */
  async deleteAvatar(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;

      if (req.user?.id !== id && req.user?.role !== 'admin') {
        throw new AppError(403, 'Not authorized');
      }

      // Get current user
      const user = await userService.findById(id);
      if (!user) {
        throw new AppError(404, 'User not found');
      }

      const avatarUrl = user.profilePhotoUrl;

      if (!avatarUrl) {
        res.json({
          success: true,
          message: 'No avatar to delete',
        });
        return;
      }

      // Delete from storage
      let deleted = false;
      if (s3Service.isConfigured()) {
        deleted = await s3Service.deleteAvatarByUrl(avatarUrl);
      } else {
        // Try local deletion through uploadService
        try {
          const localKey = avatarUrl.split('/uploads/')[1];
          if (localKey) {
            deleted = await uploadService.deleteFile(localKey);
          }
        } catch (err: any) {
          logger.warn('Failed to delete local avatar', { error: err.message });
        }
      }

      // Update user to remove avatar URL
      await userService.update(id, {
        profilePhotoUrl: undefined,
      });

      logger.info('Avatar deleted', { userId: id, deleted });

      res.json({
        success: true,
        message: 'Avatar deleted successfully',
        data: { deleted },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Get signed URL for accessing a private avatar
   *
   * GET /api/users/:id/avatar/signed-url
   */
  async getSignedDownloadUrl(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const { expiresIn = '3600' } = req.query;

      // Get user
      const user = await userService.findById(id);
      if (!user) {
        throw new AppError(404, 'User not found');
      }

      if (!user.profilePhotoUrl) {
        throw new AppError(404, 'User has no avatar');
      }

      // Check if it's an S3 URL that needs signing
      if (s3Service.isConfigured() && user.profilePhotoUrl.includes('s3.')) {
        // Extract key from URL
        const urlPattern = /https?:\/\/[^/]+\/(.+)$/;
        const match = user.profilePhotoUrl.match(urlPattern);
        const key = match ? match[1] : null;

        if (!key) {
          throw new AppError(500, 'Unable to parse avatar URL');
        }

        const signedUrl = await s3Service.getSignedDownloadUrl(key, parseInt(expiresIn as string));

        if (!signedUrl) {
          throw new AppError(500, 'Failed to generate signed URL');
        }

        res.json({
          success: true,
          data: {
            url: signedUrl,
            expiresIn: parseInt(expiresIn as string),
          },
        });
      } else {
        // Local storage - just return the URL
        res.json({
          success: true,
          data: {
            url: user.profilePhotoUrl,
            expiresIn: null,
            note: 'Local storage URL does not expire',
          },
        });
      }
    } catch (error) {
      next(error);
    }
  }

  /**
   * Get storage health status
   *
   * GET /api/users/storage/health
   */
  async getStorageHealth(req: Request, res: Response, next: NextFunction) {
    try {
      // Only admins can check storage health
      if (req.user?.role !== 'admin') {
        throw new AppError(403, 'Admin access required');
      }

      const health = await s3Service.healthCheck();

      res.json({
        success: true,
        data: health,
      });
    } catch (error) {
      next(error);
    }
  }
}

export const avatarController = new AvatarController();
export default avatarController;
