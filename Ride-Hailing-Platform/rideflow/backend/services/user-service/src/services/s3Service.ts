/**
 * S3 Service
 * Enhanced AWS S3 integration for file uploads
 * Provides pre-signed URLs, image processing, and health checks
 */

import { v4 as uuidv4 } from 'uuid';
import { logger } from '../utils/logger';

// Import AWS SDK types
import type { S3Client as S3ClientType } from '@aws-sdk/client-s3';

export interface S3UploadResult {
  success: boolean;
  url?: string;
  key?: string;
  error?: string;
  metadata?: {
    size: number;
    contentType: string;
    originalName: string;
    etag?: string;
  };
}

export interface PresignedUrlResult {
  success: boolean;
  uploadUrl?: string;
  downloadUrl?: string;
  key?: string;
  expiresIn?: number;
  error?: string;
  fields?: Record<string, string>;
}

export interface S3Config {
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  cdnUrl?: string;
}

// Configuration from environment
const s3Config: S3Config = {
  bucket: process.env.AWS_S3_BUCKET || 'rideflow-uploads',
  region: process.env.AWS_REGION || 'us-east-1',
  accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
  cdnUrl: process.env.CDN_URL || '',
};

// Allowed file types for uploads
const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
];

const MAX_FILE_SIZE = parseInt(process.env.MAX_FILE_SIZE || '5242880', 10); // 5MB

// Avatar-specific settings
const AVATAR_CONFIG = {
  maxWidth: 500,
  maxHeight: 500,
  quality: 85,
  format: 'webp' as const,
};

// S3 Client singleton
let s3Client: S3ClientType | null = null;

/**
 * Initialize and return S3 client
 */
async function getS3Client(): Promise<S3ClientType | null> {
  if (!s3Config.accessKeyId || !s3Config.secretAccessKey) {
    logger.warn('S3 credentials not configured');
    return null;
  }

  if (!s3Client) {
    try {
      const { S3Client } = await import('@aws-sdk/client-s3');
      s3Client = new S3Client({
        region: s3Config.region,
        credentials: {
          accessKeyId: s3Config.accessKeyId,
          secretAccessKey: s3Config.secretAccessKey,
        },
        maxAttempts: 3,
      });
      logger.info('S3 client initialized', {
        region: s3Config.region,
        bucket: s3Config.bucket
      });
    } catch (error: any) {
      logger.error('Failed to initialize S3 client', { error: error.message });
      return null;
    }
  }

  return s3Client;
}

/**
 * Process image using sharp library
 */
async function processImage(
  buffer: Buffer,
  options: { maxWidth?: number; maxHeight?: number; quality?: number; format?: 'jpeg' | 'png' | 'webp' } = {}
): Promise<{ buffer: Buffer; format: string; width: number; height: number }> {
  try {
    const sharp = (await import('sharp')).default;

    const {
      maxWidth = AVATAR_CONFIG.maxWidth,
      maxHeight = AVATAR_CONFIG.maxHeight,
      quality = AVATAR_CONFIG.quality,
      format = AVATAR_CONFIG.format,
    } = options;

    // Get image metadata first
    const metadata = await sharp(buffer).metadata();

    let processor = sharp(buffer)
      .resize(maxWidth, maxHeight, {
        fit: 'inside',
        withoutEnlargement: true,
      });

    // Convert to specified format
    switch (format) {
      case 'webp':
        processor = processor.webp({ quality });
        break;
      case 'jpeg':
        processor = processor.jpeg({ quality, mozjpeg: true });
        break;
      case 'png':
        processor = processor.png({ compressionLevel: 9 });
        break;
    }

    const processedBuffer = await processor.toBuffer();
    const processedMetadata = await sharp(processedBuffer).metadata();

    return {
      buffer: processedBuffer,
      format,
      width: processedMetadata.width || maxWidth,
      height: processedMetadata.height || maxHeight,
    };
  } catch (error: any) {
    logger.warn('Image processing failed, using original', { error: error.message });
    return { buffer, format: 'original', width: 0, height: 0 };
  }
}

