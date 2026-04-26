/**
 * Safety Service API Routes
 *
 * @module safety-service/routes
 * @description Complete API route definitions for safety operations
 *              including SOS alerts, trip sharing, emergency contacts,
 *              driver verification, and incident reporting.
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { safetyService } from '../services/safetyService';
import { adminRateLimit, sensitiveAdminRateLimit } from '../middleware/rateLimit';

const router = Router();

// =============================================================================
// TYPES & INTERFACES
// =============================================================================

/**
 * Extended request with authenticated user information
 */
interface AuthenticatedRequest extends Request {
  user?: {
    userId: string;
    role: 'RIDER' | 'DRIVER' | 'ADMIN';
    sessionId: string;
  };
  userId?: string;
  userType?: 'RIDER' | 'DRIVER';
}

// =============================================================================
// VALIDATION SCHEMAS
// =============================================================================

const userTypeEnum = z.enum(['RIDER', 'DRIVER']);
const alertTypeEnum = z.enum([
  'EMERGENCY',
  'ACCIDENT',
  'HARASSMENT',
  'THREAT',
  'MEDICAL',
  'VEHICLE_ISSUE',
  'OTHER',
]);
const incidentTypeEnum = z.enum([
  'HARASSMENT',
  'ASSAULT',
  'THEFT',
  'ACCIDENT',
  'UNSAFE_DRIVING',
  'INTOXICATION',
  'FRAUD',
  'PROPERTY_DAMAGE',
  'DISCRIMINATION',
  'OTHER',
]);
const severityEnum = z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
const incidentStatusEnum = z.enum([
  'OPEN',
  'INVESTIGATING',
  'PENDING_ACTION',
  'ESCALATED',
  'RESOLVED',
  'CLOSED',
]);

const sosSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  address: z.string().optional(),
  rideId: z.string().uuid().optional(),
  alertType: alertTypeEnum.optional(),
  audioRecordingUrl: z.string().url().optional(),
});

const sosResolveSchema = z.object({
  notes: z.string().min(1).max(1000),
  falseAlarm: z.boolean().optional().default(false),
});

const tripShareSchema = z.object({
  rideId: z.string().uuid(),
  recipients: z
    .array(
      z.object({
        name: z.string().min(1).max(100),
        phone: z.string().optional(),
        email: z.string().email().optional(),
      })
    )
    .min(1)
    .max(5),
  shareLocation: z.boolean().optional().default(true),
  shareETA: z.boolean().optional().default(true),
  shareDriverInfo: z.boolean().optional().default(true),
  shareVehicleInfo: z.boolean().optional().default(true),
  expiresInHours: z.number().int().min(1).max(48).optional().default(24),
});

const emergencyContactSchema = z.object({
  name: z.string().min(1).max(100),
  phone: z.string().min(10).max(20),
  email: z.string().email().optional(),
  relationship: z.string().max(50).optional(),
  isPrimary: z.boolean().optional().default(false),
  notifyOnSOS: z.boolean().optional().default(true),
  notifyOnTripStart: z.boolean().optional().default(false),
});

const incidentSchema = z.object({
  rideId: z.string().uuid().optional(),
  reportedUserId: z.string().uuid().optional(),
  reportedUserType: userTypeEnum.optional(),
  incidentType: incidentTypeEnum,
  severity: severityEnum.optional(),
  description: z.string().min(10).max(2000),
  location: z.string().max(200).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  photoUrls: z.array(z.string().url()).max(5).optional(),
  audioUrl: z.string().url().optional(),
  videoUrl: z.string().url().optional(),
});

const incidentUpdateSchema = z.object({
  status: incidentStatusEnum,
  assignedTo: z.string().optional(),
  resolution: z.string().max(2000).optional(),
  driverSuspended: z.boolean().optional(),
  riderBanned: z.boolean().optional(),
  refundIssued: z.boolean().optional(),
  compensationAmount: z.number().min(0).optional(),
});

