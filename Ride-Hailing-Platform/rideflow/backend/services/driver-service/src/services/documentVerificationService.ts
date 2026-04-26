import { v4 as uuidv4 } from 'uuid';
import { prisma, redis } from '../database/index';
import { logger } from '../config/logger';
import { eventPublisher } from '../events/publisher';

// ===========================================
// DOCUMENT VERIFICATION TYPES
// ===========================================

export enum DocumentType {
  DRIVERS_LICENSE = 'drivers_license',
  VEHICLE_REGISTRATION = 'vehicle_registration',
  VEHICLE_INSURANCE = 'vehicle_insurance',
  VEHICLE_INSPECTION = 'vehicle_inspection',
  PROFILE_PHOTO = 'profile_photo',
  VEHICLE_PHOTO_FRONT = 'vehicle_photo_front',
  VEHICLE_PHOTO_BACK = 'vehicle_photo_back',
  VEHICLE_PHOTO_INTERIOR = 'vehicle_photo_interior',
  BACKGROUND_CHECK = 'background_check',
  PROOF_OF_ADDRESS = 'proof_of_address',
}

export enum DocumentStatus {
  PENDING = 'pending',
  UNDER_REVIEW = 'under_review',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  EXPIRED = 'expired',
  REQUIRES_RESUBMISSION = 'requires_resubmission',
}

export enum VerificationStep {
  DOCUMENT_UPLOAD = 'document_upload',
  AI_VERIFICATION = 'ai_verification',
  MANUAL_REVIEW = 'manual_review',
  APPROVED = 'approved',
  REJECTED = 'rejected',
}

export interface DocumentRequirement {
  type: DocumentType;
  name: string;
  description: string;
  required: boolean;
  hasExpiry: boolean;
  expiryWarningDays: number;
  allowedMimeTypes: string[];
  maxFileSizeMB: number;
  minResolution?: { width: number; height: number };
}

export interface DriverDocument {
  id: string;
  driverId: string;
  type: DocumentType;
  fileUrl: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  status: DocumentStatus;
  expiryDate?: Date;
  metadata?: Record<string, any>;
  verificationStep: VerificationStep;
  aiVerificationResult?: AIVerificationResult;
  reviewerId?: string;
  reviewNotes?: string;
  rejectionReason?: string;
  submittedAt: Date;
  reviewedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface AIVerificationResult {
  isValid: boolean;
  confidence: number;
  extractedData: Record<string, any>;
  issues: string[];
  warnings: string[];
  requiresManualReview: boolean;
}

export interface DriverVerificationStatus {
  driverId: string;
  overallStatus: 'incomplete' | 'pending' | 'under_review' | 'approved' | 'rejected';
  completionPercentage: number;
  documentsRequired: DocumentRequirement[];
  documentsSubmitted: DriverDocument[];
  missingDocuments: DocumentType[];
  pendingDocuments: DriverDocument[];
  rejectedDocuments: DriverDocument[];
  expiringDocuments: DriverDocument[];
  canDrive: boolean;
  blockedReasons: string[];
}

export interface ReviewDecision {
  documentId: string;
  decision: 'approved' | 'rejected' | 'requires_resubmission';
  reviewerId: string;
  notes?: string;
  rejectionReason?: string;
  extractedData?: Record<string, any>;
}

// ===========================================
// DOCUMENT REQUIREMENTS CONFIGURATION
// ===========================================

const DOCUMENT_REQUIREMENTS: DocumentRequirement[] = [
  {
    type: DocumentType.PROFILE_PHOTO,
    name: 'Profile Photo',
    description: 'Clear photo of your face',
    required: true,
    hasExpiry: false,
    expiryWarningDays: 0,
    allowedMimeTypes: ['image/jpeg', 'image/png'],
    maxFileSizeMB: 5,
    minResolution: { width: 400, height: 400 },
  },
  {
    type: DocumentType.DRIVERS_LICENSE,
    name: "Driver's License",
    description: 'Valid government-issued driver license',
    required: true,
    hasExpiry: true,
    expiryWarningDays: 30,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'application/pdf'],
    maxFileSizeMB: 10,
  },
  {
    type: DocumentType.VEHICLE_REGISTRATION,
    name: 'Vehicle Registration',
    description: 'Current vehicle registration document',
    required: true,
    hasExpiry: true,
    expiryWarningDays: 30,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'application/pdf'],
    maxFileSizeMB: 10,
  },
  {
    type: DocumentType.VEHICLE_INSURANCE,
    name: 'Vehicle Insurance',
    description: 'Valid vehicle insurance certificate',
    required: true,
    hasExpiry: true,
    expiryWarningDays: 30,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'application/pdf'],
    maxFileSizeMB: 10,
  },
  {
    type: DocumentType.VEHICLE_INSPECTION,
    name: 'Vehicle Inspection',
    description: 'Recent vehicle inspection/roadworthiness certificate',
    required: true,
    hasExpiry: true,
    expiryWarningDays: 30,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'application/pdf'],
    maxFileSizeMB: 10,
  },
  {
    type: DocumentType.VEHICLE_PHOTO_FRONT,
    name: 'Vehicle Photo (Front)',
    description: 'Clear photo of vehicle front showing license plate',
    required: true,
    hasExpiry: false,
    expiryWarningDays: 0,
    allowedMimeTypes: ['image/jpeg', 'image/png'],
    maxFileSizeMB: 10,
    minResolution: { width: 800, height: 600 },
  },
  {
    type: DocumentType.VEHICLE_PHOTO_BACK,
    name: 'Vehicle Photo (Back)',
    description: 'Clear photo of vehicle back',
    required: false,
    hasExpiry: false,
    expiryWarningDays: 0,
    allowedMimeTypes: ['image/jpeg', 'image/png'],
    maxFileSizeMB: 10,
  },
  {
    type: DocumentType.VEHICLE_PHOTO_INTERIOR,
    name: 'Vehicle Photo (Interior)',
    description: 'Clear photo of vehicle interior',
    required: false,
    hasExpiry: false,
    expiryWarningDays: 0,
    allowedMimeTypes: ['image/jpeg', 'image/png'],
    maxFileSizeMB: 10,
  },
];