class S3Service {
  /**
   * Check if S3 is configured
   */
  isConfigured(): boolean {
    return !!(s3Config.accessKeyId && s3Config.secretAccessKey && s3Config.bucket);
  }

  /**
   * Upload a file directly to S3
   */
  async uploadFile(
    buffer: Buffer,
    key: string,
    contentType: string,
    metadata?: Record<string, string>
  ): Promise<S3UploadResult> {
    const client = await getS3Client();
    if (!client) {
      return { success: false, error: 'S3 client not configured' };
    }

    try {
      const { PutObjectCommand } = await import('@aws-sdk/client-s3');

      const command = new PutObjectCommand({
        Bucket: s3Config.bucket,
        Key: key,
        Body: buffer,
        ContentType: contentType,
        CacheControl: 'max-age=31536000', // 1 year cache
        Metadata: {
          ...metadata,
          uploadedAt: new Date().toISOString(),
        },
      });

      const response = await client.send(command);

      // Generate URL
      const url = s3Config.cdnUrl
        ? `${s3Config.cdnUrl}/${key}`
        : `https://${s3Config.bucket}.s3.${s3Config.region}.amazonaws.com/${key}`;

      logger.info('File uploaded to S3', { key, size: buffer.length });

      return {
        success: true,
        url,
        key,
        metadata: {
          size: buffer.length,
          contentType,
          originalName: key.split('/').pop() || key,
          etag: response.ETag,
        },
      };
    } catch (error: any) {
      logger.error('S3 upload failed', { error: error.message, key });
      return { success: false, error: `Failed to upload to S3: ${error.message}` };
    }
  }

  /**
   * Upload avatar with automatic image processing
   */
  async uploadAvatar(
    buffer: Buffer,
    userId: string,
    originalName: string,
    mimeType: string
  ): Promise<S3UploadResult> {
    // Validate mime type
    if (!mimeType.startsWith('image/')) {
      return { success: false, error: 'Only image files are allowed for avatars' };
    }

    // Validate file size
    if (buffer.length > MAX_FILE_SIZE) {
      return { success: false, error: `File size exceeds maximum allowed (${MAX_FILE_SIZE / 1024 / 1024}MB)` };
    }

    try {
      // Process image
      const processed = await processImage(buffer, {
        maxWidth: AVATAR_CONFIG.maxWidth,
        maxHeight: AVATAR_CONFIG.maxHeight,
        quality: AVATAR_CONFIG.quality,
        format: AVATAR_CONFIG.format,
      });

      // Generate unique key
      const ext = processed.format === 'original' ? mimeType.split('/')[1] : processed.format;
      const key = `avatars/${userId}/${uuidv4()}.${ext}`;

      const result = await this.uploadFile(
        processed.buffer,
        key,
        processed.format === 'original' ? mimeType : `image/${processed.format}`,
        {
          userId,
          originalName,
          processedWidth: String(processed.width),
          processedHeight: String(processed.height),
        }
      );

      return result;
    } catch (error: any) {
      logger.error('Avatar upload failed', { error: error.message, userId });
      return { success: false, error: 'Failed to upload avatar' };
    }
  }

  /**
   * Delete a file from S3
   */
  async deleteFile(key: string): Promise<boolean> {
    const client = await getS3Client();
    if (!client) return false;

    try {
      const { DeleteObjectCommand } = await import('@aws-sdk/client-s3');

      await client.send(new DeleteObjectCommand({
        Bucket: s3Config.bucket,
        Key: key,
      }));

      logger.info('File deleted from S3', { key });
      return true;
    } catch (error: any) {
      logger.error('S3 deletion failed', { error: error.message, key });
      return false;
    }
  }