const verificationUpdateSchema = z.object({
  driverId: z.string().uuid(),
  backgroundCheckStatus: z.enum(['PENDING', 'IN_PROGRESS', 'VERIFIED', 'REJECTED', 'EXPIRED']).optional(),
  criminalRecordStatus: z.enum(['PENDING', 'IN_PROGRESS', 'VERIFIED', 'REJECTED', 'EXPIRED']).optional(),
  criminalRecordClear: z.boolean().optional(),
  licenseVerified: z.boolean().optional(),
  licenseNumber: z.string().optional(),
  licenseExpiry: z.string().datetime().optional(),
  identityVerified: z.boolean().optional(),
  identityDocType: z.string().optional(),
  identityDocNumber: z.string().optional(),
  vehicleVerified: z.boolean().optional(),
  vehicleInspectionDate: z.string().datetime().optional(),
  vehicleInsuranceExpiry: z.string().datetime().optional(),
  photoVerified: z.boolean().optional(),
  photoMatchScore: z.number().min(0).max(1).optional(),
});

const safetyZoneCheckSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});

// =============================================================================
// MIDDLEWARE
// =============================================================================

/**
 * Authentication middleware - extracts user info from token or headers
 */
const authenticate = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    const userId = req.headers['x-user-id'] as string;
    const userType = (req.headers['x-user-type'] as string) || 'RIDER';

    // For internal service calls, accept headers
    if (userId) {
      req.userId = userId;
      req.userType = userType as 'RIDER' | 'DRIVER';
      return next();
    }

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Authentication required',
        },
      });
      return;
    }

    // In production: verify token with auth service
    // const token = authHeader.substring(7);
    // const payload = await authService.verifyToken(token);
    // req.user = payload;
    // req.userId = payload.userId;
    // req.userType = payload.role === 'DRIVER' ? 'DRIVER' : 'RIDER';

    req.userId = userId || 'test-user-id';
    req.userType = (userType as 'RIDER' | 'DRIVER') || 'RIDER';
    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Admin authentication required
 */
const requireAdmin = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void => {
  const isAdmin =
    req.user?.role === 'ADMIN' || req.headers['x-admin-key'] === process.env.ADMIN_API_KEY;

  if (!isAdmin) {
    res.status(403).json({
      success: false,
      error: {
        code: 'FORBIDDEN',
        message: 'Admin access required',
      },
    });
    return;
  }
  next();
};

/**
 * Request validation middleware factory
 */
const validate = <T>(schema: z.ZodSchema<T>) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      const validated = schema.parse(req.body);
      req.body = validated;
      next();
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Request validation failed',
            details: error.errors.map((e) => ({
              field: e.path.join('.'),
              message: e.message,
            })),
          },
        });
        return;
      }
      next(error);
    }
  };
};

/**
 * Query validation middleware factory
 */
const validateQuery = <T>(schema: z.ZodSchema<T>) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      const validated = schema.parse(req.query);
      req.query = validated as any;
      next();
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Query validation failed',
            details: error.errors.map((e) => ({
              field: e.path.join('.'),
              message: e.message,
            })),
          },
        });
        return;
      }
      next(error);
    }
  };
};

/**
 * Async handler wrapper for consistent error handling
 */
const asyncHandler = (
  fn: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>
) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req as AuthenticatedRequest, res, next)).catch(next);
  };
};

// =============================================================================
// SOS ALERT ENDPOINTS
// =============================================================================