// ===========================================
// DOCUMENT VERIFICATION SERVICE
// ===========================================

class DocumentVerificationService {
  /**
   * Get document requirements
   */
  getRequirements(): DocumentRequirement[] {
    return DOCUMENT_REQUIREMENTS;
  }

  /**
   * Get driver's verification status
   */
  async getVerificationStatus(driverId: string): Promise<DriverVerificationStatus> {
    const documents = await prisma.driverDocument.findMany({
      where: { driver_id: driverId },
      orderBy: { created_at: 'desc' },
    });

    const mappedDocuments = documents.map(this.mapDocument);

    // Get latest document of each type
    const latestByType = new Map<DocumentType, DriverDocument>();
    for (const doc of mappedDocuments) {
      if (!latestByType.has(doc.type) || doc.submittedAt > latestByType.get(doc.type)!.submittedAt) {
        latestByType.set(doc.type, doc);
      }
    }

    const requiredTypes = DOCUMENT_REQUIREMENTS.filter((r) => r.required).map((r) => r.type);

    const missingDocuments: DocumentType[] = [];
    const pendingDocuments: DriverDocument[] = [];
    const rejectedDocuments: DriverDocument[] = [];
    const expiringDocuments: DriverDocument[] = [];
    const blockedReasons: string[] = [];

    let approvedCount = 0;
    const thirtyDaysFromNow = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    for (const type of requiredTypes) {
      const doc = latestByType.get(type);

      if (!doc) {
        missingDocuments.push(type);
        blockedReasons.push(`Missing: ${this.getDocumentName(type)}`);
      } else {
        switch (doc.status) {
          case DocumentStatus.APPROVED:
            approvedCount++;
            // Check expiry
            if (doc.expiryDate && doc.expiryDate < thirtyDaysFromNow) {
              expiringDocuments.push(doc);
              if (doc.expiryDate < new Date()) {
                blockedReasons.push(`Expired: ${this.getDocumentName(type)}`);
              }
            }
            break;
          case DocumentStatus.PENDING:
          case DocumentStatus.UNDER_REVIEW:
            pendingDocuments.push(doc);
            break;
          case DocumentStatus.REJECTED:
          case DocumentStatus.REQUIRES_RESUBMISSION:
            rejectedDocuments.push(doc);
            blockedReasons.push(`Rejected: ${this.getDocumentName(type)}`);
            break;
          case DocumentStatus.EXPIRED:
            blockedReasons.push(`Expired: ${this.getDocumentName(type)}`);
            break;
        }
      }
    }

    const totalRequired = requiredTypes.length;
    const completionPercentage = Math.round((approvedCount / totalRequired) * 100);

    let overallStatus: DriverVerificationStatus['overallStatus'];
    if (missingDocuments.length > 0 || rejectedDocuments.length > 0) {
      overallStatus = 'incomplete';
    } else if (pendingDocuments.length > 0) {
      overallStatus = 'pending';
    } else if (approvedCount === totalRequired) {
      overallStatus = 'approved';
    } else {
      overallStatus = 'under_review';
    }

    const canDrive = overallStatus === 'approved' && blockedReasons.length === 0;

    return {
      driverId,
      overallStatus,
      completionPercentage,
      documentsRequired: DOCUMENT_REQUIREMENTS,
      documentsSubmitted: mappedDocuments,
      missingDocuments,
      pendingDocuments,
      rejectedDocuments,
      expiringDocuments,
      canDrive,
      blockedReasons,
    };
  }

