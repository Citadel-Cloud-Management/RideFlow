/**
 * Upload Service
 * Handles file uploads to AWS S3 or local storage
 */

import { v4 as uuidv4 } from 'uuid';
import path from 'path';
import fs from 'fs';
import { logger } from '../utils/logger';

export interface UploadResult {
  success: boolean;
  url?: string;
  key?: string;
  error?: string;
}

export interface FileData {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
  size: number;
}

// Configuration from environment
const config = {
  provider: process.env.STORAGE_PROVIDER || 'local', // 's3' or 'local'
  s3: {
    bucket: process.env.AWS_S3_BUCKET || 'rideflow-uploads',
    region: process.env.AWS_REGION || 'us-east-1',
    accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
    cdnUrl: process.env.CDN_URL || '',
  },
  local: {
    uploadDir: process.env.LOCAL_UPLOAD_DIR || './uploads',
    publicUrl: process.env.PUBLIC_URL || 'http://localhost:3002/uploads',
  },
  maxFileSize: parseInt(process.env.MAX_FILE_SIZE || '5242880', 10), // 5MB default
  allowedMimeTypes: [
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/webp',
  ],
};

// S3 Client placeholder
let s3Client: any = null;

// Initialize S3 client if configured
async function getS3Client() {
  if (config.provider !== 's3') return null;

  if (!s3Client && config.s3.accessKeyId && config.s3.secretAccessKey) {
    try {
      // Dynamic import for AWS SDK v3
      const { S3Client } = await import('@aws-sdk/client-s3');
      s3Client = new S3Client({
        region: config.s3.region,
        credentials: {
          accessKeyId: config.s3.accessKeyId,
          secretAccessKey: config.s3.secretAccessKey,
        },
      });
      logger.info('S3 client initialized');
    } catch (error: any) {
      logger.error('Failed to initialize S3 client', { error: error.message });
    }
  }

  return s3Client;
}

class UploadService {
  /**
   * Upload a file
   */
  async uploadFile(
    file: FileData,
    folder: string = 'general'
  ): Promise<UploadResult> {
    // Validate file
    const validation = this.validateFile(file);
    if (!validation.valid) {
      return { success: false, error: validation.error };
    }

    // Generate unique filename
    const ext = path.extname(file.originalname).toLowerCase();
    const filename = `${folder}/${uuidv4()}${ext}`;

    try {
      if (config.provider === 's3') {
        return await this.uploadToS3(file, filename);
      } else {
        return await this.uploadToLocal(file, filename);
      }
    } catch (error: any) {
      logger.error('File upload failed', { error: error.message, filename });
      return { success: false, error: 'Failed to upload file' };
    }
  }

  /**
   * Upload avatar image
   */
  async uploadAvatar(file: FileData, userId: string): Promise<UploadResult> {
    // Validate it's an image
    if (!file.mimetype.startsWith('image/')) {
      return { success: false, error: 'Only image files are allowed for avatars' };
    }

    // Use user-specific folder
    const folder = `avatars/${userId}`;
    return this.uploadFile(file, folder);
  }

  /**
   * Upload document (for driver verification, etc.)
   */
  async uploadDocument(
    file: FileData,
    userId: string,
    docType: string
  ): Promise<UploadResult> {
    const allowedDocTypes = [
      'image/jpeg',
      'image/png',
      'application/pdf',
    ];

    if (!allowedDocTypes.includes(file.mimetype)) {
      return { success: false, error: 'Invalid document format. Allowed: JPEG, PNG, PDF' };
    }

    const folder = `documents/${userId}/${docType}`;
    return this.uploadFile(file, folder);
  }

  /**
   * Delete a file
   */
  async deleteFile(key: string): Promise<boolean> {
    try {
      if (config.provider === 's3') {
        return await this.deleteFromS3(key);
      } else {
        return await this.deleteFromLocal(key);
      }
    } catch (error: any) {
      logger.error('File deletion failed', { error: error.message, key });
      return false;
    }
  }