/**
 * @api {post} /safety/sos Trigger SOS Alert
 * @apiName TriggerSOS
 * @apiGroup SOS
 * @apiVersion 1.0.0
 *
 * @apiDescription Trigger an emergency SOS alert. This will notify emergency contacts,
 *                 the safety team, and may notify authorities for critical situations.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiBody {Number} latitude Current latitude
 * @apiBody {Number} longitude Current longitude
 * @apiBody {String} [address] Human-readable address
 * @apiBody {String} [rideId] Associated ride ID
 * @apiBody {String="EMERGENCY","ACCIDENT","HARASSMENT","THREAT","MEDICAL","VEHICLE_ISSUE","OTHER"} [alertType] Type of emergency
 * @apiBody {String} [audioRecordingUrl] URL to audio recording
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data SOS alert record
 * @apiSuccess {String} data.id Alert ID
 * @apiSuccess {String} data.status Alert status
 * @apiSuccess {Boolean} data.emergencyContactsNotified Whether contacts were notified
 *
 * @apiSuccessExample {json} Success-Response:
 *     HTTP/1.1 201 Created
 *     {
 *       "success": true,
 *       "data": {
 *         "id": "uuid",
 *         "status": "ACTIVE",
 *         "priority": "CRITICAL",
 *         "emergencyContactsNotified": true
 *       }
 *     }
 */
router.post(
  '/sos',
  authenticate,
  validate(sosSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.userId!;
    const userType = req.userType!;
    const { latitude, longitude, address, rideId, alertType, audioRecordingUrl } = req.body;

    const alert = await safetyService.triggerSOS(
      userId,
      userType as any,
      { lat: latitude, lng: longitude, address },
      { rideId, alertType, audioRecordingUrl }
    );

    res.status(201).json({
      success: true,
      data: alert,
    });
  })
);

/**
 * @api {post} /safety/sos/:id/acknowledge Acknowledge SOS Alert
 * @apiName AcknowledgeSOS
 * @apiGroup SOS
 * @apiVersion 1.0.0
 *
 * @apiDescription Acknowledge an SOS alert (admin/safety team action).
 * Rate limit: 20 requests per 15 minutes (sensitive operation)
 *
 * @apiHeader {String} Authorization Bearer token with admin role
 *
 * @apiParam {String} id SOS alert ID
 *
 * @apiBody {String} [responderId] ID of the responder
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Updated alert
 */
router.post(
  '/sos/:id/acknowledge',
  sensitiveAdminRateLimit,
  requireAdmin,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const { responderId } = req.body;

    const alert = await safetyService.acknowledgeSOS(id, responderId || 'support-agent');

    res.json({
      success: true,
      data: alert,
    });
  })
);

/**
 * @api {post} /safety/sos/:id/resolve Resolve SOS Alert
 * @apiName ResolveSOS
 * @apiGroup SOS
 * @apiVersion 1.0.0
 *
 * @apiDescription Resolve an SOS alert (admin/safety team action).
 * Rate limit: 20 requests per 15 minutes (sensitive operation)
 *
 * @apiHeader {String} Authorization Bearer token with admin role
 *
 * @apiParam {String} id SOS alert ID
 *
 * @apiBody {String} notes Resolution notes
 * @apiBody {Boolean} [falseAlarm=false] Whether this was a false alarm
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Resolved alert
 */
router.post(
  '/sos/:id/resolve',
  sensitiveAdminRateLimit,
  requireAdmin,
  validate(sosResolveSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const { notes, falseAlarm } = req.body;

    const alert = await safetyService.resolveSOS(id, { notes, falseAlarm });

    res.json({
      success: true,
      data: alert,
    });
  })
);

/**
 * @api {get} /safety/sos/active Get Active SOS Alerts
 * @apiName GetActiveSOS
 * @apiGroup SOS
 * @apiVersion 1.0.0
 *
 * @apiDescription Get all currently active SOS alerts (admin/safety team).
 * Rate limit: 100 requests per 15 minutes
 *
 * @apiHeader {String} Authorization Bearer token with admin role
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Array} data Array of active alerts
 */
router.get(
  '/sos/active',
  adminRateLimit,
  requireAdmin,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const alerts = await safetyService.getActiveSOSAlerts();

    res.json({
      success: true,
      data: alerts,
    });
  })
);

// =============================================================================
// TRIP SHARING ENDPOINTS
// =============================================================================

