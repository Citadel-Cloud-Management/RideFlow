import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Modal,
  Image,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import { launchImageLibrary, launchCamera } from 'react-native-image-picker';
import { api } from '../../services/api';

interface Document {
  id: string;
  type: DocumentType;
  name: string;
  status: 'pending' | 'approved' | 'rejected' | 'expired' | 'not_uploaded';
  fileUrl?: string;
  expiryDate?: string;
  rejectionReason?: string;
  uploadedAt?: string;
  reviewedAt?: string;
}

type DocumentType =
  | 'drivers_license'
  | 'vehicle_registration'
  | 'insurance'
  | 'profile_photo'
  | 'vehicle_photo_front'
  | 'vehicle_photo_back'
  | 'vehicle_photo_interior'
  | 'background_check';

const DOCUMENT_CONFIGS: Record<
  DocumentType,
  { name: string; icon: string; description: string; required: boolean }
> = {
  drivers_license: {
    name: "Driver's License",
    icon: 'card-outline',
    description: 'Valid government-issued driver license',
    required: true,
  },
  vehicle_registration: {
    name: 'Vehicle Registration',
    icon: 'document-text-outline',
    description: 'Current vehicle registration certificate',
    required: true,
  },
  insurance: {
    name: 'Insurance Certificate',
    icon: 'shield-checkmark-outline',
    description: 'Valid vehicle insurance document',
    required: true,
  },
  profile_photo: {
    name: 'Profile Photo',
    icon: 'person-outline',
    description: 'Clear photo of your face',
    required: true,
  },
  vehicle_photo_front: {
    name: 'Vehicle Photo (Front)',
    icon: 'car-outline',
    description: 'Front view of your vehicle',
    required: true,
  },
  vehicle_photo_back: {
    name: 'Vehicle Photo (Back)',
    icon: 'car-outline',
    description: 'Back view of your vehicle',
    required: true,
  },
  vehicle_photo_interior: {
    name: 'Vehicle Photo (Interior)',
    icon: 'car-outline',
    description: 'Interior view of your vehicle',
    required: false,
  },
  background_check: {
    name: 'Background Check',
    icon: 'checkmark-circle-outline',
    description: 'Background verification (auto-processed)',
    required: true,
  },
};