  /**
   * Delete avatar by URL
   */
  async deleteAvatarByUrl(avatarUrl: string): Promise<boolean> {
    if (!avatarUrl) return true;

    try {
      let key: string;

      if (s3Config.cdnUrl && avatarUrl.startsWith(s3Config.cdnUrl)) {
        key = avatarUrl.replace(`${s3Config.cdnUrl}/`, '');
      } else {
        const urlPattern = /https?:\/\/[^/]+\/(.+)$/;
        const match = avatarUrl.match(urlPattern);
        key = match ? match[1] : avatarUrl;
      }

      return await this.deleteFile(key);
    } catch (error: any) {
      logger.error('Avatar deletion failed', { error: error.message, avatarUrl });
      return false;
    }
  }

  /**
   * Generate pre-signed URL for download
   */
  async getSignedDownloadUrl(key: string, expiresIn: number = 3600): Promise<string | null> {
    const client = await getS3Client();
    if (!client) return null;

    try {
      const { getSignedUrl } = await import('@aws-sdk/s3-request-presigner');
      const { GetObjectCommand } = await import('@aws-sdk/client-s3');

      const command = new GetObjectCommand({
        Bucket: s3Config.bucket,
        Key: key,
      });

      return await getSignedUrl(client, command, { expiresIn });
    } catch (error: any) {
      logger.error('Failed to generate signed download URL', { error: error.message, key });
      return null;
    }
  }

  /**
   * Generate pre-signed URL for direct client upload
   */
  async getPresignedUploadUrl(
    userId: string,
    fileType: 'avatar' | 'document',
    contentType: string,
    expiresIn: number = 300
  ): Promise<PresignedUrlResult> {
    // Validate content type
    if (!ALLOWED_MIME_TYPES.includes(contentType)) {
      return {
        success: false,
        error: `Invalid content type. Allowed: ${ALLOWED_MIME_TYPES.join(', ')}`,
      };
    }

    const client = await getS3Client();
    if (!client) {
      return { success: false, error: 'S3 client not configured' };
    }

    try {
      const { getSignedUrl } = await import('@aws-sdk/s3-request-presigner');
      const { PutObjectCommand, GetObjectCommand } = await import('@aws-sdk/client-s3');

      // Generate unique key
      const ext = contentType.split('/')[1] || 'jpg';
      const folder = fileType === 'avatar' ? `avatars/${userId}` : `documents/${userId}`;
      const key = `${folder}/${uuidv4()}.${ext}`;

      // Create upload pre-signed URL
      const putCommand = new PutObjectCommand({
        Bucket: s3Config.bucket,
        Key: key,
        ContentType: contentType,
        CacheControl: 'max-age=31536000',
        Metadata: {
          userId,
          uploadedAt: new Date().toISOString(),
        },
      });

      const uploadUrl = await getSignedUrl(client, putCommand, { expiresIn });

      // Create download URL for after upload completes
      const getCommand = new GetObjectCommand({
        Bucket: s3Config.bucket,
        Key: key,
      });

      const downloadUrl = await getSignedUrl(client, getCommand, { expiresIn: 3600 });

      logger.info('Pre-signed upload URL generated', { userId, fileType, key });

      return {
        success: true,
        uploadUrl,
        downloadUrl,
        key,
        expiresIn,
      };
    } catch (error: any) {
      logger.error('Failed to generate pre-signed upload URL', { error: error.message, userId });
      return { success: false, error: 'Failed to generate pre-signed URL' };
    }
  }

  /**
   * Confirm a direct upload was completed and get final URL
   */
  async confirmUpload(key: string): Promise<S3UploadResult> {
    const client = await getS3Client();
    if (!client) {
      return { success: false, error: 'S3 client not configured' };
    }

    try {
      const { HeadObjectCommand } = await import('@aws-sdk/client-s3');

      const response = await client.send(new HeadObjectCommand({
        Bucket: s3Config.bucket,
        Key: key,
      }));

      const url = s3Config.cdnUrl
        ? `${s3Config.cdnUrl}/${key}`
        : `https://${s3Config.bucket}.s3.${s3Config.region}.amazonaws.com/${key}`;

      logger.info('Upload confirmed', { key, size: response.ContentLength });

      return {
        success: true,
        url,
        key,
        metadata: {
          size: response.ContentLength || 0,
          contentType: response.ContentType || 'unknown',
          originalName: key.split('/').pop() || key,
          etag: response.ETag,
        },
      };
    } catch (error: any) {
      if (error.name === 'NotFound') {
        return { success: false, error: 'File not found. Upload may not have completed.' };
      }
      logger.error('Upload confirmation failed', { error: error.message, key });
      return { success: false, error: 'Failed to confirm upload' };
    }
  }