/**
 * @api {post} /safety/share-trip Share Trip with Contacts
 * @apiName ShareTrip
 * @apiGroup Trip Sharing
 * @apiVersion 1.0.0
 *
 * @apiDescription Share trip details with trusted contacts. They will receive
 *                 a link to track the ride in real-time.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiBody {String} rideId Ride ID to share
 * @apiBody {Array} recipients Array of recipients (1-5)
 * @apiBody {String} recipients.name Recipient name
 * @apiBody {String} [recipients.phone] Recipient phone
 * @apiBody {String} [recipients.email] Recipient email
 * @apiBody {Boolean} [shareLocation=true] Share real-time location
 * @apiBody {Boolean} [shareETA=true] Share ETA
 * @apiBody {Boolean} [shareDriverInfo=true] Share driver information
 * @apiBody {Boolean} [shareVehicleInfo=true] Share vehicle information
 * @apiBody {Number} [expiresInHours=24] Hours until share expires
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Trip share record
 * @apiSuccess {String} data.shareCode Unique share code
 * @apiSuccess {String} data.shareUrl URL for tracking
 * @apiSuccess {Array} data.notifiedContacts Contacts that were notified
 *
 * @apiSuccessExample {json} Success-Response:
 *     HTTP/1.1 201 Created
 *     {
 *       "success": true,
 *       "data": {
 *         "id": "uuid",
 *         "shareCode": "ABC123",
 *         "shareUrl": "https://ride.flow/track/ABC123",
 *         "expiresAt": "2025-01-16T10:00:00Z",
 *         "notifiedContacts": ["john@email.com"]
 *       }
 *     }
 */
router.post(
  '/share-trip',
  authenticate,
  validate(tripShareSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const riderId = req.userId!;
    const {
      rideId,
      recipients,
      shareLocation,
      shareETA,
      shareDriverInfo,
      shareVehicleInfo,
      expiresInHours,
    } = req.body;

    const share = await safetyService.createTripShare(rideId, riderId, recipients, {
      shareLocation,
      shareETA,
      shareDriverInfo,
      shareVehicleInfo,
      expiresInHours,
    });

    res.status(201).json({
      success: true,
      data: share,
    });
  })
);

// Legacy endpoint (kept for backwards compatibility)
router.post(
  '/trip-share',
  authenticate,
  validate(tripShareSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const riderId = req.userId!;
    const {
      rideId,
      recipients,
      shareLocation,
      shareETA,
      shareDriverInfo,
      shareVehicleInfo,
      expiresInHours,
    } = req.body;

    const share = await safetyService.createTripShare(rideId, riderId, recipients, {
      shareLocation,
      shareETA,
      shareDriverInfo,
      shareVehicleInfo,
      expiresInHours,
    });

    res.status(201).json({
      success: true,
      data: share,
    });
  })
);

/**
 * @api {get} /safety/trip-share/:code Get Shared Trip Details
 * @apiName GetSharedTrip
 * @apiGroup Trip Sharing
 * @apiVersion 1.0.0
 *
 * @apiDescription Get shared trip details (public endpoint for share recipients).
 *
 * @apiParam {String} code Share code
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Trip details (based on share settings)
 */
router.get(
  '/trip-share/:code',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { code } = req.params;
    const details = await safetyService.getSharedTripDetails(code);

    // Record view
    await safetyService.recordShareView(code);

    res.json({
      success: true,
      data: details,
    });
  })
);

/**
 * @api {delete} /safety/trip-share/:id Stop Trip Sharing
 * @apiName StopTripShare
 * @apiGroup Trip Sharing
 * @apiVersion 1.0.0
 *
 * @apiDescription Stop sharing a trip (deactivates the share link).
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiParam {String} id Trip share ID
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {String} message Confirmation message
 */
router.delete(
  '/trip-share/:id',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    await safetyService.stopTripShare(id);

    res.json({
      success: true,
      message: 'Trip sharing stopped',
    });
  })
);

// =============================================================================
// EMERGENCY CONTACTS ENDPOINTS
// =============================================================================