  /**
   * Get signed URL for private files (S3 only)
   */
  async getSignedUrl(key: string, expiresIn: number = 3600): Promise<string | null> {
    if (config.provider !== 's3') {
      return `${config.local.publicUrl}/${key}`;
    }

    try {
      const client = await getS3Client();
      if (!client) return null;

      const { getSignedUrl } = await import('@aws-sdk/s3-request-presigner');
      const { GetObjectCommand } = await import('@aws-sdk/client-s3');

      const command = new GetObjectCommand({
        Bucket: config.s3.bucket,
        Key: key,
      });

      const signedUrl = await getSignedUrl(client, command, { expiresIn });
      return signedUrl;
    } catch (error: any) {
      logger.error('Failed to generate signed URL', { error: error.message, key });
      return null;
    }
  }

  // ===================
  // PRIVATE METHODS
  // ===================

  private validateFile(file: FileData): { valid: boolean; error?: string } {
    // Check file size
    if (file.size > config.maxFileSize) {
      return {
        valid: false,
        error: `File size exceeds maximum allowed (${config.maxFileSize / 1024 / 1024}MB)`,
      };
    }

    // Check mime type
    if (!config.allowedMimeTypes.includes(file.mimetype)) {
      return {
        valid: false,
        error: `File type not allowed. Allowed types: ${config.allowedMimeTypes.join(', ')}`,
      };
    }

    return { valid: true };
  }

  private async uploadToS3(file: FileData, key: string): Promise<UploadResult> {
    const client = await getS3Client();
    if (!client) {
      return { success: false, error: 'S3 client not configured' };
    }

    try {
      const { PutObjectCommand } = await import('@aws-sdk/client-s3');

      const command = new PutObjectCommand({
        Bucket: config.s3.bucket,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimetype,
        CacheControl: 'max-age=31536000', // 1 year cache
      });

      await client.send(command);

      // Generate URL
      const url = config.s3.cdnUrl
        ? `${config.s3.cdnUrl}/${key}`
        : `https://${config.s3.bucket}.s3.${config.s3.region}.amazonaws.com/${key}`;

      logger.info('File uploaded to S3', { key, size: file.size });

      return {
        success: true,
        url,
        key,
      };
    } catch (error: any) {
      logger.error('S3 upload failed', { error: error.message, key });
      return { success: false, error: 'Failed to upload to S3' };
    }
  }

  private async uploadToLocal(file: FileData, key: string): Promise<UploadResult> {
    const filePath = path.join(config.local.uploadDir, key);
    const dir = path.dirname(filePath);

    try {
      // Create directory if it doesn't exist
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      // Write file
      fs.writeFileSync(filePath, file.buffer);

      const url = `${config.local.publicUrl}/${key}`;

      logger.info('File uploaded locally', { key, size: file.size });

      return {
        success: true,
        url,
        key,
      };
    } catch (error: any) {
      logger.error('Local upload failed', { error: error.message, key });
      return { success: false, error: 'Failed to save file locally' };
    }
  }

  private async deleteFromS3(key: string): Promise<boolean> {
    const client = await getS3Client();
    if (!client) return false;

    try {
      const { DeleteObjectCommand } = await import('@aws-sdk/client-s3');

      const command = new DeleteObjectCommand({
        Bucket: config.s3.bucket,
        Key: key,
      });

      await client.send(command);
      logger.info('File deleted from S3', { key });
      return true;
    } catch (error: any) {
      logger.error('S3 deletion failed', { error: error.message, key });
      return false;
    }
  }

  private async deleteFromLocal(key: string): Promise<boolean> {
    const filePath = path.join(config.local.uploadDir, key);

    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        logger.info('File deleted locally', { key });
        return true;
      }
      return false;
    } catch (error: any) {
      logger.error('Local deletion failed', { error: error.message, key });
      return false;
    }
  }
}

export const uploadService = new UploadService();
export default uploadService;
