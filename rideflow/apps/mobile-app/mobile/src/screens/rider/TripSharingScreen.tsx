import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  FlatList,
  Alert,
  Share,
  Linking,
  Platform,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import Contacts from 'react-native-contacts';
import { api } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import { useSafetyStore, EmergencyContact } from '../../store/safetyStore';

interface Contact {
  id: string;
  name: string;
  phone: string;
  email?: string;
  isEmergencyContact: boolean;
}

interface SharedTrip {
  id: string;
  contactName: string;
  contactPhone: string;
  sharedAt: string;
  expiresAt: string;
  shareLink: string;
}

export function TripSharingScreen({ route, navigation }: any) {
  const { rideId, ride } = route.params || {};
  const { user } = useAuthStore();
  const { emergencyContacts, fetchEmergencyContacts, addEmergencyContact } = useSafetyStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [filteredContacts, setFilteredContacts] = useState<Contact[]>([]);
  const [sharedWith, setSharedWith] = useState<SharedTrip[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [hasContactsPermission, setHasContactsPermission] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (searchQuery) {
      const filtered = contacts.filter(
        (c) =>
          c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          c.phone.includes(searchQuery)
      );
      setFilteredContacts(filtered);
    } else {
      setFilteredContacts(contacts);
    }
  }, [searchQuery, contacts]);

  const loadData = async () => {
    setIsLoading(true);
    await Promise.all([
      loadContacts(),
      fetchEmergencyContacts(),
      loadSharedWith(),
    ]);
    setIsLoading(false);
  };

  const loadContacts = async () => {
    try {
      const permission = await Contacts.requestPermission();
      setHasContactsPermission(permission === 'authorized');

      if (permission === 'authorized') {
        const allContacts = await Contacts.getAll();
        const formattedContacts: Contact[] = allContacts
          .filter((c) => c.phoneNumbers && c.phoneNumbers.length > 0)
          .map((c) => ({
            id: c.recordID,
            name: `${c.givenName || ''} ${c.familyName || ''}`.trim() || 'Unknown',
            phone: c.phoneNumbers[0]?.number || '',
            email: c.emailAddresses?.[0]?.email,
            isEmergencyContact: false,
          }));
        setContacts(formattedContacts);
        setFilteredContacts(formattedContacts);
      }
    } catch (error) {
      console.error('Failed to load contacts:', error);
    }
  };

  const loadSharedWith = async () => {
    if (!rideId) return;
    try {
      const response = await api.get(`/rides/${rideId}/shared`);
      setSharedWith(response.data.sharedWith || []);
    } catch (error) {
      console.error('Failed to load shared contacts:', error);
    }
  };

  const generateShareLink = async (): Promise<string | null> => {
    try {
      const response = await api.post(`/rides/${rideId}/share/link`);
      return response.data.shareLink;
    } catch (error) {
      console.error('Failed to generate share link:', error);
      return null;
    }
  };

  const shareWithContact = async (contact: Contact) => {
    setIsSending(true);
    try {
      const shareLink = await generateShareLink();
      if (!shareLink) {
        Alert.alert('Error', 'Failed to generate share link');
        return;
      }

      // Create share message
      const message = `${user?.firstName} is sharing their RideFlow trip with you. Track their ride in real-time: ${shareLink}`;

      // Record the share
      await api.post(`/rides/${rideId}/share`, {
        contactName: contact.name,
        contactPhone: contact.phone,
        contactEmail: contact.email,
      });

      // Open SMS or share sheet
      const canSendSMS = await Linking.canOpenURL(`sms:${contact.phone}`);

      if (canSendSMS) {
        const smsUrl = Platform.select({
          ios: `sms:${contact.phone}&body=${encodeURIComponent(message)}`,
          android: `sms:${contact.phone}?body=${encodeURIComponent(message)}`,
        });
        await Linking.openURL(smsUrl!);
      } else {
        await Share.share({
          message,
          title: 'Share Trip',
        });
      }

      // Refresh shared list
      await loadSharedWith();

      Alert.alert('Trip Shared', `Your trip has been shared with ${contact.name}`);
    } catch (error) {
      console.error('Failed to share trip:', error);
      Alert.alert('Error', 'Failed to share trip. Please try again.');
    } finally {
      setIsSending(false);
    }
  };

  const shareViaGenericMethod = async () => {
    setIsSending(true);
    try {
      const shareLink = await generateShareLink();
      if (!shareLink) {
        Alert.alert('Error', 'Failed to generate share link');
        return;
      }

      const message = `${user?.firstName} is sharing their RideFlow trip with you. Track their ride in real-time: ${shareLink}`;

      await Share.share({
        message,
        title: 'Share Your Trip',
      });
    } catch (error) {
      console.error('Failed to share:', error);
    } finally {
      setIsSending(false);
    }
  };

  const stopSharing = async (sharedTripId: string) => {
    Alert.alert(
      'Stop Sharing',
      'Are you sure you want to stop sharing with this contact?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Stop',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/rides/${rideId}/share/${sharedTripId}`);
              setSharedWith((prev) => prev.filter((s) => s.id !== sharedTripId));
            } catch (error) {
              Alert.alert('Error', 'Failed to stop sharing');
            }
          },
        },
      ]
    );
  };

  const addToEmergencyContacts = (contact: Contact) => {
    Alert.alert(
      'Add Emergency Contact',
      `Add ${contact.name} as an emergency contact?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Add',
          onPress: async () => {
            try {
              await addEmergencyContact({
                name: contact.name,
                phone: contact.phone,
                email: contact.email,
                relationship: 'other',
              });
              Alert.alert('Success', `${contact.name} added as emergency contact`);
            } catch (error) {
              Alert.alert('Error', 'Failed to add emergency contact');
            }
          },
        },
      ]
    );
  };

  const renderContact = ({ item }: { item: Contact }) => {
    const isAlreadyShared = sharedWith.some((s) => s.contactPhone === item.phone);
    const isEmergency = emergencyContacts.some((e) => e.phone === item.phone);

    return (
      <View style={styles.contactItem}>
        <View style={styles.contactAvatar}>
          <Text style={styles.contactInitial}>{item.name.charAt(0).toUpperCase()}</Text>
        </View>
        <View style={styles.contactInfo}>
          <View style={styles.contactNameRow}>
            <Text style={styles.contactName}>{item.name}</Text>
            {isEmergency && (
              <View style={styles.emergencyBadge}>
                <Icon name="shield-checkmark" size={12} color="#EF4444" />
              </View>
            )}
          </View>
          <Text style={styles.contactPhone}>{item.phone}</Text>
        </View>
        <View style={styles.contactActions}>
          {isAlreadyShared ? (
            <View style={styles.sharedIndicator}>
              <Icon name="checkmark-circle" size={20} color="#22C55E" />
              <Text style={styles.sharedText}>Shared</Text>
            </View>
          ) : (
            <TouchableOpacity
              style={styles.shareButton}
              onPress={() => shareWithContact(item)}
              disabled={isSending}
            >
              <Icon name="share-outline" size={18} color="#007AFF" />
              <Text style={styles.shareButtonText}>Share</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  const renderSharedContact = ({ item }: { item: SharedTrip }) => (
    <View style={styles.sharedItem}>
      <View style={styles.sharedInfo}>
        <Text style={styles.sharedName}>{item.contactName}</Text>
        <Text style={styles.sharedPhone}>{item.contactPhone}</Text>
      </View>
      <TouchableOpacity
        style={styles.stopSharingButton}
        onPress={() => stopSharing(item.id)}
      >
        <Icon name="close-circle-outline" size={22} color="#EF4444" />
      </TouchableOpacity>
    </View>
  );

  const renderEmergencyContact = ({ item }: { item: EmergencyContact }) => {
    const isAlreadyShared = sharedWith.some((s) => s.contactPhone === item.phone);

    return (
      <View style={styles.emergencyItem}>
        <View style={styles.emergencyAvatar}>
          <Icon name="shield-checkmark" size={22} color="#FFF" />
        </View>
        <View style={styles.contactInfo}>
          <Text style={styles.contactName}>{item.name}</Text>
          <Text style={styles.contactPhone}>{item.relationship}</Text>
        </View>
        {isAlreadyShared ? (
          <View style={styles.sharedIndicator}>
            <Icon name="checkmark-circle" size={20} color="#22C55E" />
          </View>
        ) : (
          <TouchableOpacity
            style={styles.quickShareButton}
            onPress={() =>
              shareWithContact({
                id: item.id,
                name: item.name,
                phone: item.phone,
                email: item.email,
                isEmergencyContact: true,
              })
            }
            disabled={isSending}
          >
            <Icon name="paper-plane-outline" size={18} color="#FFF" />
          </TouchableOpacity>
        )}
      </View>
    );
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#007AFF" />
        <Text style={styles.loadingText}>Loading contacts...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <Icon name="arrow-back" size={24} color="#1F2937" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Share Trip</Text>
        <TouchableOpacity style={styles.shareAllButton} onPress={shareViaGenericMethod}>
          <Icon name="share-outline" size={22} color="#007AFF" />
        </TouchableOpacity>
      </View>

      <FlatList
        data={filteredContacts}
        keyExtractor={(item) => item.id}
        renderItem={renderContact}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <>
            {/* Trip Info Card */}
            {ride && (
              <View style={styles.tripCard}>
                <View style={styles.tripInfo}>
                  <Icon name="location" size={18} color="#22C55E" />
                  <Text style={styles.tripAddress} numberOfLines={1}>
                    {ride.pickupAddress}
                  </Text>
                </View>
                <View style={styles.tripDivider} />
                <View style={styles.tripInfo}>
                  <Icon name="flag" size={18} color="#EF4444" />
                  <Text style={styles.tripAddress} numberOfLines={1}>
                    {ride.dropoffAddress}
                  </Text>
                </View>
              </View>
            )}

            {/* Currently Shared With */}
            {sharedWith.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Currently shared with</Text>
                <View style={styles.sharedList}>
                  {sharedWith.map((item) => (
                    <View key={item.id}>{renderSharedContact({ item })}</View>
                  ))}
                </View>
              </View>
            )}

            {/* Emergency Contacts */}
            {emergencyContacts.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Emergency Contacts</Text>
                <View style={styles.emergencyList}>
                  {emergencyContacts.map((item) => (
                    <View key={item.id}>{renderEmergencyContact({ item })}</View>
                  ))}
                </View>
              </View>
            )}

            {/* Search */}
            <View style={styles.searchSection}>
              <Text style={styles.sectionTitle}>All Contacts</Text>
              <View style={styles.searchContainer}>
                <Icon name="search-outline" size={20} color="#9CA3AF" />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search contacts..."
                  placeholderTextColor="#9CA3AF"
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                />
                {searchQuery.length > 0 && (
                  <TouchableOpacity onPress={() => setSearchQuery('')}>
                    <Icon name="close-circle" size={20} color="#9CA3AF" />
                  </TouchableOpacity>
                )}
              </View>
            </View>
          </>
        }
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            {!hasContactsPermission ? (
              <>
                <Icon name="people-outline" size={48} color="#D1D5DB" />
                <Text style={styles.emptyText}>Contacts permission required</Text>
                <Text style={styles.emptySubtext}>
                  Enable contacts access to quickly share your trip
                </Text>
                <TouchableOpacity
                  style={styles.permissionButton}
                  onPress={() => Linking.openSettings()}
                >
                  <Text style={styles.permissionButtonText}>Open Settings</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Icon name="search-outline" size={48} color="#D1D5DB" />
                <Text style={styles.emptyText}>No contacts found</Text>
                <Text style={styles.emptySubtext}>
                  Try a different search or share via other methods
                </Text>
              </>
            )}
          </View>
        }
      />

      {/* Share via other methods */}
      <View style={styles.bottomActions}>
        <TouchableOpacity
          style={styles.otherShareButton}
          onPress={shareViaGenericMethod}
          disabled={isSending}
        >
          {isSending ? (
            <ActivityIndicator color="#FFF" />
          ) : (
            <>
              <Icon name="apps-outline" size={20} color="#FFF" />
              <Text style={styles.otherShareText}>Share via other apps</Text>
            </>
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F9FAFB',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
  },
  loadingText: {
    marginTop: 12,
    fontSize: 16,
    color: '#6B7280',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  backButton: {
    padding: 4,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1F2937',
  },
  shareAllButton: {
    padding: 4,
  },
  listContent: {
    paddingBottom: 100,
  },
  tripCard: {
    backgroundColor: '#FFF',
    margin: 16,
    marginBottom: 8,
    borderRadius: 12,
    padding: 14,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  tripInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  tripAddress: {
    flex: 1,
    fontSize: 14,
    color: '#374151',
  },
  tripDivider: {
    height: 1,
    backgroundColor: '#E5E7EB',
    marginVertical: 10,
    marginLeft: 28,
  },
  section: {
    paddingHorizontal: 16,
    marginTop: 16,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#6B7280',
    marginBottom: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  sharedList: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    overflow: 'hidden',
  },
  sharedItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  sharedInfo: {
    flex: 1,
  },
  sharedName: {
    fontSize: 15,
    fontWeight: '500',
    color: '#1F2937',
  },
  sharedPhone: {
    fontSize: 13,
    color: '#6B7280',
    marginTop: 2,
  },
  stopSharingButton: {
    padding: 4,
  },
  emergencyList: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    overflow: 'hidden',
  },
  emergencyItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  emergencyAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#EF4444',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  quickShareButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#007AFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  searchSection: {
    paddingHorizontal: 16,
    marginTop: 16,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: '#1F2937',
    padding: 0,
  },
  contactItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  contactAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#E5E7EB',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  contactInitial: {
    fontSize: 18,
    fontWeight: '600',
    color: '#6B7280',
  },
  contactInfo: {
    flex: 1,
  },
  contactNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  contactName: {
    fontSize: 15,
    fontWeight: '500',
    color: '#1F2937',
  },
  emergencyBadge: {
    backgroundColor: '#FEE2E2',
    padding: 2,
    borderRadius: 4,
  },
  contactPhone: {
    fontSize: 13,
    color: '#6B7280',
    marginTop: 2,
  },
  contactActions: {
    marginLeft: 12,
  },
  shareButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EBF5FF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    gap: 4,
  },
  shareButtonText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#007AFF',
  },
  sharedIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  sharedText: {
    fontSize: 13,
    color: '#22C55E',
    fontWeight: '500',
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 48,
    paddingHorizontal: 32,
  },
  emptyText: {
    fontSize: 16,
    fontWeight: '500',
    color: '#6B7280',
    marginTop: 12,
  },
  emptySubtext: {
    fontSize: 14,
    color: '#9CA3AF',
    textAlign: 'center',
    marginTop: 4,
  },
  permissionButton: {
    backgroundColor: '#007AFF',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
    marginTop: 16,
  },
  permissionButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFF',
  },
  bottomActions: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFF',
    padding: 16,
    paddingBottom: Platform.OS === 'ios' ? 34 : 16,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
  },
  otherShareButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#007AFF',
    paddingVertical: 14,
    borderRadius: 12,
    gap: 8,
  },
  otherShareText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFF',
  },
});