/**
 * @api {get} /safety/contacts Get Emergency Contacts
 * @apiName GetContacts
 * @apiGroup Emergency Contacts
 * @apiVersion 1.0.0
 *
 * @apiDescription Get all emergency contacts for the authenticated user.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Array} data Array of emergency contacts
 * @apiSuccess {String} data.id Contact ID
 * @apiSuccess {String} data.name Contact name
 * @apiSuccess {String} data.phone Phone number
 * @apiSuccess {String} [data.email] Email address
 * @apiSuccess {String} [data.relationship] Relationship
 * @apiSuccess {Boolean} data.isPrimary Is primary contact
 * @apiSuccess {Boolean} data.notifyOnSOS Notify on SOS
 */
router.get(
  '/contacts',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.userId!;
    const userType = req.userType!;

    const contacts = await safetyService.getEmergencyContacts(userId, userType as any);

    res.json({
      success: true,
      data: contacts,
    });
  })
);

/**
 * @api {post} /safety/contacts Add Emergency Contact
 * @apiName AddContact
 * @apiGroup Emergency Contacts
 * @apiVersion 1.0.0
 *
 * @apiDescription Add a new emergency contact.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiBody {String} name Contact name
 * @apiBody {String} phone Contact phone number
 * @apiBody {String} [email] Contact email
 * @apiBody {String} [relationship] Relationship to user
 * @apiBody {Boolean} [isPrimary=false] Set as primary contact
 * @apiBody {Boolean} [notifyOnSOS=true] Notify on SOS
 * @apiBody {Boolean} [notifyOnTripStart=false] Notify when trips start
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Created contact
 */
router.post(
  '/contacts',
  authenticate,
  validate(emergencyContactSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.userId!;
    const userType = req.userType!;

    const contact = await safetyService.addEmergencyContact(userId, userType as any, req.body);

    res.status(201).json({
      success: true,
      data: contact,
    });
  })
);

/**
 * @api {delete} /safety/contacts/:id Remove Emergency Contact
 * @apiName RemoveContact
 * @apiGroup Emergency Contacts
 * @apiVersion 1.0.0
 *
 * @apiDescription Remove an emergency contact.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiParam {String} id Contact ID
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {String} message Confirmation message
 */
router.delete(
  '/contacts/:id',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    await safetyService.removeEmergencyContact(id);

    res.json({
      success: true,
      message: 'Contact removed',
    });
  })
);

// Legacy endpoints (kept for backwards compatibility)
router.post(
  '/emergency-contacts',
  authenticate,
  validate(emergencyContactSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.userId!;
    const userType = req.userType!;

    const contact = await safetyService.addEmergencyContact(userId, userType as any, req.body);

    res.status(201).json({
      success: true,
      data: contact,
    });
  })
);

router.get(
  '/emergency-contacts',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.userId!;
    const userType = req.userType!;

    const contacts = await safetyService.getEmergencyContacts(userId, userType as any);

    res.json({
      success: true,
      data: contacts,
    });
  })
);

router.delete(
  '/emergency-contacts/:id',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    await safetyService.removeEmergencyContact(id);

    res.json({
      success: true,
      message: 'Contact removed',
    });
  })
);

// =============================================================================
// DRIVER VERIFICATION ENDPOINTS
// =============================================================================

/**
 * @api {post} /safety/verification/initiate Initiate Driver Verification
 * @apiName InitiateVerification
 * @apiGroup Driver Verification
 * @apiVersion 1.0.0
 *
 * @apiDescription Start the driver verification process.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Verification record
 */
router.post(
  '/verification/initiate',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const driverId = req.userId!;
    const verification = await safetyService.initiateDriverVerification(driverId);

    res.status(201).json({
      success: true,
      data: verification,
    });
  })
);

/**
 * @api {get} /safety/verification/status Get Verification Status
 * @apiName GetVerificationStatus
 * @apiGroup Driver Verification
 * @apiVersion 1.0.0
 *
 * @apiDescription Get the current verification status for a driver.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Verification status
 */
