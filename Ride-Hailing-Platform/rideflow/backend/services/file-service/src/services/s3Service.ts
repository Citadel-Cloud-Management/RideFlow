import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { v4 as uuidv4 } from 'uuid';
import mime from 'mime-types';
import path from 'path';
import { config } from '../config';
import { logger } from '../config/logger';
import Redis from 'ioredis';

// Initialize S3 client
const s3Client = new S3Client({
  region: config.aws.region,
  credentials: config.aws.accessKeyId && config.aws.secretAccessKey
    ? {
        accessKeyId: config.aws.accessKeyId,
        secretAccessKey: config.aws.secretAccessKey,
      }
    : undefined, // Use default credentials chain (IAM role) if not specified
});

// Initialize Redis for metadata caching
let redis: Redis | null = null;
const getRedis = (): Redis => {
  if (!redis) {
    redis = new Redis(config.redis.url, {
      maxRetriesPerRequest: 3,
    });
  }
  return redis;
};

export type FileCategory = 'avatars' | 'documents' | 'vehicles' | 'receipts' | 'support';

export interface PresignedUploadResult {
  uploadUrl: string;
  fileKey: string;
  fileId: string;
  publicUrl: string;
  expiresAt: Date;
  fields?: Record<string, string>;
}

export interface FileMetadata {
  id: string;
  key: string;
  filename: string;
  mimeType: string;
  size?: number;
  category: FileCategory;
  uploadedBy: string;
  tenantId?: string;
  uploadedAt: Date;
  publicUrl: string;
}

class S3Service {
  /**
   * Generate a presigned URL for uploading a file
   */
  async getPresignedUploadUrl(
    filename: string,
    mimeType: string,
    category: FileCategory,
    userId: string,
    tenantId?: string
  ): Promise<PresignedUploadResult> {
    // Validate file type
    this.validateFileType(filename, mimeType);

    // Generate unique file ID and key
    const fileId = uuidv4();
    const extension = path.extname(filename) || this.getExtensionFromMime(mimeType);
    const sanitizedFilename = this.sanitizeFilename(filename);
    const timestamp = Date.now();

    // Build S3 key with organized path
    const keyParts = [
      category,
      tenantId || 'default',
      userId,
      `${timestamp}-${fileId}${extension}`,
    ];
    const fileKey = keyParts.join('/');

    // Create presigned URL
    const command = new PutObjectCommand({
      Bucket: config.aws.bucket,
      Key: fileKey,
      ContentType: mimeType,
      Metadata: {
        'original-filename': sanitizedFilename,
        'uploaded-by': userId,
        'tenant-id': tenantId || '',
        'file-id': fileId,
      },
    });

    const expiresAt = new Date(Date.now() + config.upload.presignedUrlExpirySeconds * 1000);

    const uploadUrl = await getSignedUrl(s3Client, command, {
      expiresIn: config.upload.presignedUrlExpirySeconds,
    });

    // Calculate public URL
    const publicUrl = this.getPublicUrl(fileKey);

    // Cache file metadata
    await this.cacheFileMetadata({
      id: fileId,
      key: fileKey,
      filename: sanitizedFilename,
      mimeType,
      category,
      uploadedBy: userId,
      tenantId,
      uploadedAt: new Date(),
      publicUrl,
    });

    logger.info({ fileId, category, userId }, 'Presigned upload URL generated');

    return {
      uploadUrl,
      fileKey,
      fileId,
      publicUrl,
      expiresAt,
    };
  }