  /**
   * Submit a document for verification
   */
  async submitDocument(
    driverId: string,
    type: DocumentType,
    fileUrl: string,
    fileName: string,
    mimeType: string,
    fileSize: number,
    expiryDate?: Date,
    metadata?: Record<string, any>
  ): Promise<DriverDocument> {
    const log = logger.child({ driverId, documentType: type });

    // Validate file type and size
    const requirement = DOCUMENT_REQUIREMENTS.find((r) => r.type === type);
    if (!requirement) {
      throw new Error(`Unknown document type: ${type}`);
    }

    if (!requirement.allowedMimeTypes.includes(mimeType)) {
      throw new Error(`Invalid file type. Allowed: ${requirement.allowedMimeTypes.join(', ')}`);
    }

    const maxSizeBytes = requirement.maxFileSizeMB * 1024 * 1024;
    if (fileSize > maxSizeBytes) {
      throw new Error(`File too large. Maximum size: ${requirement.maxFileSizeMB}MB`);
    }

    // Check for existing pending document of same type
    const existing = await prisma.driverDocument.findFirst({
      where: {
        driver_id: driverId,
        type,
        status: { in: ['pending', 'under_review'] },
      },
    });

    if (existing) {
      throw new Error('You already have a pending submission for this document type');
    }

    // Create document record
    const document = await prisma.driverDocument.create({
      data: {
        id: uuidv4(),
        driver_id: driverId,
        type,
        file_url: fileUrl,
        file_name: fileName,
        mime_type: mimeType,
        file_size: fileSize,
        status: DocumentStatus.PENDING,
        expiry_date: expiryDate,
        metadata: metadata ? JSON.stringify(metadata) : null,
        verification_step: VerificationStep.DOCUMENT_UPLOAD,
        submitted_at: new Date(),
      },
    });

    log.info({ documentId: document.id }, 'Document submitted');

    // Trigger AI verification (async)
    this.runAIVerification(document.id).catch((err) => {
      log.error({ err }, 'AI verification failed');
    });

    // Publish event
    await eventPublisher.publishDocumentSubmitted({
      driverId,
      documentId: document.id,
      documentType: type,
    });

    return this.mapDocument(document);
  }