  /**
   * List files in a prefix/folder
   */
  async listFiles(prefix: string, maxKeys: number = 100): Promise<{
    success: boolean;
    files?: Array<{ key: string; size: number; lastModified: Date }>;
    error?: string;
  }> {
    const client = await getS3Client();
    if (!client) {
      return { success: false, error: 'S3 client not configured' };
    }

    try {
      const { ListObjectsV2Command } = await import('@aws-sdk/client-s3');

      const response = await client.send(new ListObjectsV2Command({
        Bucket: s3Config.bucket,
        Prefix: prefix,
        MaxKeys: maxKeys,
      }));

      const files = (response.Contents || []).map(obj => ({
        key: obj.Key || '',
        size: obj.Size || 0,
        lastModified: obj.LastModified || new Date(),
      }));

      return { success: true, files };
    } catch (error: any) {
      logger.error('Failed to list files', { error: error.message, prefix });
      return { success: false, error: 'Failed to list files' };
    }
  }

  /**
   * Copy a file within S3
   */
  async copyFile(sourceKey: string, destinationKey: string): Promise<S3UploadResult> {
    const client = await getS3Client();
    if (!client) {
      return { success: false, error: 'S3 client not configured' };
    }

    try {
      const { CopyObjectCommand } = await import('@aws-sdk/client-s3');

      await client.send(new CopyObjectCommand({
        Bucket: s3Config.bucket,
        CopySource: `${s3Config.bucket}/${sourceKey}`,
        Key: destinationKey,
      }));

      const url = s3Config.cdnUrl
        ? `${s3Config.cdnUrl}/${destinationKey}`
        : `https://${s3Config.bucket}.s3.${s3Config.region}.amazonaws.com/${destinationKey}`;

      logger.info('File copied in S3', { sourceKey, destinationKey });

      return {
        success: true,
        url,
        key: destinationKey,
      };
    } catch (error: any) {
      logger.error('S3 copy failed', { error: error.message, sourceKey, destinationKey });
      return { success: false, error: 'Failed to copy file' };
    }
  }

  /**
   * Health check for S3 connectivity
   */
  async healthCheck(): Promise<{
    healthy: boolean;
    provider: string;
    details: Record<string, any>;
  }> {
    const details: Record<string, any> = {
      bucket: s3Config.bucket,
      region: s3Config.region,
      cdnConfigured: !!s3Config.cdnUrl,
      credentialsConfigured: !!(s3Config.accessKeyId && s3Config.secretAccessKey),
    };

    if (!this.isConfigured()) {
      return {
        healthy: false,
        provider: 's3',
        details: { ...details, error: 'S3 credentials not configured' },
      };
    }

    try {
      const client = await getS3Client();
      if (!client) {
        return {
          healthy: false,
          provider: 's3',
          details: { ...details, error: 'Failed to initialize S3 client' },
        };
      }

      const { HeadBucketCommand } = await import('@aws-sdk/client-s3');
      await client.send(new HeadBucketCommand({ Bucket: s3Config.bucket }));

      return {
        healthy: true,
        provider: 's3',
        details: { ...details, bucketAccessible: true },
      };
    } catch (error: any) {
      return {
        healthy: false,
        provider: 's3',
        details: { ...details, error: error.message },
      };
    }
  }

  /**
   * Get S3 configuration (without secrets)
   */
  getConfig(): { bucket: string; region: string; cdnUrl?: string } {
    return {
      bucket: s3Config.bucket,
      region: s3Config.region,
      cdnUrl: s3Config.cdnUrl || undefined,
    };
  }
}

export const s3Service = new S3Service();
export default s3Service;