  /**
   * Generate a presigned URL for downloading a file
   */
  async getPresignedDownloadUrl(fileKey: string, filename?: string): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: config.aws.bucket,
      Key: fileKey,
      ResponseContentDisposition: filename
        ? `attachment; filename="${filename}"`
        : undefined,
    });

    const downloadUrl = await getSignedUrl(s3Client, command, {
      expiresIn: config.upload.presignedUrlExpirySeconds,
    });

    return downloadUrl;
  }

  /**
   * Get file metadata from S3
   */
  async getFileMetadata(fileKey: string): Promise<FileMetadata | null> {
    // Check cache first
    const cached = await this.getCachedFileMetadata(fileKey);
    if (cached) return cached;

    try {
      const command = new HeadObjectCommand({
        Bucket: config.aws.bucket,
        Key: fileKey,
      });

      const response = await s3Client.send(command);

      const metadata: FileMetadata = {
        id: response.Metadata?.['file-id'] || fileKey,
        key: fileKey,
        filename: response.Metadata?.['original-filename'] || path.basename(fileKey),
        mimeType: response.ContentType || 'application/octet-stream',
        size: response.ContentLength,
        category: this.getCategoryFromKey(fileKey),
        uploadedBy: response.Metadata?.['uploaded-by'] || 'unknown',
        tenantId: response.Metadata?.['tenant-id'] || undefined,
        uploadedAt: response.LastModified || new Date(),
        publicUrl: this.getPublicUrl(fileKey),
      };

      // Cache for future requests
      await this.cacheFileMetadata(metadata);

      return metadata;
    } catch (error: any) {
      if (error.name === 'NotFound') {
        return null;
      }
      throw error;
    }
  }

  /**
   * Delete a file from S3
   */
  async deleteFile(fileKey: string): Promise<boolean> {
    try {
      const command = new DeleteObjectCommand({
        Bucket: config.aws.bucket,
        Key: fileKey,
      });

      await s3Client.send(command);

      // Remove from cache
      await this.removeCachedFileMetadata(fileKey);

      logger.info({ fileKey }, 'File deleted');

      return true;
    } catch (error: any) {
      logger.error({ error: error.message, fileKey }, 'Failed to delete file');
      throw error;
    }
  }

  /**
   * List files for a user/category
   */
  async listFiles(
    category: FileCategory,
    userId: string,
    tenantId?: string,
    limit: number = 100
  ): Promise<FileMetadata[]> {
    const prefix = [category, tenantId || 'default', userId].join('/') + '/';

    const command = new ListObjectsV2Command({
      Bucket: config.aws.bucket,
      Prefix: prefix,
      MaxKeys: limit,
    });

    const response = await s3Client.send(command);

    const files: FileMetadata[] = [];

    for (const obj of response.Contents || []) {
      if (obj.Key) {
        const metadata = await this.getFileMetadata(obj.Key);
        if (metadata) {
          files.push(metadata);
        }
      }
    }

    return files;
  }

  /**
   * Confirm file upload (verify file exists in S3)
   */
  async confirmUpload(fileKey: string): Promise<FileMetadata | null> {
    return this.getFileMetadata(fileKey);
  }

  // Private helpers

  private validateFileType(filename: string, mimeType: string): void {
    const extension = path.extname(filename).toLowerCase();

    // Check MIME type
    if (!config.upload.allowedMimeTypes.includes(mimeType)) {
      throw new Error(`File type not allowed: ${mimeType}`);
    }

    // Check extension
    if (extension && !config.upload.allowedExtensions.includes(extension)) {
      throw new Error(`File extension not allowed: ${extension}`);
    }
  }

  private sanitizeFilename(filename: string): string {
    return filename
      .replace(/[^a-zA-Z0-9.\-_]/g, '_')
      .replace(/_{2,}/g, '_')
      .substring(0, 255);
  }

  private getExtensionFromMime(mimeType: string): string {
    const ext = mime.extension(mimeType);
    return ext ? `.${ext}` : '';
  }

  private getPublicUrl(fileKey: string): string {
    if (config.aws.cdnDomain) {
      return `https://${config.aws.cdnDomain}/${fileKey}`;
    }
    return `https://${config.aws.bucket}.s3.${config.aws.region}.amazonaws.com/${fileKey}`;
  }

  private getCategoryFromKey(fileKey: string): FileCategory {
    const parts = fileKey.split('/');
    const category = parts[0] as FileCategory;
    return ['avatars', 'documents', 'vehicles', 'receipts', 'support'].includes(category)
      ? category
      : 'documents';
  }

  private async cacheFileMetadata(metadata: FileMetadata): Promise<void> {
    try {
      const cacheKey = `file:metadata:${metadata.key}`;
      await getRedis().setex(cacheKey, 3600, JSON.stringify(metadata)); // 1 hour cache
    } catch {
      // Continue without caching
    }
  }

  private async getCachedFileMetadata(fileKey: string): Promise<FileMetadata | null> {
    try {
      const cacheKey = `file:metadata:${fileKey}`;
      const cached = await getRedis().get(cacheKey);
      if (cached) {
        const metadata = JSON.parse(cached);
        metadata.uploadedAt = new Date(metadata.uploadedAt);
        return metadata;
      }
    } catch {
      // Continue without cache
    }
    return null;
  }

  private async removeCachedFileMetadata(fileKey: string): Promise<void> {
    try {
      const cacheKey = `file:metadata:${fileKey}`;
      await getRedis().del(cacheKey);
    } catch {
      // Continue
    }
  }
}

export const s3Service = new S3Service();