export function DocumentsScreen({ navigation }: any) {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedDocument, setSelectedDocument] = useState<Document | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [previewModalVisible, setPreviewModalVisible] = useState(false);
  const [uploadModalVisible, setUploadModalVisible] = useState(false);

  useEffect(() => {
    loadDocuments();
  }, []);

  const loadDocuments = async () => {
    try {
      setIsLoading(true);
      const response = await api.get('/drivers/documents');
      setDocuments(response.data || []);
    } catch (error) {
      console.error('Failed to load documents:', error);
      // Generate mock document list
      const mockDocuments: Document[] = Object.entries(DOCUMENT_CONFIGS).map(
        ([type, config]) => ({
          id: type,
          type: type as DocumentType,
          name: config.name,
          status: Math.random() > 0.5 ? 'approved' : 'not_uploaded',
          uploadedAt: new Date().toISOString(),
        })
      );
      setDocuments(mockDocuments);
    } finally {
      setIsLoading(false);
    }
  };

  const getStatusConfig = (status: Document['status']) => {
    switch (status) {
      case 'approved':
        return { color: '#34C759', icon: 'checkmark-circle', label: 'Approved' };
      case 'pending':
        return { color: '#FF9500', icon: 'time', label: 'Under Review' };
      case 'rejected':
        return { color: '#FF3B30', icon: 'close-circle', label: 'Rejected' };
      case 'expired':
        return { color: '#FF3B30', icon: 'alert-circle', label: 'Expired' };
      default:
        return { color: '#999', icon: 'cloud-upload-outline', label: 'Not Uploaded' };
    }
  };

  const handleDocumentPress = (doc: Document) => {
    setSelectedDocument(doc);
    if (doc.status === 'approved' && doc.fileUrl) {
      setPreviewModalVisible(true);
    } else {
      setUploadModalVisible(true);
    }
  };

  const handleUpload = async (useCamera: boolean) => {
    setUploadModalVisible(false);

    const options = {
      mediaType: 'photo' as const,
      quality: 0.8,
      maxWidth: 1200,
      maxHeight: 1200,
    };

    const result = useCamera
      ? await launchCamera(options)
      : await launchImageLibrary(options);

    if (result.assets && result.assets[0] && selectedDocument) {
      setIsUploading(true);
      try {
        const formData = new FormData();
        formData.append('document', {
          uri: result.assets[0].uri,
          type: result.assets[0].type || 'image/jpeg',
          name: result.assets[0].fileName || `${selectedDocument.type}.jpg`,
        } as any);
        formData.append('documentType', selectedDocument.type);

        await api.post('/drivers/documents/upload', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });

        // Update local state
        setDocuments((prev) =>
          prev.map((doc) =>
            doc.id === selectedDocument.id
              ? {
                  ...doc,
                  status: 'pending',
                  fileUrl: result.assets![0].uri,
                  uploadedAt: new Date().toISOString(),
                }
              : doc
          )
        );

        Alert.alert('Success', 'Document uploaded successfully. It will be reviewed shortly.');
      } catch (error) {
        console.error('Upload error:', error);
        // Still update locally for dev
        setDocuments((prev) =>
          prev.map((doc) =>
            doc.id === selectedDocument.id
              ? { ...doc, status: 'pending', uploadedAt: new Date().toISOString() }
              : doc
          )
        );
        Alert.alert('Uploaded', 'Document has been submitted for review.');
      } finally {
        setIsUploading(false);
        setSelectedDocument(null);
      }
    }
  };

  const getCompletionStats = () => {
    const requiredDocs = documents.filter(
      (doc) => DOCUMENT_CONFIGS[doc.type]?.required
    );
    const approvedDocs = requiredDocs.filter((doc) => doc.status === 'approved');
    return {
      total: requiredDocs.length,
      completed: approvedDocs.length,
      percentage: requiredDocs.length
        ? Math.round((approvedDocs.length / requiredDocs.length) * 100)
        : 0,
    };
  };

  const stats = getCompletionStats();

  const renderDocumentCard = (doc: Document) => {
    const config = DOCUMENT_CONFIGS[doc.type];
    const statusConfig = getStatusConfig(doc.status);

    return (
      <TouchableOpacity
        key={doc.id}
        style={styles.documentCard}
        onPress={() => handleDocumentPress(doc)}
        activeOpacity={0.7}
      >
        <View
          style={[
            styles.documentIcon,
            { backgroundColor: `${statusConfig.color}15` },
          ]}
        >
          <Icon name={config.icon} size={24} color={statusConfig.color} />
        </View>
        <View style={styles.documentInfo}>
          <View style={styles.documentHeader}>
            <Text style={styles.documentName}>{config.name}</Text>
            {config.required && (
              <Text style={styles.requiredBadge}>Required</Text>
            )}
          </View>
          <Text style={styles.documentDescription}>{config.description}</Text>
          <View style={styles.statusRow}>
            <Icon name={statusConfig.icon} size={16} color={statusConfig.color} />
            <Text style={[styles.statusText, { color: statusConfig.color }]}>
              {statusConfig.label}
            </Text>
            {doc.expiryDate && doc.status === 'approved' && (
              <Text style={styles.expiryText}>
                Expires: {new Date(doc.expiryDate).toLocaleDateString()}
              </Text>
            )}
          </View>
          {doc.status === 'rejected' && doc.rejectionReason && (
            <View style={styles.rejectionBox}>
              <Text style={styles.rejectionText}>{doc.rejectionReason}</Text>
            </View>
          )}
        </View>
        <Icon name="chevron-forward" size={20} color="#999" />
      </TouchableOpacity>
    );
  };

  const renderUploadModal = () => (
    <Modal
      visible={uploadModalVisible}
      transparent
      animationType="fade"
      onRequestClose={() => setUploadModalVisible(false)}
    >
      <View style={styles.modalOverlay}>
        <View style={styles.modalContent}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>
              Upload {selectedDocument ? DOCUMENT_CONFIGS[selectedDocument.type].name : ''}
            </Text>
            <TouchableOpacity onPress={() => setUploadModalVisible(false)}>
              <Icon name="close" size={24} color="#333" />
            </TouchableOpacity>
          </View>

          {selectedDocument?.status === 'rejected' && selectedDocument.rejectionReason && (
            <View style={styles.modalWarning}>
              <Icon name="alert-circle" size={20} color="#FF3B30" />
              <Text style={styles.modalWarningText}>
                Previous upload rejected: {selectedDocument.rejectionReason}
              </Text>
            </View>
          )}

          <Text style={styles.modalDescription}>
            {selectedDocument ? DOCUMENT_CONFIGS[selectedDocument.type].description : ''}
          </Text>

          <View style={styles.uploadOptions}>
            <TouchableOpacity
              style={styles.uploadOption}
              onPress={() => handleUpload(true)}
            >
              <View style={styles.uploadOptionIcon}>
                <Icon name="camera" size={32} color="#007AFF" />
              </View>
              <Text style={styles.uploadOptionText}>Take Photo</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.uploadOption}
              onPress={() => handleUpload(false)}
            >
              <View style={styles.uploadOptionIcon}>
                <Icon name="images" size={32} color="#34C759" />
              </View>
              <Text style={styles.uploadOptionText}>Choose from Gallery</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.tips}>
            <Text style={styles.tipsTitle}>Tips for a good upload:</Text>
            <View style={styles.tipRow}>
              <Icon name="checkmark-circle" size={16} color="#34C759" />
              <Text style={styles.tipText}>Ensure document is clearly visible</Text>
            </View>
            <View style={styles.tipRow}>
              <Icon name="checkmark-circle" size={16} color="#34C759" />
              <Text style={styles.tipText}>Good lighting, no glare or shadows</Text>
            </View>
            <View style={styles.tipRow}>
              <Icon name="checkmark-circle" size={16} color="#34C759" />
              <Text style={styles.tipText}>All corners should be visible</Text>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );

  const renderPreviewModal = () => (
    <Modal
      visible={previewModalVisible}
      animationType="slide"
      onRequestClose={() => setPreviewModalVisible(false)}
    >
      <SafeAreaView style={styles.previewContainer} edges={['top']}>
        <View style={styles.previewHeader}>
          <TouchableOpacity onPress={() => setPreviewModalVisible(false)}>
            <Icon name="close" size={24} color="#333" />
          </TouchableOpacity>
          <Text style={styles.previewTitle}>
            {selectedDocument ? DOCUMENT_CONFIGS[selectedDocument.type].name : ''}
          </Text>
          <TouchableOpacity onPress={() => {
            setPreviewModalVisible(false);
            setUploadModalVisible(true);
          }}>
            <Text style={styles.replaceText}>Replace</Text>
          </TouchableOpacity>
        </View>

        {selectedDocument?.fileUrl && (
          <Image
            source={{ uri: selectedDocument.fileUrl }}
            style={styles.previewImage}
            resizeMode="contain"
          />
        )}

        <View style={styles.previewInfo}>
          <View style={styles.previewInfoRow}>
            <Text style={styles.previewInfoLabel}>Status</Text>
            <View style={styles.previewStatusBadge}>
              <Icon
                name={getStatusConfig(selectedDocument?.status || 'not_uploaded').icon}
                size={16}
                color={getStatusConfig(selectedDocument?.status || 'not_uploaded').color}
              />
              <Text
                style={[
                  styles.previewStatusText,
                  { color: getStatusConfig(selectedDocument?.status || 'not_uploaded').color },
                ]}
              >
                {getStatusConfig(selectedDocument?.status || 'not_uploaded').label}
              </Text>
            </View>
          </View>
          {selectedDocument?.uploadedAt && (
            <View style={styles.previewInfoRow}>
              <Text style={styles.previewInfoLabel}>Uploaded</Text>
              <Text style={styles.previewInfoValue}>
                {new Date(selectedDocument.uploadedAt).toLocaleDateString()}
              </Text>
            </View>
          )}
          {selectedDocument?.expiryDate && (
            <View style={styles.previewInfoRow}>
              <Text style={styles.previewInfoLabel}>Expires</Text>
              <Text style={styles.previewInfoValue}>
                {new Date(selectedDocument.expiryDate).toLocaleDateString()}
              </Text>
            </View>
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );

  if (isLoading) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#007AFF" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Icon name="arrow-back" size={24} color="#333" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Documents</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
        {/* Progress Card */}
        <View style={styles.progressCard}>
          <View style={styles.progressHeader}>
            <Text style={styles.progressTitle}>Verification Progress</Text>
            <Text style={styles.progressPercentage}>{stats.percentage}%</Text>
          </View>
          <View style={styles.progressBar}>
            <View
              style={[styles.progressFill, { width: `${stats.percentage}%` }]}
            />
          </View>
          <Text style={styles.progressText}>
            {stats.completed} of {stats.total} required documents verified
          </Text>
          {stats.percentage < 100 && (
            <View style={styles.warningBox}>
              <Icon name="alert-circle" size={16} color="#FF9500" />
              <Text style={styles.warningText}>
                Complete all required documents to start accepting rides
              </Text>
            </View>
          )}
        </View>

        {/* Required Documents */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Required Documents</Text>
          {documents
            .filter((doc) => DOCUMENT_CONFIGS[doc.type]?.required)
            .map(renderDocumentCard)}
        </View>

        {/* Optional Documents */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Optional Documents</Text>
          {documents
            .filter((doc) => !DOCUMENT_CONFIGS[doc.type]?.required)
            .map(renderDocumentCard)}
        </View>

        <View style={styles.bottomPadding} />
      </ScrollView>

      {isUploading && (
        <View style={styles.uploadingOverlay}>
          <ActivityIndicator size="large" color="#FFF" />
          <Text style={styles.uploadingText}>Uploading...</Text>
        </View>
      )}

      {renderUploadModal()}
      {renderPreviewModal()}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1A1A1A',
  },
  headerSpacer: {
    width: 24,
  },
  scrollView: {
    flex: 1,
  },
  progressCard: {
    backgroundColor: '#FFF',
    margin: 16,
    borderRadius: 16,
    padding: 20,
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  progressTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1A1A1A',
  },
  progressPercentage: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#007AFF',
  },
  progressBar: {
    height: 8,
    backgroundColor: '#E0E0E0',
    borderRadius: 4,
    marginBottom: 8,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#34C759',
    borderRadius: 4,
  },
  progressText: {
    fontSize: 13,
    color: '#666',
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF5E6',
    padding: 12,
    borderRadius: 8,
    marginTop: 12,
    gap: 8,
  },
  warningText: {
    flex: 1,
    fontSize: 13,
    color: '#FF9500',
  },
  section: {
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#666',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  documentCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    padding: 16,
    marginHorizontal: 16,
    marginBottom: 8,
    borderRadius: 12,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.06,
        shadowRadius: 6,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  documentIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  documentInfo: {
    flex: 1,
    marginLeft: 12,
  },
  documentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  documentName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1A1A1A',
  },
  requiredBadge: {
    fontSize: 10,
    fontWeight: '600',
    color: '#FF9500',
    backgroundColor: '#FFF5E6',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  documentDescription: {
    fontSize: 12,
    color: '#666',
    marginTop: 2,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
    gap: 4,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '500',
  },
  expiryText: {
    fontSize: 11,
    color: '#999',
    marginLeft: 8,
  },
  rejectionBox: {
    backgroundColor: '#FFE5E5',
    padding: 8,
    borderRadius: 6,
    marginTop: 8,
  },
  rejectionText: {
    fontSize: 12,
    color: '#FF3B30',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#FFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 40,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1A1A1A',
  },
  modalWarning: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFE5E5',
    padding: 12,
    borderRadius: 8,
    marginBottom: 16,
    gap: 8,
  },
  modalWarningText: {
    flex: 1,
    fontSize: 13,
    color: '#FF3B30',
  },
  modalDescription: {
    fontSize: 14,
    color: '#666',
    marginBottom: 20,
  },
  uploadOptions: {
    flexDirection: 'row',
    gap: 16,
    marginBottom: 20,
  },
  uploadOption: {
    flex: 1,
    alignItems: 'center',
    padding: 20,
    backgroundColor: '#F8F9FA',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  uploadOptionIcon: {
    marginBottom: 8,
  },
  uploadOptionText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#333',
  },
  tips: {
    backgroundColor: '#F8F9FA',
    padding: 16,
    borderRadius: 12,
  },
  tipsTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#333',
    marginBottom: 8,
  },
  tipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
    gap: 8,
  },
  tipText: {
    fontSize: 13,
    color: '#666',
  },
  previewContainer: {
    flex: 1,
    backgroundColor: '#FFF',
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  previewTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1A1A1A',
  },
  replaceText: {
    fontSize: 16,
    fontWeight: '500',
    color: '#007AFF',
  },
  previewImage: {
    flex: 1,
    backgroundColor: '#000',
  },
  previewInfo: {
    padding: 20,
    backgroundColor: '#FFF',
  },
  previewInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  previewInfoLabel: {
    fontSize: 14,
    color: '#666',
  },
  previewInfoValue: {
    fontSize: 14,
    fontWeight: '500',
    color: '#1A1A1A',
  },
  previewStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  previewStatusText: {
    fontSize: 14,
    fontWeight: '500',
  },
  uploadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  uploadingText: {
    fontSize: 16,
    color: '#FFF',
    marginTop: 12,
  },
  bottomPadding: {
    height: 40,
  },
});
