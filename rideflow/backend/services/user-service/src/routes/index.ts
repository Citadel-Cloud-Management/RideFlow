import { Router } from 'express';
import { userController } from '../controllers/userController';
import { standardRateLimiter, profileRateLimiter, writeRateLimiter } from '../middleware/rateLimit';
import { auditLogger } from '../middleware/auditLogger';
import { uploadAvatar } from '../middleware/upload';
import { requireAuth, requireOwnerOrAdmin, requireAdmin } from '../middleware/auth';

const router = Router();

// Apply audit logging to all routes
router.use(auditLogger);

// ===========================================
// USER ROUTES
// ===========================================

// Get current user (from auth token)
router.get('/me', requireAuth, standardRateLimiter, userController.getCurrentUser);

// User CRUD
router.get('/:id', requireAuth, requireOwnerOrAdmin('id'), profileRateLimiter, userController.getUser);
router.put('/:id', requireAuth, requireOwnerOrAdmin('id'), writeRateLimiter, userController.updateUser);
router.delete('/:id', requireAuth, requireOwnerOrAdmin('id'), writeRateLimiter, userController.deleteUser);

// Search users (admin only)
router.get('/', requireAuth, requireAdmin, standardRateLimiter, userController.listUsers);
router.get('/search', requireAuth, requireAdmin, standardRateLimiter, userController.searchUsers);

// ===========================================
// PROFILE ROUTES
// ===========================================

router.get('/:id/profile', requireAuth, requireOwnerOrAdmin('id'), profileRateLimiter, userController.getProfile);
router.put('/:id/profile', requireAuth, requireOwnerOrAdmin('id'), writeRateLimiter, userController.updateProfile);
router.post('/:id/avatar', requireAuth, requireOwnerOrAdmin('id'), uploadAvatar, writeRateLimiter, userController.uploadAvatar);

// Complete profile (for new users)
router.post('/profile/complete', requireAuth, writeRateLimiter, userController.completeProfile);

// ===========================================
// FAVORITES (SAVED LOCATIONS) ROUTES
// ===========================================

router.get('/:id/favorites', requireAuth, requireOwnerOrAdmin('id'), profileRateLimiter, userController.getFavorites);
router.post('/:id/favorites', requireAuth, requireOwnerOrAdmin('id'), writeRateLimiter, userController.addFavorite);
router.put('/:id/favorites/:favoriteId', requireAuth, requireOwnerOrAdmin('id'), writeRateLimiter, userController.updateFavorite);
router.delete('/:id/favorites/:favoriteId', requireAuth, requireOwnerOrAdmin('id'), writeRateLimiter, userController.removeFavorite);

// ===========================================
// ADDRESS ROUTES
// ===========================================

router.get('/:id/addresses', requireAuth, requireOwnerOrAdmin('id'), profileRateLimiter, userController.getAddresses);
router.post('/:id/addresses', requireAuth, requireOwnerOrAdmin('id'), writeRateLimiter, userController.addAddress);
router.put('/:id/addresses/:addressId', requireAuth, requireOwnerOrAdmin('id'), writeRateLimiter, userController.updateAddress);
router.delete('/:id/addresses/:addressId', requireAuth, requireOwnerOrAdmin('id'), writeRateLimiter, userController.removeAddress);

// ===========================================
// PREFERENCES ROUTES
// ===========================================

router.get('/:id/preferences', requireAuth, requireOwnerOrAdmin('id'), profileRateLimiter, userController.getPreferences);
router.put('/:id/preferences', requireAuth, requireOwnerOrAdmin('id'), writeRateLimiter, userController.setPreferences);
router.delete('/:id/preferences/:key', requireAuth, requireOwnerOrAdmin('id'), writeRateLimiter, userController.removePreference);

// ===========================================
// NOTIFICATION SETTINGS ROUTES
// ===========================================

router.get('/:id/notifications', requireAuth, requireOwnerOrAdmin('id'), profileRateLimiter, userController.getNotificationSettings);
router.put('/:id/notifications', requireAuth, requireOwnerOrAdmin('id'), writeRateLimiter, userController.updateNotificationSettings);

// ===========================================
// EMERGENCY CONTACTS ROUTES
// ===========================================

router.get('/:id/emergency-contacts', requireAuth, requireOwnerOrAdmin('id'), profileRateLimiter, userController.getEmergencyContacts);
router.post('/:id/emergency-contacts', requireAuth, requireOwnerOrAdmin('id'), writeRateLimiter, userController.addEmergencyContact);
router.put('/:id/emergency-contacts/:contactId', requireAuth, requireOwnerOrAdmin('id'), writeRateLimiter, userController.updateEmergencyContact);
router.delete('/:id/emergency-contacts/:contactId', requireAuth, requireOwnerOrAdmin('id'), writeRateLimiter, userController.removeEmergencyContact);

// ===========================================
// GDPR COMPLIANCE ROUTES
// ===========================================

// Export my data (GDPR Article 20 - Right to Portability)
router.get('/gdpr/export', requireAuth, standardRateLimiter, userController.exportMyData);

// Delete my data (GDPR Article 17 - Right to Erasure)
router.delete('/gdpr/delete', requireAuth, writeRateLimiter, userController.deleteMyData);

// Anonymize my data (GDPR Article 17 alternative)
router.post('/gdpr/anonymize', requireAuth, writeRateLimiter, userController.anonymizeMyData);

export { router as userRoutes };