  /**
   * Run AI verification on a document
   */
  private async runAIVerification(documentId: string): Promise<void> {
    const log = logger.child({ documentId });

    try {
      // Update status to AI verification
      await prisma.driverDocument.update({
        where: { id: documentId },
        data: {
          status: DocumentStatus.UNDER_REVIEW,
          verification_step: VerificationStep.AI_VERIFICATION,
        },
      });

      const document = await prisma.driverDocument.findUnique({
        where: { id: documentId },
      });

      if (!document) return;

      // Simulate AI verification (in production, integrate with AI service)
      const aiResult = await this.simulateAIVerification(document);

      // Update document with AI results
      await prisma.driverDocument.update({
        where: { id: documentId },
        data: {
          ai_verification_result: JSON.stringify(aiResult),
          verification_step: aiResult.requiresManualReview
            ? VerificationStep.MANUAL_REVIEW
            : aiResult.isValid
            ? VerificationStep.APPROVED
            : VerificationStep.REJECTED,
          status: aiResult.requiresManualReview
            ? DocumentStatus.UNDER_REVIEW
            : aiResult.isValid
            ? DocumentStatus.APPROVED
            : DocumentStatus.REJECTED,
          reviewed_at: aiResult.requiresManualReview ? null : new Date(),
        },
      });

      log.info({ aiResult }, 'AI verification completed');

      // If auto-approved or auto-rejected, publish event
      if (!aiResult.requiresManualReview) {
        await eventPublisher.publishDocumentVerified({
          driverId: document.driver_id,
          documentId,
          documentType: document.type,
          status: aiResult.isValid ? 'approved' : 'rejected',
          isAutomatic: true,
        });

        // Check if driver is now fully verified
        await this.checkDriverApproval(document.driver_id);
      }
    } catch (error) {
      log.error({ error }, 'AI verification error');
      // Mark for manual review on error
      await prisma.driverDocument.update({
        where: { id: documentId },
        data: {
          verification_step: VerificationStep.MANUAL_REVIEW,
          status: DocumentStatus.UNDER_REVIEW,
        },
      });
    }
  }

  /**
   * Simulate AI verification
   */
  private async simulateAIVerification(document: any): Promise<AIVerificationResult> {
    // In production, this would call an actual AI/ML service
    // for document validation, OCR, face matching, etc.

    const issues: string[] = [];
    const warnings: string[] = [];
    const extractedData: Record<string, any> = {};

    // Simulate different validation rules based on document type
    switch (document.type) {
      case DocumentType.DRIVERS_LICENSE:
        extractedData.licenseNumber = `DL${Math.random().toString(36).substring(7).toUpperCase()}`;
        extractedData.expiryDate = document.expiry_date;
        if (!document.expiry_date) {
          warnings.push('Could not extract expiry date');
        }
        break;

      case DocumentType.PROFILE_PHOTO:
        extractedData.faceDetected = true;
        extractedData.faceQuality = 0.85;
        if (extractedData.faceQuality < 0.7) {
          issues.push('Face quality too low');
        }
        break;

      case DocumentType.VEHICLE_PHOTO_FRONT:
        extractedData.plateDetected = Math.random() > 0.2;
        if (!extractedData.plateDetected) {
          issues.push('Could not detect license plate');
        }
        break;
    }

    // Random confidence for simulation
    const confidence = 0.7 + Math.random() * 0.25;
    const isValid = issues.length === 0 && confidence > 0.75;
    const requiresManualReview = !isValid || warnings.length > 0 || confidence < 0.85;

    return {
      isValid,
      confidence,
      extractedData,
      issues,
      warnings,
      requiresManualReview,
    };
  }

