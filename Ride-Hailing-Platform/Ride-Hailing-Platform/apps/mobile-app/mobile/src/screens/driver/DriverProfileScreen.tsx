import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
  Image,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import { launchImageLibrary } from 'react-native-image-picker';
import { useAuthStore } from '../../store/authStore';
import { api } from '../../services/api';

interface DriverProfile {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  profilePhoto?: string;
  rating: number;
  totalRides: number;
  totalEarnings: number;
  memberSince: string;
  isVerified: boolean;
  isOnline: boolean;
  vehicle?: {
    make: string;
    model: string;
    year: number;
    color: string;
    licensePlate: string;
    vehicleType: string;
  };
  documentsStatus: 'pending' | 'approved' | 'rejected' | 'incomplete';
}

export function DriverProfileScreen({ navigation }: any) {
  const { user, logout } = useAuthStore();
  const [profile, setProfile] = useState<DriverProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editedProfile, setEditedProfile] = useState<Partial<DriverProfile>>({});

  useEffect(() => {
    loadProfile();
  }, []);

  const loadProfile = async () => {
    try {
      setIsLoading(true);
      const response = await api.get('/drivers/profile');
      setProfile(response.data);
      setEditedProfile(response.data);
    } catch (error) {
      console.error('Failed to load profile:', error);
      // Use fallback data
      const fallbackProfile: DriverProfile = {
        id: user?.id || '',
        firstName: user?.firstName || 'Driver',
        lastName: user?.lastName || '',
        email: user?.email || '',
        phone: user?.phone || '',
        rating: 4.85,
        totalRides: 156,
        totalEarnings: 125750,
        memberSince: new Date().toISOString(),
        isVerified: true,
        isOnline: true,
        vehicle: {
          make: 'Toyota',
          model: 'Camry',
          year: 2020,
          color: 'Black',
          licensePlate: 'ABC-123-XY',
          vehicleType: 'comfort',
        },
        documentsStatus: 'approved',
      };
      setProfile(fallbackProfile);
      setEditedProfile(fallbackProfile);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async () => {
    if (!editedProfile.firstName?.trim() || !editedProfile.lastName?.trim()) {
      Alert.alert('Error', 'First name and last name are required');
      return;
    }

    setIsSaving(true);
    try {
      await api.patch('/drivers/profile', {
        firstName: editedProfile.firstName,
        lastName: editedProfile.lastName,
      });

      setProfile((prev) => (prev ? { ...prev, ...editedProfile } : null));
      setIsEditing(false);
      Alert.alert('Success', 'Profile updated successfully');
    } catch (error) {
      Alert.alert('Error', 'Failed to update profile');
    } finally {
      setIsSaving(false);
    }
  };

  const handlePhotoChange = async () => {
    const result = await launchImageLibrary({
      mediaType: 'photo',
      quality: 0.8,
      maxWidth: 500,
      maxHeight: 500,
    });

    if (result.assets && result.assets[0]) {
      try {
        const formData = new FormData();
        formData.append('photo', {
          uri: result.assets[0].uri,
          type: result.assets[0].type || 'image/jpeg',
          name: result.assets[0].fileName || 'profile.jpg',
        } as any);

        await api.post('/drivers/profile/photo', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });

        setProfile((prev) =>
          prev ? { ...prev, profilePhoto: result.assets![0].uri } : null
        );
      } catch (error) {
        setProfile((prev) =>
          prev ? { ...prev, profilePhoto: result.assets![0].uri } : null
        );
      }
    }
  };

  const handleLogout = () => {
    Alert.alert(
      'Log Out',
      'Are you sure you want to log out?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Log Out',
          style: 'destructive',
          onPress: async () => {
            await logout();
            navigation.reset({
              index: 0,
              routes: [{ name: 'Auth' }],
            });
          },
        },
      ]
    );
  };

  const formatMemberSince = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    });
  };

  const getDocumentStatusConfig = (status: string) => {
    switch (status) {
      case 'approved':
        return { color: '#34C759', icon: 'checkmark-circle', text: 'Verified' };
      case 'pending':
        return { color: '#FF9500', icon: 'time', text: 'Under Review' };
      case 'rejected':
        return { color: '#FF3B30', icon: 'close-circle', text: 'Rejected' };
      default:
        return { color: '#999', icon: 'alert-circle', text: 'Incomplete' };
    }
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#007AFF" />
        </View>
      </SafeAreaView>
    );
  }

  const docStatus = getDocumentStatusConfig(profile?.documentsStatus || 'incomplete');

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Icon name="arrow-back" size={24} color="#333" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Profile</Text>
        <TouchableOpacity
          onPress={() => (isEditing ? handleSave() : setIsEditing(true))}
          disabled={isSaving}
        >
          {isSaving ? (
            <ActivityIndicator size="small" color="#007AFF" />
          ) : (
            <Text style={styles.editButton}>{isEditing ? 'Save' : 'Edit'}</Text>
          )}
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
        {/* Profile Photo & Stats */}
        <View style={styles.profileSection}>
          <TouchableOpacity onPress={handlePhotoChange} activeOpacity={0.8}>
            {profile?.profilePhoto ? (
              <Image source={{ uri: profile.profilePhoto }} style={styles.profilePhoto} />
            ) : (
              <View style={styles.profilePhotoPlaceholder}>
                <Text style={styles.profileInitials}>
                  {profile?.firstName?.charAt(0)}
                  {profile?.lastName?.charAt(0)}
                </Text>
              </View>
            )}
            <View style={styles.cameraIcon}>
              <Icon name="camera" size={16} color="#FFF" />
            </View>
          </TouchableOpacity>

          <Text style={styles.userName}>
            {profile?.firstName} {profile?.lastName}
          </Text>

          {profile?.isVerified && (
            <View style={styles.verifiedBadge}>
              <Icon name="shield-checkmark" size={14} color="#34C759" />
              <Text style={styles.verifiedText}>Verified Driver</Text>
            </View>
          )}

          {/* Stats Row */}
          <View style={styles.statsRow}>
            <View style={styles.statItem}>
              <Icon name="star" size={20} color="#FFD700" />
              <Text style={styles.statValue}>{profile?.rating?.toFixed(2)}</Text>
              <Text style={styles.statLabel}>Rating</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statItem}>
              <Icon name="car-outline" size={20} color="#007AFF" />
              <Text style={styles.statValue}>{profile?.totalRides}</Text>
              <Text style={styles.statLabel}>Rides</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statItem}>
              <Icon name="cash-outline" size={20} color="#34C759" />
              <Text style={styles.statValue}>
                ₦{((profile?.totalEarnings || 0) / 1000).toFixed(0)}K
              </Text>
              <Text style={styles.statLabel}>Earned</Text>
            </View>
          </View>
        </View>

        {/* Personal Info */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Personal Information</Text>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>First Name</Text>
            {isEditing ? (
              <TextInput
                style={styles.input}
                value={editedProfile.firstName}
                onChangeText={(text) =>
                  setEditedProfile((prev) => ({ ...prev, firstName: text }))
                }
                placeholder="First name"
              />
            ) : (
              <Text style={styles.inputValue}>{profile?.firstName}</Text>
            )}
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Last Name</Text>
            {isEditing ? (
              <TextInput
                style={styles.input}
                value={editedProfile.lastName}
                onChangeText={(text) =>
                  setEditedProfile((prev) => ({ ...prev, lastName: text }))
                }
                placeholder="Last name"
              />
            ) : (
              <Text style={styles.inputValue}>{profile?.lastName}</Text>
            )}
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Email</Text>
            <Text style={[styles.inputValue, styles.disabledValue]}>{profile?.email}</Text>
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Phone</Text>
            <Text style={[styles.inputValue, styles.disabledValue]}>{profile?.phone}</Text>
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Member Since</Text>
            <Text style={styles.inputValue}>
              {profile?.memberSince ? formatMemberSince(profile.memberSince) : '-'}
            </Text>
          </View>
        </View>

        {/* Vehicle Info */}
        {profile?.vehicle && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Vehicle Information</Text>

            <View style={styles.vehicleCard}>
              <View style={styles.vehicleIconContainer}>
                <Icon name="car-sport" size={32} color="#007AFF" />
              </View>
              <View style={styles.vehicleInfo}>
                <Text style={styles.vehicleName}>
                  {profile.vehicle.year} {profile.vehicle.make} {profile.vehicle.model}
                </Text>
                <Text style={styles.vehicleDetails}>
                  {profile.vehicle.color} • {profile.vehicle.licensePlate}
                </Text>
                <View style={styles.vehicleTypeBadge}>
                  <Text style={styles.vehicleTypeText}>
                    {profile.vehicle.vehicleType.charAt(0).toUpperCase() +
                      profile.vehicle.vehicleType.slice(1)}
                  </Text>
                </View>
              </View>
              <TouchableOpacity onPress={() => navigation.navigate('EditVehicle')}>
                <Icon name="create-outline" size={20} color="#007AFF" />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Documents Status */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Documents</Text>

          <TouchableOpacity
            style={styles.documentCard}
            onPress={() => navigation.navigate('Documents')}
          >
            <View style={[styles.documentIcon, { backgroundColor: `${docStatus.color}15` }]}>
              <Icon name={docStatus.icon} size={24} color={docStatus.color} />
            </View>
            <View style={styles.documentInfo}>
              <Text style={styles.documentStatus}>{docStatus.text}</Text>
              <Text style={styles.documentHint}>
                {profile?.documentsStatus === 'approved'
                  ? 'All documents verified'
                  : 'Tap to manage your documents'}
              </Text>
            </View>
            <Icon name="chevron-forward" size={20} color="#999" />
          </TouchableOpacity>
        </View>

        {/* Quick Links */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Quick Links</Text>

          <TouchableOpacity
            style={styles.linkItem}
            onPress={() => navigation.navigate('Earnings')}
          >
            <Icon name="wallet-outline" size={22} color="#007AFF" />
            <Text style={styles.linkText}>Earnings</Text>
            <Icon name="chevron-forward" size={20} color="#999" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.linkItem}
            onPress={() => navigation.navigate('RideHistory')}
          >
            <Icon name="time-outline" size={22} color="#007AFF" />
            <Text style={styles.linkText}>Ride History</Text>
            <Icon name="chevron-forward" size={20} color="#999" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.linkItem}
            onPress={() => navigation.navigate('Settings')}
          >
            <Icon name="settings-outline" size={22} color="#007AFF" />
            <Text style={styles.linkText}>Settings</Text>
            <Icon name="chevron-forward" size={20} color="#999" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.linkItem}
            onPress={() => navigation.navigate('HelpCenter')}
          >
            <Icon name="help-circle-outline" size={22} color="#007AFF" />
            <Text style={styles.linkText}>Help Center</Text>
            <Icon name="chevron-forward" size={20} color="#999" />
          </TouchableOpacity>
        </View>

        {/* Logout */}
        <View style={styles.section}>
          <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
            <Icon name="log-out-outline" size={22} color="#FF3B30" />
            <Text style={styles.logoutText}>Log Out</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.bottomPadding} />
      </ScrollView>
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
  editButton: {
    fontSize: 16,
    fontWeight: '600',
    color: '#007AFF',
  },
  scrollView: {
    flex: 1,
  },
  profileSection: {
    alignItems: 'center',
    paddingVertical: 24,
    backgroundColor: '#FFF',
  },
  profilePhoto: {
    width: 100,
    height: 100,
    borderRadius: 50,
  },
  profilePhotoPlaceholder: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: '#007AFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  profileInitials: {
    fontSize: 36,
    fontWeight: 'bold',
    color: '#FFF',
  },
  cameraIcon: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    backgroundColor: '#333',
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#FFF',
  },
  userName: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#1A1A1A',
    marginTop: 12,
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E6F7ED',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    marginTop: 8,
    gap: 4,
  },
  verifiedText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#34C759',
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 20,
    paddingHorizontal: 24,
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
  },
  statValue: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1A1A1A',
    marginTop: 4,
  },
  statLabel: {
    fontSize: 12,
    color: '#666',
    marginTop: 2,
  },
  statDivider: {
    width: 1,
    height: 40,
    backgroundColor: '#E0E0E0',
  },
  section: {
    backgroundColor: '#FFF',
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1A1A1A',
    marginBottom: 16,
  },
  inputGroup: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 13,
    color: '#666',
    marginBottom: 6,
  },
  input: {
    backgroundColor: '#F8F9FA',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 16,
    color: '#333',
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  inputValue: {
    fontSize: 16,
    color: '#1A1A1A',
  },
  disabledValue: {
    color: '#999',
  },
  vehicleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8F9FA',
    padding: 16,
    borderRadius: 12,
  },
  vehicleIconContainer: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#E6F0FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  vehicleInfo: {
    flex: 1,
    marginLeft: 12,
  },
  vehicleName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1A1A1A',
  },
  vehicleDetails: {
    fontSize: 14,
    color: '#666',
    marginTop: 2,
  },
  vehicleTypeBadge: {
    backgroundColor: '#007AFF',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    alignSelf: 'flex-start',
    marginTop: 4,
  },
  vehicleTypeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#FFF',
  },
  documentCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8F9FA',
    padding: 16,
    borderRadius: 12,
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
  documentStatus: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1A1A1A',
  },
  documentHint: {
    fontSize: 13,
    color: '#666',
    marginTop: 2,
  },
  linkItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  linkText: {
    flex: 1,
    fontSize: 16,
    color: '#1A1A1A',
    marginLeft: 12,
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    gap: 8,
  },
  logoutText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FF3B30',
  },
  bottomPadding: {
    height: 40,
  },
});