router.get(
  '/verification/status',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const driverId = req.userId!;
    const status = await safetyService.getDriverVerificationStatus(driverId);

    res.json({
      success: true,
      data: status,
    });
  })
);

/**
 * @api {put} /safety/verification/update Update Verification Status
 * @apiName UpdateVerification
 * @apiGroup Driver Verification
 * @apiVersion 1.0.0
 *
 * @apiDescription Update verification status (admin only).
 * Rate limit: 20 requests per 15 minutes (sensitive operation)
 *
 * @apiHeader {String} Authorization Bearer token with admin role
 *
 * @apiBody {String} driverId Driver ID
 * @apiBody {String} [backgroundCheckStatus] Background check status
 * @apiBody {Boolean} [criminalRecordClear] Criminal record clear
 * @apiBody {Boolean} [licenseVerified] License verified
 * @apiBody {Boolean} [identityVerified] Identity verified
 * @apiBody {Boolean} [vehicleVerified] Vehicle verified
 * @apiBody {Boolean} [photoVerified] Photo verified
 * @apiBody {Number} [photoMatchScore] Photo match score (0-1)
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Updated verification
 */
router.put(
  '/verification/update',
  sensitiveAdminRateLimit,
  requireAdmin,
  validate(verificationUpdateSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { driverId, ...updates } = req.body;

    // Convert date strings to Date objects
    if (updates.licenseExpiry) {
      updates.licenseExpiry = new Date(updates.licenseExpiry);
    }
    if (updates.vehicleInspectionDate) {
      updates.vehicleInspectionDate = new Date(updates.vehicleInspectionDate);
    }
    if (updates.vehicleInsuranceExpiry) {
      updates.vehicleInsuranceExpiry = new Date(updates.vehicleInsuranceExpiry);
    }

    const verification = await safetyService.updateVerificationStatus(driverId, updates);

    res.json({
      success: true,
      data: verification,
    });
  })
);

// =============================================================================
// INCIDENT REPORTING ENDPOINTS
// =============================================================================

/**
 * @api {post} /safety/report Report Safety Incident
 * @apiName ReportSafetyIncident
 * @apiGroup Incidents
 * @apiVersion 1.0.0
 *
 * @apiDescription Report a safety incident during or after a ride.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiBody {String} [rideId] Associated ride ID
 * @apiBody {String} [reportedUserId] ID of user being reported
 * @apiBody {String="RIDER","DRIVER"} [reportedUserType] Type of reported user
 * @apiBody {String="HARASSMENT","ASSAULT","THEFT","ACCIDENT","UNSAFE_DRIVING","INTOXICATION","FRAUD","PROPERTY_DAMAGE","DISCRIMINATION","OTHER"} incidentType Type of incident
 * @apiBody {String="LOW","MEDIUM","HIGH","CRITICAL"} [severity] Incident severity
 * @apiBody {String} description Detailed description (10-2000 chars)
 * @apiBody {String} [location] Location description
 * @apiBody {Number} [latitude] Latitude
 * @apiBody {Number} [longitude] Longitude
 * @apiBody {Array} [photoUrls] Photo evidence URLs (max 5)
 * @apiBody {String} [audioUrl] Audio evidence URL
 * @apiBody {String} [videoUrl] Video evidence URL
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Incident report
 * @apiSuccess {String} data.id Incident ID
 * @apiSuccess {String} data.status Incident status
 * @apiSuccess {String} data.caseNumber Case number for reference
 *
 * @apiSuccessExample {json} Success-Response:
 *     HTTP/1.1 201 Created
 *     {
 *       "success": true,
 *       "data": {
 *         "id": "uuid",
 *         "caseNumber": "INC-2025-001234",
 *         "status": "OPEN",
 *         "severity": "MEDIUM",
 *         "createdAt": "2025-01-15T10:00:00Z"
 *       }
 *     }
 */