  /**
   * Submit manual review decision
   */
  async submitReview(decision: ReviewDecision): Promise<DriverDocument> {
    const log = logger.child({ documentId: decision.documentId, reviewerId: decision.reviewerId });

    const document = await prisma.driverDocument.findUnique({
      where: { id: decision.documentId },
    });

    if (!document) {
      throw new Error('Document not found');
    }

    if (document.verification_step !== VerificationStep.MANUAL_REVIEW) {
      throw new Error('Document is not awaiting manual review');
    }

    let newStatus: DocumentStatus;
    let newStep: VerificationStep;

    switch (decision.decision) {
      case 'approved':
        newStatus = DocumentStatus.APPROVED;
        newStep = VerificationStep.APPROVED;
        break;
      case 'rejected':
        newStatus = DocumentStatus.REJECTED;
        newStep = VerificationStep.REJECTED;
        break;
      case 'requires_resubmission':
        newStatus = DocumentStatus.REQUIRES_RESUBMISSION;
        newStep = VerificationStep.REJECTED;
        break;
      default:
        throw new Error('Invalid decision');
    }

    const updated = await prisma.driverDocument.update({
      where: { id: decision.documentId },
      data: {
        status: newStatus,
        verification_step: newStep,
        reviewer_id: decision.reviewerId,
        review_notes: decision.notes,
        rejection_reason: decision.rejectionReason,
        reviewed_at: new Date(),
        metadata: decision.extractedData
          ? JSON.stringify({
              ...JSON.parse(document.metadata || '{}'),
              ...decision.extractedData,
            })
          : document.metadata,
      },
    });

    log.info({ decision: decision.decision }, 'Review submitted');

    // Publish event
    await eventPublisher.publishDocumentVerified({
      driverId: document.driver_id,
      documentId: decision.documentId,
      documentType: document.type,
      status: decision.decision,
      isAutomatic: false,
      reviewerId: decision.reviewerId,
    });

    // Check if driver is now fully verified
    if (decision.decision === 'approved') {
      await this.checkDriverApproval(document.driver_id);
    }

    // Notify driver
    await this.notifyDriver(document.driver_id, decision);

    return this.mapDocument(updated);
  }

  /**
   * Check if driver is fully verified and update status
   */
  private async checkDriverApproval(driverId: string): Promise<void> {
    const status = await this.getVerificationStatus(driverId);

    if (status.overallStatus === 'approved') {
      // Update driver status
      await prisma.driver.update({
        where: { id: driverId },
        data: {
          status: 'approved',
          approved_at: new Date(),
        },
      });

      // Publish event
      await eventPublisher.publishDriverApproved({
        driverId,
        approvedAt: new Date(),
      });

      logger.info({ driverId }, 'Driver fully approved');
    }
  }

  /**
   * Notify driver of review decision
   */
  private async notifyDriver(driverId: string, decision: ReviewDecision): Promise<void> {
    // In production, integrate with notification service
    logger.info({ driverId, decision: decision.decision }, 'Notifying driver of review decision');
  }

  /**
   * Get documents pending manual review
   */
  async getDocumentsPendingReview(limit: number = 50): Promise<DriverDocument[]> {
    const documents = await prisma.driverDocument.findMany({
      where: {
        verification_step: VerificationStep.MANUAL_REVIEW,
        status: DocumentStatus.UNDER_REVIEW,
      },
      orderBy: { submitted_at: 'asc' },
      take: limit,
      include: { driver: true },
    });

    return documents.map(this.mapDocument);
  }

  /**
   * Get document statistics
   */
  async getStatistics(): Promise<{
    total: number;
    pending: number;
    underReview: number;
    approved: number;
    rejected: number;
    avgReviewTimeHours: number;
  }> {
    const stats = await prisma.driverDocument.groupBy({
      by: ['status'],
      _count: { id: true },
    });

    const statusCounts = stats.reduce(
      (acc: Record<string, number>, s: any) => {
        acc[s.status] = s._count.id;
        return acc;
      },
      {} as Record<string, number>
    );

    // Calculate average review time
    const reviewedDocs = await prisma.driverDocument.findMany({
      where: {
        reviewed_at: { not: null },
      },
      select: {
        submitted_at: true,
        reviewed_at: true,
      },
      take: 100,
      orderBy: { reviewed_at: 'desc' },
    });

    let avgReviewTimeHours = 0;
    if (reviewedDocs.length > 0) {
      const totalHours = reviewedDocs.reduce((sum: number, doc: any) => {
        const diff = new Date(doc.reviewed_at!).getTime() - new Date(doc.submitted_at).getTime();
        return sum + diff / (1000 * 60 * 60);
      }, 0);
      avgReviewTimeHours = Math.round((totalHours / reviewedDocs.length) * 10) / 10;
    }

    return {
      total: (Object.values(statusCounts) as number[]).reduce((a: number, b: number) => a + b, 0),
      pending: statusCounts[DocumentStatus.PENDING] || 0,
      underReview: statusCounts[DocumentStatus.UNDER_REVIEW] || 0,
      approved: statusCounts[DocumentStatus.APPROVED] || 0,
      rejected: (statusCounts[DocumentStatus.REJECTED] || 0) +
        (statusCounts[DocumentStatus.REQUIRES_RESUBMISSION] || 0),
      avgReviewTimeHours,
    };
  }

