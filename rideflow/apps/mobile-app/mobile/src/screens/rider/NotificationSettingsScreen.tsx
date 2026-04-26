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
  Switch,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Ionicons';
import { useNotificationStore } from '../../store/notificationStore';
import { LoadingSpinner, Card } from '../../components';

export function NotificationSettingsScreen() {
  const navigation = useNavigation();
  const {
    preferences,
    isLoading,
    fetchPreferences,
    updatePreferences,
  } = useNotificationStore();

  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    fetchPreferences();
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchPreferences();
    setRefreshing(false);
  }, []);

  const handleToggle = async (
    category: 'push' | 'sms' | 'email',
    setting: string,
    value: boolean
  ) => {
    const update = {
      [category]: {
        ...preferences[category],
        [setting]: value,
      },
    };
    await updatePreferences(update);
  };

  if (isLoading && !preferences) {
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
        <Text style={styles.headerTitle}>Notifications</Text>
        <View style={styles.placeholder} />
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#007AFF" />
        }
      >
        {/* Push Notifications */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Icon name="notifications" size={24} color="#007AFF" />
            <Text style={styles.sectionTitle}>Push Notifications</Text>
          </View>

          <Card style={styles.settingsCard}>
            <View style={styles.settingRow}>
              <View style={styles.settingInfo}>
                <Text style={styles.settingTitle}>Enable Push Notifications</Text>
                <Text style={styles.settingDesc}>Receive notifications on your device</Text>
              </View>
              <Switch
                value={preferences.push.enabled}
                onValueChange={(value) => handleToggle('push', 'enabled', value)}
                trackColor={{ false: '#E5E7EB', true: '#BBF7D0' }}
                thumbColor={preferences.push.enabled ? '#22C55E' : '#9CA3AF'}
              />
            </View>

            {preferences.push.enabled && (
              <>
                <View style={styles.divider} />

                <View style={styles.settingRow}>
                  <View style={styles.settingInfo}>
                    <Text style={styles.settingTitle}>Ride Updates</Text>
                    <Text style={styles.settingDesc}>Driver assigned, arriving, etc.</Text>
                  </View>
                  <Switch
                    value={preferences.push.rideUpdates}
                    onValueChange={(value) => handleToggle('push', 'rideUpdates', value)}
                    trackColor={{ false: '#E5E7EB', true: '#BBF7D0' }}
                    thumbColor={preferences.push.rideUpdates ? '#22C55E' : '#9CA3AF'}
                  />
                </View>

                <View style={styles.divider} />

                <View style={styles.settingRow}>
                  <View style={styles.settingInfo}>
                    <Text style={styles.settingTitle}>Driver Arrival</Text>
                    <Text style={styles.settingDesc}>Get notified when driver arrives</Text>
                  </View>
                  <Switch
                    value={preferences.push.driverArrival}
                    onValueChange={(value) => handleToggle('push', 'driverArrival', value)}
                    trackColor={{ false: '#E5E7EB', true: '#BBF7D0' }}
                    thumbColor={preferences.push.driverArrival ? '#22C55E' : '#9CA3AF'}
                  />
                </View>

                <View style={styles.divider} />

                <View style={styles.settingRow}>
                  <View style={styles.settingInfo}>
                    <Text style={styles.settingTitle}>Promotions</Text>
                    <Text style={styles.settingDesc}>Deals, discounts, and offers</Text>
                  </View>
                  <Switch
                    value={preferences.push.promotions}
                    onValueChange={(value) => handleToggle('push', 'promotions', value)}
                    trackColor={{ false: '#E5E7EB', true: '#BBF7D0' }}
                    thumbColor={preferences.push.promotions ? '#22C55E' : '#9CA3AF'}
                  />
                </View>

                <View style={styles.divider} />

                <View style={styles.settingRow}>
                  <View style={styles.settingInfo}>
                    <Text style={styles.settingTitle}>Payment Updates</Text>
                    <Text style={styles.settingDesc}>Receipts and payment confirmations</Text>
                  </View>
                  <Switch
                    value={preferences.push.payments}
                    onValueChange={(value) => handleToggle('push', 'payments', value)}
                    trackColor={{ false: '#E5E7EB', true: '#BBF7D0' }}
                    thumbColor={preferences.push.payments ? '#22C55E' : '#9CA3AF'}
                  />
                </View>

                <View style={styles.divider} />

                <View style={styles.settingRow}>
                  <View style={styles.settingInfo}>
                    <Text style={styles.settingTitle}>Security Alerts</Text>
                    <Text style={styles.settingDesc}>Login attempts and account activity</Text>
                  </View>
                  <Switch
                    value={preferences.push.security}
                    onValueChange={(value) => handleToggle('push', 'security', value)}
                    trackColor={{ false: '#E5E7EB', true: '#BBF7D0' }}
                    thumbColor={preferences.push.security ? '#22C55E' : '#9CA3AF'}
                  />
                </View>
              </>
            )}
          </Card>
        </View>

        {/* SMS Notifications */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Icon name="chatbubble-ellipses" size={24} color="#22C55E" />
            <Text style={styles.sectionTitle}>SMS Notifications</Text>
          </View>

          <Card style={styles.settingsCard}>
            <View style={styles.settingRow}>
              <View style={styles.settingInfo}>
                <Text style={styles.settingTitle}>Enable SMS</Text>
                <Text style={styles.settingDesc}>Receive text messages</Text>
              </View>
              <Switch
                value={preferences.sms.enabled}
                onValueChange={(value) => handleToggle('sms', 'enabled', value)}
                trackColor={{ false: '#E5E7EB', true: '#BBF7D0' }}
                thumbColor={preferences.sms.enabled ? '#22C55E' : '#9CA3AF'}
              />
            </View>

            {preferences.sms.enabled && (
              <>
                <View style={styles.divider} />

                <View style={styles.settingRow}>
                  <View style={styles.settingInfo}>
                    <Text style={styles.settingTitle}>Ride Updates</Text>
                    <Text style={styles.settingDesc}>OTP codes and ride confirmations</Text>
                  </View>
                  <Switch
                    value={preferences.sms.rideUpdates}
                    onValueChange={(value) => handleToggle('sms', 'rideUpdates', value)}
                    trackColor={{ false: '#E5E7EB', true: '#BBF7D0' }}
                    thumbColor={preferences.sms.rideUpdates ? '#22C55E' : '#9CA3AF'}
                  />
                </View>

                <View style={styles.divider} />

                <View style={styles.settingRow}>
                  <View style={styles.settingInfo}>
                    <Text style={styles.settingTitle}>Security Alerts</Text>
                    <Text style={styles.settingDesc}>Verification codes and alerts</Text>
                  </View>
                  <Switch
                    value={preferences.sms.security}
                    onValueChange={(value) => handleToggle('sms', 'security', value)}
                    trackColor={{ false: '#E5E7EB', true: '#BBF7D0' }}
                    thumbColor={preferences.sms.security ? '#22C55E' : '#9CA3AF'}
                  />
                </View>
              </>
            )}
          </Card>
        </View>

        {/* Email Notifications */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Icon name="mail" size={24} color="#7C3AED" />
            <Text style={styles.sectionTitle}>Email Notifications</Text>
          </View>

          <Card style={styles.settingsCard}>
            <View style={styles.settingRow}>
              <View style={styles.settingInfo}>
                <Text style={styles.settingTitle}>Enable Email</Text>
                <Text style={styles.settingDesc}>Receive email notifications</Text>
              </View>
              <Switch
                value={preferences.email.enabled}
                onValueChange={(value) => handleToggle('email', 'enabled', value)}
                trackColor={{ false: '#E5E7EB', true: '#BBF7D0' }}
                thumbColor={preferences.email.enabled ? '#22C55E' : '#9CA3AF'}
              />
            </View>

            {preferences.email.enabled && (
              <>
                <View style={styles.divider} />

                <View style={styles.settingRow}>
                  <View style={styles.settingInfo}>
                    <Text style={styles.settingTitle}>Ride Receipts</Text>
                    <Text style={styles.settingDesc}>Email receipts after each ride</Text>
                  </View>
                  <Switch
                    value={preferences.email.receipts}
                    onValueChange={(value) => handleToggle('email', 'receipts', value)}
                    trackColor={{ false: '#E5E7EB', true: '#BBF7D0' }}
                    thumbColor={preferences.email.receipts ? '#22C55E' : '#9CA3AF'}
                  />
                </View>

                <View style={styles.divider} />

                <View style={styles.settingRow}>
                  <View style={styles.settingInfo}>
                    <Text style={styles.settingTitle}>Promotions</Text>
                    <Text style={styles.settingDesc}>Exclusive deals and offers</Text>
                  </View>
                  <Switch
                    value={preferences.email.promotions}
                    onValueChange={(value) => handleToggle('email', 'promotions', value)}
                    trackColor={{ false: '#E5E7EB', true: '#BBF7D0' }}
                    thumbColor={preferences.email.promotions ? '#22C55E' : '#9CA3AF'}
                  />
                </View>

                <View style={styles.divider} />

                <View style={styles.settingRow}>
                  <View style={styles.settingInfo}>
                    <Text style={styles.settingTitle}>Newsletter</Text>
                    <Text style={styles.settingDesc}>Product updates and news</Text>
                  </View>
                  <Switch
                    value={preferences.email.newsletter}
                    onValueChange={(value) => handleToggle('email', 'newsletter', value)}
                    trackColor={{ false: '#E5E7EB', true: '#BBF7D0' }}
                    thumbColor={preferences.email.newsletter ? '#22C55E' : '#9CA3AF'}
                  />
                </View>

                <View style={styles.divider} />

                <View style={styles.settingRow}>
                  <View style={styles.settingInfo}>
                    <Text style={styles.settingTitle}>Account Updates</Text>
                    <Text style={styles.settingDesc}>Profile and security changes</Text>
                  </View>
                  <Switch
                    value={preferences.email.accountUpdates}
                    onValueChange={(value) => handleToggle('email', 'accountUpdates', value)}
                    trackColor={{ false: '#E5E7EB', true: '#BBF7D0' }}
                    thumbColor={preferences.email.accountUpdates ? '#22C55E' : '#9CA3AF'}
                  />
                </View>
              </>
            )}
          </Card>
        </View>

        <View style={styles.bottomSpacer} />
      </ScrollView>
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
  section: {
    marginBottom: 24,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
  },
  settingsCard: {
    padding: 0,
    overflow: 'hidden',
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
  },
  settingInfo: {
    flex: 1,
    marginRight: 12,
  },
  settingTitle: {
    fontSize: 15,
    fontWeight: '500',
    color: '#1F2937',
  },
  settingDesc: {
    fontSize: 13,
    color: '#6B7280',
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: '#F3F4F6',
    marginLeft: 16,
  },
  bottomSpacer: {
    height: 100,
  },
});