router.post(
  '/report',
  authenticate,
  validate(incidentSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const reporterId = req.userId!;
    const reporterType = req.userType!;

    const report = await safetyService.reportIncident(reporterId, reporterType as any, req.body);

    res.status(201).json({
      success: true,
      data: report,
    });
  })
);

// Legacy incidents endpoint (kept for backwards compatibility)
router.post(
  '/incidents',
  authenticate,
  validate(incidentSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const reporterId = req.userId!;
    const reporterType = req.userType!;

    const report = await safetyService.reportIncident(reporterId, reporterType as any, req.body);

    res.status(201).json({
      success: true,
      data: report,
    });
  })
);

/**
 * @api {get} /safety/incidents Get User Incidents
 * @apiName GetUserIncidents
 * @apiGroup Incidents
 * @apiVersion 1.0.0
 *
 * @apiDescription Get incidents related to the authenticated user.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Array} data Array of incidents
 */
router.get(
  '/incidents',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.userId!;
    const userType = req.userType!;

    const incidents = await safetyService.getIncidentsByUser(userId, userType as any);

    res.json({
      success: true,
      data: incidents,
    });
  })
);

/**
 * @api {put} /safety/incidents/:id/status Update Incident Status
 * @apiName UpdateIncidentStatus
 * @apiGroup Incidents
 * @apiVersion 1.0.0
 *
 * @apiDescription Update incident status and resolution (admin only).
 * Rate limit: 20 requests per 15 minutes (sensitive operation)
 *
 * @apiHeader {String} Authorization Bearer token with admin role
 *
 * @apiParam {String} id Incident ID
 *
 * @apiBody {String="OPEN","UNDER_REVIEW","ESCALATED","RESOLVED","CLOSED","DISMISSED"} status New status
 * @apiBody {String} [assignedTo] Assigned investigator
 * @apiBody {String} [resolution] Resolution notes
 * @apiBody {Boolean} [driverSuspended] Driver suspended
 * @apiBody {Boolean} [riderBanned] Rider banned
 * @apiBody {Boolean} [refundIssued] Refund issued
 * @apiBody {Number} [compensationAmount] Compensation amount
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Updated incident
 */
router.put(
  '/incidents/:id/status',
  sensitiveAdminRateLimit,
  requireAdmin,
  validate(incidentUpdateSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const { status, ...updates } = req.body;

    const incident = await safetyService.updateIncidentStatus(id, status, updates);

    res.json({
      success: true,
      data: incident,
    });
  })
);

// =============================================================================
// SAFETY SCORE ENDPOINTS
// =============================================================================

/**
 * @api {get} /safety/safety-score/:userId Get User Safety Score
 * @apiName GetUserSafetyScore
 * @apiGroup Safety Score
 * @apiVersion 1.0.0
 *
 * @apiDescription Get the safety score for a specific user.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiParam {String} userId User ID to get safety score for
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Safety score details
 * @apiSuccess {Number} data.score Overall safety score (0-100)
 * @apiSuccess {String} data.level Safety level (Excellent, Good, Fair, Poor)
 * @apiSuccess {Object} data.breakdown Score breakdown by category
 * @apiSuccess {Number} data.breakdown.rideHistory Score from ride history
 * @apiSuccess {Number} data.breakdown.verificationStatus Score from verifications
 * @apiSuccess {Number} data.breakdown.incidentHistory Score from incident history
 * @apiSuccess {Number} data.breakdown.ratings Score from ratings
 * @apiSuccess {Date} data.lastUpdated When score was last calculated
 *
 * @apiSuccessExample {json} Success-Response:
 *     HTTP/1.1 200 OK
 *     {
 *       "success": true,
 *       "data": {
 *         "userId": "uuid",
 *         "score": 95,
 *         "level": "Excellent",
 *         "breakdown": {
 *           "rideHistory": 100,
 *           "verificationStatus": 100,
 *           "incidentHistory": 90,
 *           "ratings": 92
 *         },
 *         "lastUpdated": "2025-01-15T10:00:00Z"
 *       }
 *     }
 */