  /**
   * Check for expiring documents and notify
   */
  async processExpiringDocuments(): Promise<void> {
    const thirtyDaysFromNow = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    // Find expiring documents
    const expiring = await prisma.driverDocument.findMany({
      where: {
        status: DocumentStatus.APPROVED,
        expiry_date: {
          lte: thirtyDaysFromNow,
          gt: new Date(),
        },
      },
      include: { driver: true },
    });

    // OPTIMIZATION: Batch check Redis for all notification keys at once
    const notificationKeys = expiring.map((doc: any) => `doc_expiry_notified:${doc.id}`);

    const notificationStatuses = await Promise.all(
      notificationKeys.map((key: string) => redis.get(key))
    );

    // OPTIMIZATION: Batch process notifications and Redis updates
    const notificationsToSend = expiring.filter((doc: any, index: number) => !notificationStatuses[index]);

    // Batch set Redis keys
    if (notificationsToSend.length > 0) {
      const pipeline = redis.pipeline();

      for (const doc of notificationsToSend) {
        const daysUntilExpiry = Math.ceil(
          (new Date(doc.expiry_date!).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
        );

        logger.info(
          { driverId: doc.driver_id, documentId: doc.id, daysUntilExpiry },
          'Document expiring soon'
        );

        // Add to Redis pipeline
        const notificationKey = `doc_expiry_notified:${doc.id}`;
        pipeline.setex(notificationKey, 7 * 24 * 60 * 60, '1');
      }

      // Execute all Redis operations in one batch
      await pipeline.exec();

      // Batch publish events
      await Promise.all(
        notificationsToSend.map((doc: any) => {
          const daysUntilExpiry = Math.ceil(
            (new Date(doc.expiry_date!).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
          );
          return eventPublisher.publishDocumentExpiring({
            driverId: doc.driver_id,
            documentId: doc.id,
            documentType: doc.type,
            expiryDate: doc.expiry_date!,
            daysUntilExpiry,
          });
        })
      );
    }

    // OPTIMIZATION: Batch update expired documents
    const expired = await prisma.driverDocument.findMany({
      where: {
        status: DocumentStatus.APPROVED,
        expiry_date: { lt: new Date() },
      },
      select: { id: true },
    });

    if (expired.length > 0) {
      const expiredIds = expired.map((doc: any) => doc.id);

      // Single updateMany instead of multiple updates
      await prisma.driverDocument.updateMany({
        where: { id: { in: expiredIds } },
        data: { status: DocumentStatus.EXPIRED },
      });

      logger.info({ count: expired.length }, 'Documents marked as expired');
    }
  }

  /**
   * Get document name for display
   */
  private getDocumentName(type: DocumentType): string {
    const requirement = DOCUMENT_REQUIREMENTS.find((r) => r.type === type);
    return requirement?.name || type;
  }

  /**
   * Map database record to DTO
   */
  private mapDocument(doc: any): DriverDocument {
    return {
      id: doc.id,
      driverId: doc.driver_id,
      type: doc.type as DocumentType,
      fileUrl: doc.file_url,
      fileName: doc.file_name,
      mimeType: doc.mime_type,
      fileSize: doc.file_size,
      status: doc.status as DocumentStatus,
      expiryDate: doc.expiry_date,
      metadata: doc.metadata ? JSON.parse(doc.metadata) : undefined,
      verificationStep: doc.verification_step as VerificationStep,
      aiVerificationResult: doc.ai_verification_result
        ? JSON.parse(doc.ai_verification_result)
        : undefined,
      reviewerId: doc.reviewer_id,
      reviewNotes: doc.review_notes,
      rejectionReason: doc.rejection_reason,
      submittedAt: doc.submitted_at,
      reviewedAt: doc.reviewed_at,
      createdAt: doc.created_at,
      updatedAt: doc.updated_at,
    };
  }
}

export const documentVerificationService = new DocumentVerificationService();
