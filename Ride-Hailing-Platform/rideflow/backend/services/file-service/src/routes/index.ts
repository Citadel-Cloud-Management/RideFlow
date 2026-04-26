import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { s3Service, FileCategory } from '../services/s3Service';
import { authMiddleware, verifyOwnership } from '../middleware/auth';
import { logger } from '../config/logger';
import { config } from '../config';

const router = Router();

// ===========================================
// VALIDATION SCHEMAS
// ===========================================

const presignUploadSchema = z.object({
  filename: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(100),
  category: z.enum(['avatars', 'documents', 'vehicles', 'receipts', 'support']),
  fileSize: z.number().int().positive().max(config.upload.maxFileSizeMB * 1024 * 1024).optional(),
});

const confirmUploadSchema = z.object({
  fileKey: z.string().min(1),
});

const validate = (schema: z.ZodSchema) =>
  (req: Request, res: Response, next: NextFunction) => {
    try {
      req.body = schema.parse(req.body);
      next();
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({
          success: false,
          error: 'Validation error',
          details: error.errors,
          requestId: req.requestId,
        });
      }
      next(error);
    }
  };

// ===========================================
// PRESIGNED URL ENDPOINTS
// ===========================================

/**
 * POST /api/v1/files/presign
 * Get a presigned URL for file upload
 */
router.post(
  '/presign',
  authMiddleware,
  validate(presignUploadSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { filename, mimeType, category, fileSize } = req.body;

      // Validate file size if provided
      if (fileSize && fileSize > config.upload.maxFileSizeMB * 1024 * 1024) {
        return res.status(400).json({
          success: false,
          error: `File size exceeds maximum allowed (${config.upload.maxFileSizeMB}MB)`,
          requestId: req.requestId,
        });
      }

      const result = await s3Service.getPresignedUploadUrl(
        filename,
        mimeType,
        category as FileCategory,
        req.user!.id,
        req.user?.tenantId
      );

      res.json({
        success: true,
        data: {
          uploadUrl: result.uploadUrl,
          fileKey: result.fileKey,
          fileId: result.fileId,
          publicUrl: result.publicUrl,
          expiresAt: result.expiresAt.toISOString(),
          maxSizeBytes: config.upload.maxFileSizeMB * 1024 * 1024,
        },
        requestId: req.requestId,
      });
    } catch (error: any) {
      if (error.message.includes('not allowed')) {
        return res.status(400).json({
          success: false,
          error: error.message,
          requestId: req.requestId,
        });
      }
      next(error);
    }
  }
);

/**
 * POST /api/v1/files/confirm
 * Confirm file upload completed
 */
router.post(
  '/confirm',
  authMiddleware,
  validate(confirmUploadSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { fileKey } = req.body;

      const metadata = await s3Service.confirmUpload(fileKey);

      if (!metadata) {
        return res.status(404).json({
          success: false,
          error: 'File not found or upload not completed',
          requestId: req.requestId,
        });
      }

      // Verify ownership
      if (metadata.uploadedBy !== req.user!.id && !['admin', 'super_admin'].includes(req.user!.role)) {
        return res.status(403).json({
          success: false,
          error: 'Access denied',
          requestId: req.requestId,
        });
      }

      res.json({
        success: true,
        data: metadata,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  }
);

// ===========================================
// FILE MANAGEMENT ENDPOINTS
// ===========================================

/**
 * GET /api/v1/files/:fileKey
 * Get file metadata
 */
router.get(
  '/:fileKey(*)',
  authMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const fileKey = req.params.fileKey;

      const metadata = await s3Service.getFileMetadata(fileKey);

      if (!metadata) {
        return res.status(404).json({
          success: false,
          error: 'File not found',
          requestId: req.requestId,
        });
      }

      // Verify tenant isolation
      if (req.user?.tenantId && metadata.tenantId && metadata.tenantId !== req.user.tenantId) {
        return res.status(403).json({
          success: false,
          error: 'Access denied',
          requestId: req.requestId,
        });
      }

      res.json({
        success: true,
        data: metadata,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/files/:fileKey/download
 * Get presigned download URL
 */
router.get(
  '/:fileKey(*)/download',
  authMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const fileKey = req.params.fileKey;
      const filename = req.query.filename as string | undefined;

      const metadata = await s3Service.getFileMetadata(fileKey);

      if (!metadata) {
        return res.status(404).json({
          success: false,
          error: 'File not found',
          requestId: req.requestId,
        });
      }

      // Verify tenant isolation
      if (req.user?.tenantId && metadata.tenantId && metadata.tenantId !== req.user.tenantId) {
        return res.status(403).json({
          success: false,
          error: 'Access denied',
          requestId: req.requestId,
        });
      }

      const downloadUrl = await s3Service.getPresignedDownloadUrl(
        fileKey,
        filename || metadata.filename
      );

      res.json({
        success: true,
        data: {
          downloadUrl,
          filename: metadata.filename,
          mimeType: metadata.mimeType,
          size: metadata.size,
        },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * DELETE /api/v1/files/:fileKey
 * Delete a file
 */
router.delete(
  '/:fileKey(*)',
  authMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const fileKey = req.params.fileKey;

      const metadata = await s3Service.getFileMetadata(fileKey);

      if (!metadata) {
        return res.status(404).json({
          success: false,
          error: 'File not found',
          requestId: req.requestId,
        });
      }

      // Verify ownership or admin
      if (metadata.uploadedBy !== req.user!.id && !['admin', 'super_admin'].includes(req.user!.role)) {
        return res.status(403).json({
          success: false,
          error: 'Access denied',
          requestId: req.requestId,
        });
      }

      await s3Service.deleteFile(fileKey);

      res.json({
        success: true,
        message: 'File deleted',
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/files/list/:category
 * List files by category for current user
 */
router.get(
  '/list/:category',
  authMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const category = req.params.category as FileCategory;
      const limit = Math.min(parseInt(req.query.limit as string) || 100, 1000);

      if (!['avatars', 'documents', 'vehicles', 'receipts', 'support'].includes(category)) {
        return res.status(400).json({
          success: false,
          error: 'Invalid category',
          requestId: req.requestId,
        });
      }

      const files = await s3Service.listFiles(
        category,
        req.user!.id,
        req.user?.tenantId,
        limit
      );

      res.json({
        success: true,
        data: files,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  }
);

// ===========================================
// PUBLIC INFO
// ===========================================

/**
 * GET /api/v1/files/config
 * Get public file upload configuration
 */
router.get('/config', (req: Request, res: Response) => {
  res.json({
    success: true,
    data: {
      maxFileSizeMB: config.upload.maxFileSizeMB,
      allowedMimeTypes: config.upload.allowedMimeTypes,
      allowedExtensions: config.upload.allowedExtensions,
      categories: Object.keys(config.paths),
    },
  });
});

// Error handler
router.use((err: any, req: Request, res: Response, next: NextFunction) => {
  logger.error({ error: err.message, path: req.path }, 'File API error');

  res.status(500).json({
    success: false,
    error: 'Internal server error',
    requestId: req.requestId,
  });
});

export { router as fileRoutes };