router.get(
  '/safety-score/:userId',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { userId } = req.params;
    const score = await safetyService.getSafetyScore(userId);

    res.json({
      success: true,
      data: {
        userId,
        ...score,
      },
    });
  })
);

// Legacy endpoint - get own safety score
router.get(
  '/score',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.userId!;
    const score = await safetyService.getSafetyScore(userId);

    res.json({
      success: true,
      data: score,
    });
  })
);

/**
 * @api {post} /safety/score/recalculate Recalculate Safety Score
 * @apiName RecalculateSafetyScore
 * @apiGroup Safety Score
 * @apiVersion 1.0.0
 *
 * @apiDescription Trigger a recalculation of the user's safety score.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Updated safety score
 */
router.post(
  '/score/recalculate',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.userId!;
    const score = await safetyService.recalculateSafetyScore(userId);

    res.json({
      success: true,
      data: score,
    });
  })
);

// =============================================================================
// SAFETY ZONES ENDPOINTS
// =============================================================================

/**
 * @api {get} /safety/zones/check Check Safety Zone
 * @apiName CheckSafetyZone
 * @apiGroup Safety Zones
 * @apiVersion 1.0.0
 *
 * @apiDescription Check if a location is within a safety zone.
 *
 * @apiQuery {Number} lat Latitude
 * @apiQuery {Number} lng Longitude
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Zone check result
 * @apiSuccess {Boolean} data.inZone Whether location is in a zone
 * @apiSuccess {Object} [data.zone] Zone details if in zone
 */
router.get(
  '/zones/check',
  validateQuery(safetyZoneCheckSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const lat = parseFloat(req.query.lat as string);
    const lng = parseFloat(req.query.lng as string);

    const zone = await safetyService.checkSafetyZone(lat, lng);

    res.json({
      success: true,
      data: { inZone: !!zone, zone },
    });
  })
);

/**
 * @api {get} /safety/zones/nearby Get Nearby Safety Zones
 * @apiName GetNearbySafetyZones
 * @apiGroup Safety Zones
 * @apiVersion 1.0.0
 *
 * @apiDescription Get safety zones near a location.
 *
 * @apiQuery {Number} lat Latitude
 * @apiQuery {Number} lng Longitude
 * @apiQuery {Number} [radius=5] Search radius in km
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Array} data Array of nearby zones
 */
router.get(
  '/zones/nearby',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const latStr = req.query.lat as string | undefined;
    const lngStr = req.query.lng as string | undefined;
    const radiusStr = req.query.radius as string | undefined;

    if (!latStr || !lngStr) {
      res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'lat and lng are required',
        },
      });
      return;
    }

    const zones = await safetyService.getNearbySafetyZones(
      parseFloat(latStr),
      parseFloat(lngStr),
      radiusStr ? parseFloat(radiusStr) : 5
    );

    res.json({
      success: true,
      data: zones,
    });
  })
);

// =============================================================================
// ERROR HANDLER
// =============================================================================

/**
 * Global error handler for safety routes
 */
router.use((err: Error, _req: Request, res: Response, _next: NextFunction): void => {
  console.error('Safety route error:', err);

  // Handle known error types
  if (err.message.includes('not found')) {
    res.status(404).json({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: err.message,
      },
    });
    return;
  }

  if (err.message.includes('expired') || err.message.includes('invalid')) {
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_REQUEST',
        message: err.message,
      },
    });
    return;
  }

  if (err.message.includes('already exists')) {
    res.status(409).json({
      success: false,
      error: {
        code: 'CONFLICT',
        message: err.message,
      },
    });
    return;
  }

  // Default error response
  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: process.env.NODE_ENV === 'production' ? 'An unexpected error occurred' : err.message,
    },
  });
});

export default router;
export { router as safetyRoutes };
