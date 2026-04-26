/**
 * Avatar Routes
 * Dedicated routes for avatar upload functionality
 */

import { Router } from 'express';
import { avatarController } from '../controllers/avatarController';
import { userController } from '../controllers/userController';
import { standardRateLimiter, writeRateLimiter } from '../middleware/rateLimit';
import { uploadAvatar } from '../middleware/upload';
import { requireAuth, requireOwnerOrAdmin } from '../middleware/auth';

// Use mergeParams to access :id from parent router
const router = Router({ mergeParams: true });

// All avatar routes require authentication and ownership verification
// The :id param comes from the parent route (/api/users/:id/avatar)
router.use(requireAuth);
router.use(requireOwnerOrAdmin('id'));

// ===========================================
// AVATAR ROUTES
// All routes are prefixed with /api/users/:id/avatar
// ===========================================

/**
 * POST /api/users/:id/avatar
 * Direct avatar upload through server (uses multer for multipart form)
 * File is uploaded to memory, processed (resized/optimized), then stored in S3 or local
 *
 * Request: multipart/form-data with 'avatar' field
 * Max file size: 5MB
 * Allowed types: image/jpeg, image/png, image/gif, image/webp
 */
router.post('/', uploadAvatar, writeRateLimiter, userController.uploadAvatar);

/**
 * POST /api/users/:id/avatar/presigned-url
 * Get a pre-signed URL for direct S3 upload (client uploads directly to S3)
 * This is more efficient for large files as it bypasses the server
 *
 * Request body: { contentType: "image/jpeg" }
 * Response: { uploadUrl, downloadUrl, key, expiresIn }
 */
router.post('/presigned-url', writeRateLimiter, avatarController.getPresignedUploadUrl);

/**
 * POST /api/users/:id/avatar/confirm
 * Confirm that a direct S3 upload completed successfully
 * Call this after uploading directly to S3 using the pre-signed URL
 *
 * Request body: { key: "avatars/user-id/uuid.webp" }
 * Response: { url, key, metadata }
 */
router.post('/confirm', writeRateLimiter, avatarController.confirmDirectUpload);

/**
 * DELETE /api/users/:id/avatar
 * Delete user's avatar from storage
 */
router.delete('/', writeRateLimiter, avatarController.deleteAvatar);

/**
 * GET /api/users/:id/avatar/signed-url
 * Get a signed URL for accessing a private avatar
 * Query params: expiresIn (seconds, default 3600)
 */
router.get('/signed-url', standardRateLimiter, avatarController.getSignedDownloadUrl);

export { router as avatarRoutes };
export default router;
