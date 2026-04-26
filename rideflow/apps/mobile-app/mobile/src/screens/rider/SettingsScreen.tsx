import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  Alert,
  Linking,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuthStore } from '../../store/authStore';
import { api } from '../../services/api';

interface SettingsState {
  notifications: {
    pushEnabled: boolean;
    rideUpdates: boolean;
    promotions: boolean;
    news: boolean;
  };
  privacy: {
    shareLocation: boolean;
    shareRideHistory: boolean;
  };
  preferences: {
    language: string;
    currency: string;
    distanceUnit: 'km' | 'miles';
  };
}

const LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Spanish' },
  { code: 'fr', name: 'French' },
  { code: 'pt', name: 'Portuguese' },
];

const CURRENCIES = [
  { code: 'NGN', symbol: '₦', name: 'Nigerian Naira' },
  { code: 'USD', symbol: '$', name: 'US Dollar' },
  { code: 'EUR', symbol: '€', name: 'Euro' },
  { code: 'GBP', symbol: '£', name: 'British Pound' },
];

export function SettingsScreen({ navigation }: any) {
  const { logout } = useAuthStore();
  const [settings, setSettings] = useState<SettingsState>({
    notifications: {
      pushEnabled: true,
      rideUpdates: true,
      promotions: false,
      news: false,
    },
    privacy: {
      shareLocation: true,
      shareRideHistory: false,
    },
    preferences: {
      language: 'en',
      currency: 'NGN',
      distanceUnit: 'km',
    },
  });

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      const storedSettings = await AsyncStorage.getItem('userSettings');
      if (storedSettings) {
        setSettings(JSON.parse(storedSettings));
      }
    } catch (error) {
      console.error('Failed to load settings:', error);
    }
  };

  const saveSettings = async (newSettings: SettingsState) => {
    try {
      await AsyncStorage.setItem('userSettings', JSON.stringify(newSettings));
      setSettings(newSettings);
    } catch (error) {
      console.error('Failed to save settings:', error);
    }
  };

  const updateNotificationSetting = (key: keyof SettingsState['notifications'], value: boolean) => {
    const newSettings = {
      ...settings,
      notifications: { ...settings.notifications, [key]: value },
    };
    saveSettings(newSettings);
  };

  const updatePrivacySetting = (key: keyof SettingsState['privacy'], value: boolean) => {
    const newSettings = {
      ...settings,
      privacy: { ...settings.privacy, [key]: value },
    };
    saveSettings(newSettings);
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

  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete Account',
      'Are you sure you want to delete your account? This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            Alert.alert(
              'Confirm Deletion',
              'Please type "DELETE" to confirm account deletion',
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Confirm',
                  style: 'destructive',
                  onPress: async () => {
                    try {
                      await api.delete('/users/account');
                      await logout();
                      navigation.reset({
                        index: 0,
                        routes: [{ name: 'Auth' }],
                      });
                    } catch (error) {
                      Alert.alert('Error', 'Failed to delete account');
                    }
                  },
                },
              ]
            );
          },
        },
      ]
    );
  };

  const openAppSettings = () => {
    if (Platform.OS === 'ios') {
      Linking.openURL('app-settings:');
    } else {
      Linking.openSettings();
    }
  };

  const renderSettingItem = (
    icon: string,
    title: string,
    value?: string,
    onPress?: () => void,
    showArrow: boolean = true
  ) => (
    <TouchableOpacity
      style={styles.settingItem}
      onPress={onPress}
      disabled={!onPress}
      activeOpacity={onPress ? 0.7 : 1}
    >
      <View style={styles.settingLeft}>
        <Icon name={icon} size={22} color="#007AFF" />
        <Text style={styles.settingTitle}>{title}</Text>
      </View>
      <View style={styles.settingRight}>
        {value && <Text style={styles.settingValue}>{value}</Text>}
        {showArrow && onPress && (
          <Icon name="chevron-forward" size={20} color="#999" />
        )}
      </View>
    </TouchableOpacity>
  );

  const renderToggleItem = (
    icon: string,
    title: string,
    value: boolean,
    onValueChange: (value: boolean) => void,
    disabled?: boolean
  ) => (
    <View style={styles.settingItem}>
      <View style={styles.settingLeft}>
        <Icon name={icon} size={22} color="#007AFF" />
        <Text style={styles.settingTitle}>{title}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        trackColor={{ false: '#E0E0E0', true: '#34C759' }}
        thumbColor="#FFF"
      />
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Icon name="arrow-back" size={24} color="#333" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Settings</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
        {/* Notifications */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Notifications</Text>

          {renderToggleItem(
            'notifications-outline',
            'Push Notifications',
            settings.notifications.pushEnabled,
            (value) => updateNotificationSetting('pushEnabled', value)
          )}

          {renderToggleItem(
            'car-outline',
            'Ride Updates',
            settings.notifications.rideUpdates,
            (value) => updateNotificationSetting('rideUpdates', value),
            !settings.notifications.pushEnabled
          )}

          {renderToggleItem(
            'pricetag-outline',
            'Promotions & Offers',
            settings.notifications.promotions,
            (value) => updateNotificationSetting('promotions', value),
            !settings.notifications.pushEnabled
          )}

          {renderToggleItem(
            'newspaper-outline',
            'News & Updates',
            settings.notifications.news,
            (value) => updateNotificationSetting('news', value),
            !settings.notifications.pushEnabled
          )}
        </View>

        {/* Privacy */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Privacy</Text>

          {renderToggleItem(
            'location-outline',
            'Share Live Location',
            settings.privacy.shareLocation,
            (value) => updatePrivacySetting('shareLocation', value)
          )}

          {renderToggleItem(
            'time-outline',
            'Share Ride History',
            settings.privacy.shareRideHistory,
            (value) => updatePrivacySetting('shareRideHistory', value)
          )}
        </View>

        {/* Preferences */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Preferences</Text>

          {renderSettingItem(
            'language-outline',
            'Language',
            LANGUAGES.find((l) => l.code === settings.preferences.language)?.name,
            () => {
              Alert.alert(
                'Select Language',
                undefined,
                LANGUAGES.map((lang) => ({
                  text: lang.name,
                  onPress: () => {
                    saveSettings({
                      ...settings,
                      preferences: { ...settings.preferences, language: lang.code },
                    });
                  },
                }))
              );
            }
          )}

          {renderSettingItem(
            'cash-outline',
            'Currency',
            CURRENCIES.find((c) => c.code === settings.preferences.currency)?.name,
            () => {
              Alert.alert(
                'Select Currency',
                undefined,
                CURRENCIES.map((curr) => ({
                  text: `${curr.symbol} ${curr.name}`,
                  onPress: () => {
                    saveSettings({
                      ...settings,
                      preferences: { ...settings.preferences, currency: curr.code },
                    });
                  },
                }))
              );
            }
          )}

          {renderSettingItem(
            'speedometer-outline',
            'Distance Unit',
            settings.preferences.distanceUnit === 'km' ? 'Kilometers' : 'Miles',
            () => {
              saveSettings({
                ...settings,
                preferences: {
                  ...settings.preferences,
                  distanceUnit: settings.preferences.distanceUnit === 'km' ? 'miles' : 'km',
                },
              });
            }
          )}
        </View>

        {/* Support */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Support</Text>

          {renderSettingItem(
            'help-circle-outline',
            'Help Center',
            undefined,
            () => navigation.navigate('HelpCenter')
          )}

          {renderSettingItem(
            'chatbubble-outline',
            'Contact Support',
            undefined,
            () => Linking.openURL('mailto:support@rideflow.app')
          )}

          {renderSettingItem(
            'document-text-outline',
            'Terms of Service',
            undefined,
            () => Linking.openURL('https://rideflow.app/terms')
          )}

          {renderSettingItem(
            'shield-outline',
            'Privacy Policy',
            undefined,
            () => Linking.openURL('https://rideflow.app/privacy')
          )}
        </View>

        {/* App Info */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>App</Text>

          {renderSettingItem(
            'settings-outline',
            'App Permissions',
            undefined,
            openAppSettings
          )}

          {renderSettingItem(
            'information-circle-outline',
            'Version',
            '1.0.0 (Build 1)',
            undefined,
            false
          )}
        </View>

        {/* Account Actions */}
        <View style={styles.section}>
          <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
            <Icon name="log-out-outline" size={22} color="#FF3B30" />
            <Text style={styles.logoutText}>Log Out</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={styles.deleteAccountButton}
          onPress={handleDeleteAccount}
        >
          <Text style={styles.deleteAccountText}>Delete Account</Text>
        </TouchableOpacity>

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
  section: {
    backgroundColor: '#FFF',
    marginTop: 12,
    paddingHorizontal: 16,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#666',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    paddingVertical: 12,
  },
  settingItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  settingLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  settingTitle: {
    fontSize: 16,
    color: '#1A1A1A',
    marginLeft: 12,
  },
  settingRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  settingValue: {
    fontSize: 14,
    color: '#666',
    marginRight: 8,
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
  deleteAccountButton: {
    alignItems: 'center',
    paddingVertical: 16,
    marginTop: 24,
  },
  deleteAccountText: {
    fontSize: 14,
    color: '#999',
    textDecorationLine: 'underline',
  },
  bottomPadding: {
    height: 40,
  },
});
