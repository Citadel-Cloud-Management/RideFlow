import { useState, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { format, differenceInDays, isPast } from 'date-fns';
import {
  DocumentTextIcon,
  CloudArrowUpIcon,
  CheckCircleIcon,
  XCircleIcon,
  ClockIcon,
  EyeIcon,
  TrashIcon,
  ExclamationTriangleIcon,
} from '@heroicons/react/24/outline';
import toast from 'react-hot-toast';
import { useAuthStore } from '../store/authStore';
import { api } from '../services/api';

interface Document {
  id: string;
  type: DocumentType;
  name: string;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
  fileUrl?: string;
  uploadedAt: string;
  expiresAt?: string;
}

type DocumentType =
  | 'drivers_license'
  | 'vehicle_registration'
  | 'vehicle_insurance'
  | 'vehicle_inspection'
  | 'profile_photo'
  | 'national_id';

interface DocumentRequirement {
  type: DocumentType;
  label: string;
  description: string;
  required: boolean;
}

const documentRequirements: DocumentRequirement[] = [
  {
    type: 'drivers_license',
    label: "Driver's License",
    description: 'Valid driver license (front and back)',
    required: true,
  },
  {
    type: 'vehicle_registration',
    label: 'Vehicle Registration',
    description: 'Vehicle registration certificate',
    required: true,
  },
  {
    type: 'vehicle_insurance',
    label: 'Vehicle Insurance',
    description: 'Valid comprehensive insurance',
    required: true,
  },
  {
    type: 'vehicle_inspection',
    label: 'Vehicle Inspection',
    description: 'Recent roadworthiness certificate',
    required: true,
  },
  {
    type: 'profile_photo',
    label: 'Profile Photo',
    description: 'Clear photo of your face',
    required: true,
  },
  {
    type: 'national_id',
    label: 'National ID',
    description: 'NIN slip or national ID card',
    required: true,
  },
];

// Mock data for development
const mockDocuments: Document[] = [
  {
    id: 'doc-1',
    type: 'drivers_license',
    name: 'drivers_license.jpg',
    status: 'approved',
    uploadedAt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
    expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: 'doc-2',
    type: 'vehicle_registration',
    name: 'vehicle_reg.pdf',
    status: 'pending',
    uploadedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: 'doc-3',
    type: 'vehicle_insurance',
    name: 'insurance_cert.pdf',
    status: 'rejected',
    rejectionReason: 'Document is expired. Please upload a valid insurance certificate.',
    uploadedAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
  },
];

export default function DocumentsPage() {
  const { driver } = useAuthStore();
  const queryClient = useQueryClient();
  const [uploadingType, setUploadingType] = useState<DocumentType | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data: documents, isLoading } = useQuery({
    queryKey: ['driver-documents'],
    queryFn: async () => {
      try {
        const response = await api.get('/drivers/documents');
        return response.data.data as Document[];
      } catch {
        return mockDocuments;
      }
    },
  });

  const uploadMutation = useMutation({
    mutationFn: async ({ type, file }: { type: DocumentType; file: File }) => {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('type', type);
      const response = await api.post('/drivers/documents/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['driver-documents'] });
      toast.success('Document uploaded successfully');
      setUploadingType(null);
    },
    onError: () => {
      toast.error('Failed to upload document');
      setUploadingType(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (documentId: string) => {
      await api.delete(`/drivers/documents/${documentId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['driver-documents'] });
      toast.success('Document deleted');
    },
    onError: () => {
      toast.error('Failed to delete document');
    },
  });

  const handleUploadClick = (type: DocumentType) => {
    setUploadingType(type);
    fileInputRef.current?.click();
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file && uploadingType) {
      uploadMutation.mutate({ type: uploadingType, file });
    }
    event.target.value = '';
  };

  const getDocumentByType = (type: DocumentType) => {
    return documents?.find((doc) => doc.type === type);
  };

  const getStatusIcon = (status: Document['status']) => {
    switch (status) {
      case 'approved':
        return <CheckCircleIcon className="h-5 w-5 text-green-500" />;
      case 'rejected':
        return <XCircleIcon className="h-5 w-5 text-red-500" />;
      default:
        return <ClockIcon className="h-5 w-5 text-yellow-500" />;
    }
  };

  const getStatusBadge = (status: Document['status']) => {
    const styles = {
      approved: 'bg-green-100 text-green-700',
      rejected: 'bg-red-100 text-red-700',
      pending: 'bg-yellow-100 text-yellow-700',
    };
    const labels = {
      approved: 'Approved',
      rejected: 'Rejected',
      pending: 'Pending Review',
    };
    return (
      <span className={`px-2 py-1 rounded-full text-xs font-medium ${styles[status]}`}>
        {labels[status]}
      </span>
    );
  };

  const completedCount = documentRequirements.filter((req) => {
    const doc = getDocumentByType(req.type);
    return doc?.status === 'approved';
  }).length;

  const progress = (completedCount / documentRequirements.length) * 100;

  // Check for expiring or expired documents
  const expiringDocuments = documents?.filter((doc) => {
    if (!doc.expiresAt) return false;
    const expiresAt = new Date(doc.expiresAt);
    return isPast(expiresAt) || differenceInDays(expiresAt, new Date()) <= 30;
  }) || [];

  const expiredDocuments = expiringDocuments.filter((doc) => isPast(new Date(doc.expiresAt!)));
  const soonExpiringDocuments = expiringDocuments.filter((doc) => !isPast(new Date(doc.expiresAt!)));

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Hidden file input */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept="image/*,.pdf"
        className="hidden"
      />

      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Documents</h1>
        <p className="text-gray-500 mt-1">Upload and manage your verification documents</p>
      </div>

      {/* Expiring Documents Warning */}
      {(expiredDocuments.length > 0 || soonExpiringDocuments.length > 0) && (
        <div className={`rounded-lg p-4 ${expiredDocuments.length > 0 ? 'bg-red-50 border border-red-200' : 'bg-orange-50 border border-orange-200'}`}>
          <div className="flex items-start gap-3">
            <ExclamationTriangleIcon className={`h-5 w-5 flex-shrink-0 mt-0.5 ${expiredDocuments.length > 0 ? 'text-red-500' : 'text-orange-500'}`} />
            <div>
              <h3 className={`font-semibold ${expiredDocuments.length > 0 ? 'text-red-800' : 'text-orange-800'}`}>
                {expiredDocuments.length > 0 ? 'Documents Expired' : 'Documents Expiring Soon'}
              </h3>
              <div className="mt-1 text-sm">
                {expiredDocuments.length > 0 && (
                  <p className="text-red-700">
                    {expiredDocuments.length} document(s) have expired and need to be renewed immediately.
                  </p>
                )}
                {soonExpiringDocuments.length > 0 && (
                  <p className={expiredDocuments.length > 0 ? 'text-red-600 mt-1' : 'text-orange-700'}>
                    {soonExpiringDocuments.length} document(s) will expire within 30 days.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Progress Card */}
      <div className="bg-white rounded-lg shadow p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Verification Progress</h2>
            <p className="text-sm text-gray-500">
              {completedCount} of {documentRequirements.length} documents approved
            </p>
          </div>
          <div className="text-right">
            <span className="text-2xl font-bold text-gray-900">{Math.round(progress)}%</span>
          </div>
        </div>
        <div className="w-full bg-gray-200 rounded-full h-3">
          <div
            className="bg-green-600 h-3 rounded-full transition-all duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>
        {progress === 100 && (
          <div className="mt-4 flex items-center gap-2 text-green-600">
            <CheckCircleIcon className="h-5 w-5" />
            <span className="text-sm font-medium">All documents verified! You can now go online.</span>
          </div>
        )}
      </div>

      {/* Document Requirements */}
      <div className="bg-white rounded-lg shadow divide-y divide-gray-100">
        <div className="p-6">
          <h2 className="text-lg font-semibold text-gray-900">Required Documents</h2>
        </div>
        {documentRequirements.map((requirement) => {
          const document = getDocumentByType(requirement.type);
          const isUploading = uploadingType === requirement.type && uploadMutation.isPending;

          return (
            <div key={requirement.type} className="p-6">
              <div className="flex items-start justify-between">
                <div className="flex items-start gap-4">
                  <div
                    className={`p-3 rounded-lg ${
                      document?.status === 'approved'
                        ? 'bg-green-100'
                        : document?.status === 'rejected'
                        ? 'bg-red-100'
                        : document?.status === 'pending'
                        ? 'bg-yellow-100'
                        : 'bg-gray-100'
                    }`}
                  >
                    <DocumentTextIcon
                      className={`h-6 w-6 ${
                        document?.status === 'approved'
                          ? 'text-green-600'
                          : document?.status === 'rejected'
                          ? 'text-red-600'
                          : document?.status === 'pending'
                          ? 'text-yellow-600'
                          : 'text-gray-400'
                      }`}
                    />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-medium text-gray-900">{requirement.label}</h3>
                      {requirement.required && (
                        <span className="text-xs text-red-500">Required</span>
                      )}
                    </div>
                    <p className="text-sm text-gray-500 mt-1">{requirement.description}</p>
                    {document && (
                      <div className="mt-2 flex items-center gap-3">
                        {getStatusBadge(document.status)}
                        <span className="text-xs text-gray-400">
                          Uploaded {format(new Date(document.uploadedAt), 'MMM d, yyyy')}
                        </span>
                      </div>
                    )}
                    {document?.status === 'rejected' && document.rejectionReason && (
                      <div className="mt-2 p-3 bg-red-50 rounded-lg">
                        <p className="text-sm text-red-700">{document.rejectionReason}</p>
                      </div>
                    )}
                    {document?.expiresAt && (
                      <div className="mt-1">
                        {isPast(new Date(document.expiresAt)) ? (
                          <p className="text-xs text-red-600 font-medium flex items-center gap-1">
                            <ExclamationTriangleIcon className="h-3 w-3" />
                            Expired on {format(new Date(document.expiresAt), 'MMM d, yyyy')}
                          </p>
                        ) : differenceInDays(new Date(document.expiresAt), new Date()) <= 30 ? (
                          <p className="text-xs text-orange-600 font-medium flex items-center gap-1">
                            <ExclamationTriangleIcon className="h-3 w-3" />
                            Expires in {differenceInDays(new Date(document.expiresAt), new Date())} days
                          </p>
                        ) : (
                          <p className="text-xs text-gray-500">
                            Expires: {format(new Date(document.expiresAt), 'MMM d, yyyy')}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {document && (
                    <>
                      <button
                        onClick={() => window.open(document.fileUrl, '_blank')}
                        className="p-2 text-gray-400 hover:text-gray-600"
                        title="View"
                      >
                        <EyeIcon className="h-5 w-5" />
                      </button>
                      <button
                        onClick={() => deleteMutation.mutate(document.id)}
                        className="p-2 text-gray-400 hover:text-red-600"
                        title="Delete"
                      >
                        <TrashIcon className="h-5 w-5" />
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => handleUploadClick(requirement.type)}
                    disabled={isUploading}
                    className={`inline-flex items-center px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
                      document?.status === 'approved'
                        ? 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                        : document?.status === 'rejected'
                        ? 'bg-red-600 text-white hover:bg-red-700'
                        : document?.status === 'pending'
                        ? 'bg-yellow-100 text-yellow-700 hover:bg-yellow-200'
                        : 'bg-green-600 text-white hover:bg-green-700'
                    } disabled:opacity-50 disabled:cursor-not-allowed`}
                  >
                    {isUploading ? (
                      <>
                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-current mr-2" />
                        Uploading...
                      </>
                    ) : (
                      <>
                        <CloudArrowUpIcon className="h-4 w-4 mr-2" />
                        {document ? 'Re-upload' : 'Upload'}
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Upload Guidelines */}
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-6">
        <h3 className="font-semibold text-blue-900 mb-3">Upload Guidelines</h3>
        <ul className="space-y-2 text-sm text-blue-800">
          <li className="flex items-start gap-2">
            <CheckCircleIcon className="h-5 w-5 text-blue-500 flex-shrink-0 mt-0.5" />
            <span>Documents must be clear and readable</span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircleIcon className="h-5 w-5 text-blue-500 flex-shrink-0 mt-0.5" />
            <span>Accepted formats: JPG, PNG, PDF (max 10MB)</span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircleIcon className="h-5 w-5 text-blue-500 flex-shrink-0 mt-0.5" />
            <span>All documents must be valid and not expired</span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircleIcon className="h-5 w-5 text-blue-500 flex-shrink-0 mt-0.5" />
            <span>Profile photo should show your face clearly</span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircleIcon className="h-5 w-5 text-blue-500 flex-shrink-0 mt-0.5" />
            <span>Verification typically takes 24-48 hours</span>
          </li>
        </ul>
      </div>
    </div>
  );
}
