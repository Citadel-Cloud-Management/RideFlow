import { Router } from 'express';
import { userController } from '../controllers/userController';

const router = Router();

// ===========================================
// USER ROUTES
// ===========================================

// Get current user (from auth token)
router.get('/me', userController.getCurrentUser);

// User CRUD
router.get('/:id', userController.getUser);
router.put('/:id', userController.updateUser);
router.delete('/:id', userController.deleteUser);

// Search users (admin)
router.get('/', userController.listUsers);
router.get('/search', userController.searchUsers);

// ===========================================
// PROFILE ROUTES
// ===========================================

router.get('/:id/profile', userController.getProfile);
router.put('/:id/profile', userController.updateProfile);
router.post('/:id/avatar', userController.uploadAvatar);

// Complete profile (for new users)
router.post('/profile/complete', userController.completeProfile);

// ===========================================
// FAVORITES (SAVED LOCATIONS) ROUTES
// ===========================================

router.get('/:id/favorites', userController.getFavorites);
router.post('/:id/favorites', userController.addFavorite);
router.put('/:id/favorites/:favoriteId', userController.updateFavorite);
router.delete('/:id/favorites/:favoriteId', userController.removeFavorite);

// ===========================================
// ADDRESS ROUTES
// ===========================================

router.get('/:id/addresses', userController.getAddresses);
router.post('/:id/addresses', userController.addAddress);
router.put('/:id/addresses/:addressId', userController.updateAddress);
router.delete('/:id/addresses/:addressId', userController.removeAddress);

// ===========================================
// PREFERENCES ROUTES
// ===========================================

router.get('/:id/preferences', userController.getPreferences);
router.put('/:id/preferences', userController.setPreferences);
router.delete('/:id/preferences/:key', userController.removePreference);

// ===========================================
// NOTIFICATION SETTINGS ROUTES
// ===========================================

router.get('/:id/notifications', userController.getNotificationSettings);
router.put('/:id/notifications', userController.updateNotificationSettings);

// ===========================================
// EMERGENCY CONTACTS ROUTES
// ===========================================

router.get('/:id/emergency-contacts', userController.getEmergencyContacts);
router.post('/:id/emergency-contacts', userController.addEmergencyContact);
router.put('/:id/emergency-contacts/:contactId', userController.updateEmergencyContact);
router.delete('/:id/emergency-contacts/:contactId', userController.removeEmergencyContact);

export { router as userRoutes };
