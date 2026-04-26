import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  RefreshControl,
  StatusBar,
  Platform,
  Alert,
  TextInput,
  Modal,
  Linking,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Ionicons';
import { useSafetyStore, EmergencyContact } from '../../store/safetyStore';
import { useLocation } from '../../hooks/useLocation';
import { LoadingSpinner, Card } from '../../components';

export function SafetyScreen() {
  const navigation = useNavigation();
  const {
    emergencyContacts,
    safetyScore,
    isLoading,
    error,
    fetchEmergencyContacts,
    addEmergencyContact,
    removeEmergencyContact,
    fetchSafetyScore,
    triggerSOS,
    clearError,
  } = useSafetyStore();

  const { location, getCurrentLocation } = useLocation();

  const [refreshing, setRefreshing] = useState(false);
  const [showAddContact, setShowAddContact] = useState(false);
  const [newContact, setNewContact] = useState({
    name: '',
    phone: '',
    relationship: '',
    isPrimary: false,
    notifyOnSOS: true,
    notifyOnTripStart: false,
  });

  useEffect(() => {
    fetchEmergencyContacts();
    fetchSafetyScore();
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([fetchEmergencyContacts(), fetchSafetyScore()]);
    setRefreshing(false);
  }, []);

  const handleSOSPress = async () => {
    Alert.alert(
      'Emergency SOS',
      'This will alert emergency services and your emergency contacts. Continue?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Send SOS',
          style: 'destructive',
          onPress: async () => {
            try {
              const currentLocation = await getCurrentLocation();
              if (currentLocation) {
                await triggerSOS({
                  lat: currentLocation.latitude,
                  lng: currentLocation.longitude,
                });
                Alert.alert(
                  'SOS Sent',
                  'Emergency alert has been sent. Help is on the way.',
                  [{ text: 'OK' }]
                );
              } else {
                Alert.alert('Error', 'Could not get your location. Please try again.');
              }
            } catch (error) {
              Alert.alert('Error', 'Failed to send SOS. Please call emergency services directly.');
            }
          },
        },
      ]
    );
  };

  const handleAddContact = async () => {
    if (!newContact.name || !newContact.phone) {
      Alert.alert('Error', 'Please enter name and phone number');
      return;
    }

    try {
      await addEmergencyContact(newContact);
      setShowAddContact(false);
      setNewContact({
        name: '',
        phone: '',
        relationship: '',
        isPrimary: false,
        notifyOnSOS: true,
        notifyOnTripStart: false,
      });
      Alert.alert('Success', 'Emergency contact added');
    } catch (error) {
      Alert.alert('Error', 'Failed to add contact');
    }
  };

  const handleRemoveContact = (contactId: string, contactName: string) => {
    Alert.alert(
      'Remove Contact',
      `Remove ${contactName} from emergency contacts?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => removeEmergencyContact(contactId),
        },
      ]
    );
  };

  const handleCall911 = () => {
    Linking.openURL('tel:911');
  };

  if (isLoading && emergencyContacts.length === 0) {
    return <LoadingSpinner fullScreen />;
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFF" />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <Icon name="arrow-back" size={24} color="#1F2937" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Safety</Text>
        <View style={styles.placeholder} />
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#EF4444" />
        }
      >
        {/* SOS Button */}
        <TouchableOpacity style={styles.sosButton} onPress={handleSOSPress} activeOpacity={0.8}>
          <View style={styles.sosIconContainer}>
            <Icon name="warning" size={40} color="#FFF" />
          </View>
          <Text style={styles.sosText}>Emergency SOS</Text>
          <Text style={styles.sosSubtext}>Press and hold in an emergency</Text>
        </TouchableOpacity>

        {/* Quick Actions */}
        <View style={styles.quickActions}>
          <TouchableOpacity style={styles.quickAction} onPress={handleCall911}>
            <View style={[styles.quickActionIcon, { backgroundColor: '#FEE2E2' }]}>
              <Icon name="call" size={24} color="#EF4444" />
            </View>
            <Text style={styles.quickActionText}>Call 911</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.quickAction}
            onPress={() => navigation.navigate('TripSharing' as never)}
          >
            <View style={[styles.quickActionIcon, { backgroundColor: '#DBEAFE' }]}>
              <Icon name="share-social" size={24} color="#2563EB" />
            </View>
            <Text style={styles.quickActionText}>Share Trip</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.quickAction}
            onPress={() => navigation.navigate('ReportIncident' as never)}
          >
            <View style={[styles.quickActionIcon, { backgroundColor: '#FEF3C7' }]}>
              <Icon name="flag" size={24} color="#D97706" />
            </View>
            <Text style={styles.quickActionText}>Report</Text>
          </TouchableOpacity>
        </View>

        {/* Safety Score */}
        {safetyScore && (
          <Card style={styles.scoreCard}>
            <View style={styles.scoreHeader}>
              <Icon name="shield-checkmark" size={32} color="#22C55E" />
              <View style={styles.scoreInfo}>
                <Text style={styles.scoreTitle}>Your Safety Score</Text>
                <Text style={styles.scoreValue}>{safetyScore.score}/100</Text>
              </View>
            </View>
            <View style={styles.scoreBar}>
              <View style={[styles.scoreFill, { width: `${safetyScore.score}%` }]} />
            </View>
          </Card>
        )}

        {/* Emergency Contacts */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Emergency Contacts</Text>
            <TouchableOpacity onPress={() => setShowAddContact(true)}>
              <Icon name="add-circle" size={28} color="#007AFF" />
            </TouchableOpacity>
          </View>

          {emergencyContacts.length > 0 ? (
            emergencyContacts.map((contact) => (
              <View key={contact.id} style={styles.contactCard}>
                <View style={styles.contactAvatar}>
                  <Text style={styles.contactInitial}>
                    {contact.name.charAt(0).toUpperCase()}
                  </Text>
                </View>
                <View style={styles.contactInfo}>
                  <Text style={styles.contactName}>{contact.name}</Text>
                  <Text style={styles.contactPhone}>{contact.phone}</Text>
                  {contact.relationship && (
                    <Text style={styles.contactRelation}>{contact.relationship}</Text>
                  )}
                </View>
                <View style={styles.contactActions}>
                  <TouchableOpacity
                    style={styles.contactAction}
                    onPress={() => Linking.openURL(`tel:${contact.phone}`)}
                  >
                    <Icon name="call" size={20} color="#22C55E" />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.contactAction}
                    onPress={() => handleRemoveContact(contact.id, contact.name)}
                  >
                    <Icon name="trash-outline" size={20} color="#EF4444" />
                  </TouchableOpacity>
                </View>
              </View>
            ))
          ) : (
            <View style={styles.emptyContacts}>
              <Icon name="people-outline" size={48} color="#D1D5DB" />
              <Text style={styles.emptyText}>No emergency contacts added</Text>
              <TouchableOpacity
                style={styles.addButton}
                onPress={() => setShowAddContact(true)}
              >
                <Text style={styles.addButtonText}>Add Contact</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Safety Tips */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Safety Tips</Text>

          <Card style={styles.tipCard}>
            <Icon name="location" size={24} color="#007AFF" />
            <View style={styles.tipContent}>
              <Text style={styles.tipTitle}>Share your trip</Text>
              <Text style={styles.tipText}>
                Let friends and family track your ride in real-time
              </Text>
            </View>
          </Card>

          <Card style={styles.tipCard}>
            <Icon name="checkmark-circle" size={24} color="#22C55E" />
            <View style={styles.tipContent}>
              <Text style={styles.tipTitle}>Verify your driver</Text>
              <Text style={styles.tipText}>
                Check the driver's name, photo, and license plate before getting in
              </Text>
            </View>
          </Card>

          <Card style={styles.tipCard}>
            <Icon name="navigate" size={24} color="#7C3AED" />
            <View style={styles.tipContent}>
              <Text style={styles.tipTitle}>Follow the route</Text>
              <Text style={styles.tipText}>
                Monitor your trip and speak up if the driver takes a wrong turn
              </Text>
            </View>
          </Card>
        </View>

        <View style={styles.bottomSpacer} />
      </ScrollView>

      {/* Add Contact Modal */}
      <Modal
        visible={showAddContact}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowAddContact(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Emergency Contact</Text>
              <TouchableOpacity onPress={() => setShowAddContact(false)}>
                <Icon name="close" size={24} color="#6B7280" />
              </TouchableOpacity>
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Name *</Text>
              <TextInput
                style={styles.input}
                placeholder="Contact name"
                value={newContact.name}
                onChangeText={(text) => setNewContact({ ...newContact, name: text })}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Phone Number *</Text>
              <TextInput
                style={styles.input}
                placeholder="+1 234 567 8900"
                value={newContact.phone}
                onChangeText={(text) => setNewContact({ ...newContact, phone: text })}
                keyboardType="phone-pad"
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Relationship</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g., Spouse, Parent, Friend"
                value={newContact.relationship}
                onChangeText={(text) => setNewContact({ ...newContact, relationship: text })}
              />
            </View>

            <View style={styles.toggleRow}>
              <Text style={styles.toggleLabel}>Notify on SOS</Text>
              <TouchableOpacity
                style={[
                  styles.toggle,
                  newContact.notifyOnSOS && styles.toggleActive,
                ]}
                onPress={() => setNewContact({ ...newContact, notifyOnSOS: !newContact.notifyOnSOS })}
              >
                <View style={[
                  styles.toggleThumb,
                  newContact.notifyOnSOS && styles.toggleThumbActive,
                ]} />
              </TouchableOpacity>
            </View>

            <View style={styles.toggleRow}>
              <Text style={styles.toggleLabel}>Notify on trip start</Text>
              <TouchableOpacity
                style={[
                  styles.toggle,
                  newContact.notifyOnTripStart && styles.toggleActive,
                ]}
                onPress={() => setNewContact({ ...newContact, notifyOnTripStart: !newContact.notifyOnTripStart })}
              >
                <View style={[
                  styles.toggleThumb,
                  newContact.notifyOnTripStart && styles.toggleThumbActive,
                ]} />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.saveButton}
              onPress={handleAddContact}
            >
              <Text style={styles.saveButtonText}>Add Contact</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F9FAFB',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Platform.OS === 'ios' ? 60 : 20,
    paddingBottom: 16,
    paddingHorizontal: 16,
    backgroundColor: '#FFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  backButton: {
    padding: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1F2937',
  },
  placeholder: {
    width: 40,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
  },
  sosButton: {
    backgroundColor: '#EF4444',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    marginBottom: 20,
    shadowColor: '#EF4444',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  sosIconContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  sosText: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#FFF',
  },
  sosSubtext: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.8)',
    marginTop: 4,
  },
  quickActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  quickAction: {
    flex: 1,
    alignItems: 'center',
    marginHorizontal: 4,
  },
  quickActionIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  quickActionText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#374151',
  },
  scoreCard: {
    marginBottom: 20,
  },
  scoreHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  scoreInfo: {
    marginLeft: 12,
  },
  scoreTitle: {
    fontSize: 14,
    color: '#6B7280',
  },
  scoreValue: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#22C55E',
  },
  scoreBar: {
    height: 8,
    backgroundColor: '#E5E7EB',
    borderRadius: 4,
    overflow: 'hidden',
  },
  scoreFill: {
    height: 8,
    backgroundColor: '#22C55E',
    borderRadius: 4,
  },
  section: {
    marginBottom: 24,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1F2937',
  },
  contactCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    padding: 16,
    borderRadius: 12,
    marginBottom: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  contactAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#DBEAFE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  contactInitial: {
    fontSize: 20,
    fontWeight: '600',
    color: '#2563EB',
  },
  contactInfo: {
    flex: 1,
    marginLeft: 12,
  },
  contactName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
  },
  contactPhone: {
    fontSize: 14,
    color: '#6B7280',
    marginTop: 2,
  },
  contactRelation: {
    fontSize: 12,
    color: '#9CA3AF',
    marginTop: 2,
  },
  contactActions: {
    flexDirection: 'row',
    gap: 8,
  },
  contactAction: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyContacts: {
    alignItems: 'center',
    paddingVertical: 32,
    backgroundColor: '#FFF',
    borderRadius: 12,
  },
  emptyText: {
    fontSize: 14,
    color: '#6B7280',
    marginTop: 12,
    marginBottom: 16,
  },
  addButton: {
    backgroundColor: '#007AFF',
    paddingVertical: 10,
    paddingHorizontal: 24,
    borderRadius: 8,
  },
  addButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFF',
  },
  tipCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  tipContent: {
    flex: 1,
    marginLeft: 12,
  },
  tipTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1F2937',
  },
  tipText: {
    fontSize: 13,
    color: '#6B7280',
    marginTop: 2,
  },
  bottomSpacer: {
    height: 100,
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
    paddingBottom: Platform.OS === 'ios' ? 40 : 20,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1F2937',
  },
  inputGroup: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: '#374151',
    marginBottom: 8,
  },
  input: {
    backgroundColor: '#F3F4F6',
    borderRadius: 12,
    padding: 14,
    fontSize: 16,
    color: '#1F2937',
  },
  toggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  toggleLabel: {
    fontSize: 14,
    color: '#374151',
  },
  toggle: {
    width: 50,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#E5E7EB',
    padding: 2,
  },
  toggleActive: {
    backgroundColor: '#22C55E',
  },
  toggleThumb: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#FFF',
  },
  toggleThumbActive: {
    marginLeft: 22,
  },
  saveButton: {
    backgroundColor: '#007AFF',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  saveButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFF',
  },
});
