/**
 * Multer File Upload Middleware
 * Handles multipart/form-data file uploads
 */

import multer from 'multer';
import { Request } from 'express';
import { AppError } from './errorHandler';

// Configure multer for memory storage (files stored in buffer)
const storage = multer.memoryStorage();

// File filter for avatars (images only)
const avatarFilter = (
  req: Request,
  file: Express.Multer.File,
  callback: multer.FileFilterCallback
) => {
  const allowedMimeTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

  if (allowedMimeTypes.includes(file.mimetype)) {
    callback(null, true);
  } else {
    callback(new AppError(400, 'Only image files (JPEG, PNG, GIF, WebP) are allowed'));
  }
};

// File filter for documents (images and PDFs)
const documentFilter = (
  req: Request,
  file: Express.Multer.File,
  callback: multer.FileFilterCallback
) => {
  const allowedMimeTypes = [
    'image/jpeg',
    'image/png',
    'application/pdf',
  ];

  if (allowedMimeTypes.includes(file.mimetype)) {
    callback(null, true);
  } else {
    callback(new AppError(400, 'Only JPEG, PNG, or PDF files are allowed'));
  }
};

// Avatar upload middleware (max 5MB)
export const uploadAvatar = multer({
  storage,
  fileFilter: avatarFilter,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB
    files: 1,
  },
}).single('avatar');

// Document upload middleware (max 10MB)
export const uploadDocument = multer({
  storage,
  fileFilter: documentFilter,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB
    files: 1,
  },
}).single('document');

// Multiple documents upload (for driver verification)
export const uploadDocuments = multer({
  storage,
  fileFilter: documentFilter,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB per file
    files: 5, // Max 5 files
  },
}).array('documents', 5);

export default {
  uploadAvatar,
  uploadDocument,
  uploadDocuments,
};
