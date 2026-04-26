import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import { api } from '../../services/api';

interface Settings {
  notifications: {
    rideRequests: boolean;
    promotions: boolean;
    earnings: boolean;
    reminders: boolean;
  };
  preferences: {
    autoAcceptRides: boolean;
    preferredVehicleTypes: string[];
    maxDistance: number;
    soundEnabled: boolean;
    vibrationEnabled: boolean;
  };
  privacy: {
    shareLocation: boolean;
    shareStatistics: boolean;
  };
}

export function DriverSettingsScreen({ navigation }: any) {
  const [settings, setSettings] = useState<Settings>({
    notifications: {
      rideRequests: true,
      promotions: true,
      earnings: true,
      reminders: true,
    },
    preferences: {
      autoAcceptRides: false,
      preferredVehicleTypes: ['comfort'],
      maxDistance: 10,
      soundEnabled: true,
      vibrationEnabled: true,
    },
    privacy: {
      shareLocation: true,
      shareStatistics: false,
    },
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      setIsLoading(true);
      const response = await api.get('/drivers/settings');
      if (response.data) {
        setSettings(response.data);
      }
    } catch (error) {
      console.error('Failed to load settings:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const updateSetting = async (category: string, key: string, value: boolean) => {
    const newSettings = {
      ...settings,
      [category]: {
        ...settings[category as keyof Settings],
        [key]: value,
      },
    };

    setSettings(newSettings as Settings);

    try {
      await api.patch('/drivers/settings', { [category]: { [key]: value } });
    } catch (error) {
      console.error('Failed to update setting:', error);
      // Revert on error
      setSettings(settings);
      Alert.alert('Error', 'Failed to update setting');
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

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Icon name="arrow-back" size={24} color="#333" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Settings</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
        {/* Notifications */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Icon name="notifications-outline" size={22} color="#007AFF" />
            <Text style={styles.sectionTitle}>Notifications</Text>
          </View>

          <View style={styles.settingItem}>
            <View style={styles.settingInfo}>
              <Text style={styles.settingLabel}>Ride Requests</Text>
              <Text style={styles.settingDescription}>Get notified about new ride requests</Text>
            </View>
            <Switch
              value={settings.notifications.rideRequests}
              onValueChange={(value) => updateSetting('notifications', 'rideRequests', value)}
              trackColor={{ false: '#E0E0E0', true: '#34C759' }}
            />
          </View>

          <View style={styles.settingItem}>
            <View style={styles.settingInfo}>
              <Text style={styles.settingLabel}>Promotions</Text>
              <Text style={styles.settingDescription}>Receive promotional offers and bonuses</Text>
            </View>
            <Switch
              value={settings.notifications.promotions}
              onValueChange={(value) => updateSetting('notifications', 'promotions', value)}
              trackColor={{ false: '#E0E0E0', true: '#34C759' }}
            />
          </View>

          <View style={styles.settingItem}>
            <View style={styles.settingInfo}>
              <Text style={styles.settingLabel}>Earnings Updates</Text>
              <Text style={styles.settingDescription}>Get updates about your earnings</Text>
            </View>
            <Switch
              value={settings.notifications.earnings}
              onValueChange={(value) => updateSetting('notifications', 'earnings', value)}
              trackColor={{ false: '#E0E0E0', true: '#34C759' }}
            />
          </View>

          <View style={styles.settingItem}>
            <View style={styles.settingInfo}>
              <Text style={styles.settingLabel}>Reminders</Text>
              <Text style={styles.settingDescription}>Document expiry and other reminders</Text>
            </View>
            <Switch
              value={settings.notifications.reminders}
              onValueChange={(value) => updateSetting('notifications', 'reminders', value)}
              trackColor={{ false: '#E0E0E0', true: '#34C759' }}
            />
          </View>
        </View>

        {/* Preferences */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Icon name="options-outline" size={22} color="#007AFF" />
            <Text style={styles.sectionTitle}>Preferences</Text>
          </View>

          <View style={styles.settingItem}>
            <View style={styles.settingInfo}>
              <Text style={styles.settingLabel}>Sound</Text>
              <Text style={styles.settingDescription}>Play sounds for notifications</Text>
            </View>
            <Switch
              value={settings.preferences.soundEnabled}
              onValueChange={(value) => updateSetting('preferences', 'soundEnabled', value)}
              trackColor={{ false: '#E0E0E0', true: '#34C759' }}
            />
          </View>

          <View style={styles.settingItem}>
            <View style={styles.settingInfo}>
              <Text style={styles.settingLabel}>Vibration</Text>
              <Text style={styles.settingDescription}>Vibrate for notifications</Text>
            </View>
            <Switch
              value={settings.preferences.vibrationEnabled}
              onValueChange={(value) => updateSetting('preferences', 'vibrationEnabled', value)}
              trackColor={{ false: '#E0E0E0', true: '#34C759' }}
            />
          </View>

          <View style={styles.settingItem}>
            <View style={styles.settingInfo}>
              <Text style={styles.settingLabel}>Auto-accept Rides</Text>
              <Text style={styles.settingDescription}>Automatically accept nearby ride requests</Text>
            </View>
            <Switch
              value={settings.preferences.autoAcceptRides}
              onValueChange={(value) => updateSetting('preferences', 'autoAcceptRides', value)}
              trackColor={{ false: '#E0E0E0', true: '#34C759' }}
            />
          </View>
        </View>

        {/* Privacy */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Icon name="shield-outline" size={22} color="#007AFF" />
            <Text style={styles.sectionTitle}>Privacy</Text>
          </View>

          <View style={styles.settingItem}>
            <View style={styles.settingInfo}>
              <Text style={styles.settingLabel}>Share Location</Text>
              <Text style={styles.settingDescription}>Allow location tracking while online</Text>
            </View>
            <Switch
              value={settings.privacy.shareLocation}
              onValueChange={(value) => updateSetting('privacy', 'shareLocation', value)}
              trackColor={{ false: '#E0E0E0', true: '#34C759' }}
            />
          </View>

          <View style={styles.settingItem}>
            <View style={styles.settingInfo}>
              <Text style={styles.settingLabel}>Share Statistics</Text>
              <Text style={styles.settingDescription}>Help improve our service with usage data</Text>
            </View>
            <Switch
              value={settings.privacy.shareStatistics}
              onValueChange={(value) => updateSetting('privacy', 'shareStatistics', value)}
              trackColor={{ false: '#E0E0E0', true: '#34C759' }}
            />
          </View>
        </View>

        {/* Account Actions */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Icon name="person-outline" size={22} color="#007AFF" />
            <Text style={styles.sectionTitle}>Account</Text>
          </View>

          <TouchableOpacity style={styles.linkItem}>
            <Text style={styles.linkText}>Change Password</Text>
            <Icon name="chevron-forward" size={20} color="#999" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.linkItem}>
            <Text style={styles.linkText}>Update Phone Number</Text>
            <Icon name="chevron-forward" size={20} color="#999" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.linkItem}>
            <Text style={styles.linkText}>Payment Methods</Text>
            <Icon name="chevron-forward" size={20} color="#999" />
          </TouchableOpacity>

          <TouchableOpacity style={[styles.linkItem, styles.dangerLink]}>
            <Text style={styles.dangerText}>Delete Account</Text>
            <Icon name="chevron-forward" size={20} color="#FF3B30" />
          </TouchableOpacity>
        </View>

        {/* App Info */}
        <View style={styles.appInfo}>
          <Text style={styles.appVersion}>RideFlow Driver v1.0.0</Text>
          <TouchableOpacity>
            <Text style={styles.termsLink}>Terms of Service</Text>
          </TouchableOpacity>
          <TouchableOpacity>
            <Text style={styles.termsLink}>Privacy Policy</Text>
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
  scrollView: {
    flex: 1,
  },
  section: {
    backgroundColor: '#FFF',
    marginTop: 16,
    marginHorizontal: 16,
    borderRadius: 16,
    padding: 16,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    gap: 8,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1A1A1A',
  },
  settingItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  settingInfo: {
    flex: 1,
  },
  settingLabel: {
    fontSize: 15,
    color: '#1A1A1A',
  },
  settingDescription: {
    fontSize: 12,
    color: '#666',
    marginTop: 2,
  },
  linkItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  linkText: {
    fontSize: 15,
    color: '#1A1A1A',
  },
  dangerLink: {
    borderBottomWidth: 0,
  },
  dangerText: {
    fontSize: 15,
    color: '#FF3B30',
  },
  appInfo: {
    alignItems: 'center',
    paddingVertical: 24,
    gap: 8,
  },
  appVersion: {
    fontSize: 13,
    color: '#999',
  },
  termsLink: {
    fontSize: 13,
    color: '#007AFF',
  },
  bottomPadding: {
    height: 40,
  },
});
