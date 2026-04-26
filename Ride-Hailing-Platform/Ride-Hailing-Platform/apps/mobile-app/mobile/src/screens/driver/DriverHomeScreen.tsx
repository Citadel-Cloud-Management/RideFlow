import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  RefreshControl,
  Switch,
  Animated,
  Dimensions,
  StatusBar,
  Platform,
  Alert,
  Vibration,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Icon from 'react-native-vector-icons/Ionicons';
import { DriverStackParamList } from '../../navigation/DriverNavigator';
import { useAuthStore } from '../../store/authStore';
import { useLocation } from '../../hooks/useLocation';
import { socketService } from '../../services/socket';
import { api } from '../../services/api';
import { Card, Avatar, StatCard, LoadingSpinner, Badge } from '../../components';
import { formatCurrency, formatDuration, getGreeting } from '../../utils/format';

const { width } = Dimensions.get('window');

type NavigationProp = NativeStackNavigationProp<DriverStackParamList>;

interface DriverStats {
  todayEarnings: number;
  todayTrips: number;
  todayHours: number;
  weeklyEarnings: number;
  weeklyTrips: number;
  rating: number;
  acceptanceRate: number;
  cancellationRate: number;
}

interface RideRequest {
  id: string;
  pickup: { lat: number; lng: number; address: string };
  dropoff: { lat: number; lng: number; address: string };
  estimatedFare: number;
  estimatedDistance: number;
  estimatedDuration: number;
  riderName: string;
  riderRating: number;
  vehicleType: string;
  expiresAt: number;
}

interface GoalProgress {
  target: number;
  current: number;
  type: 'earnings' | 'trips';
  label: string;
}

export function DriverHomeScreen() {
  const navigation = useNavigation<NavigationProp>();
  const { user } = useAuthStore();
  const { location, getCurrentLocation, watchLocation, stopWatching, loading: locationLoading } = useLocation();

  const [isOnline, setIsOnline] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [stats, setStats] = useState<DriverStats>({
    todayEarnings: 0,
    todayTrips: 0,
    todayHours: 0,
    weeklyEarnings: 0,
    weeklyTrips: 0,
    rating: 0,
    acceptanceRate: 0,
    cancellationRate: 0,
  });
  const [pendingRequest, setPendingRequest] = useState<RideRequest | null>(null);
  const [requestTimeLeft, setRequestTimeLeft] = useState(0);
  const [dailyGoal, setDailyGoal] = useState<GoalProgress>({
    target: 15000,
    current: 0,
    type: 'earnings',
    label: 'Daily goal',
  });
  const [heatmapAreas, setHeatmapAreas] = useState<Array<{ name: string; level: 'high' | 'medium' | 'low' }>>([]);

  const pulseAnim = useRef(new Animated.Value(1)).current;
  const requestTimerRef = useRef<NodeJS.Timeout | null>(null);
  const onlineTimerRef = useRef<NodeJS.Timeout | null>(null);
  const [onlineSeconds, setOnlineSeconds] = useState(0);

  // Fetch driver stats
  const fetchStats = useCallback(async () => {
    try {
      const [statsRes, goalRes, heatmapRes] = await Promise.all([
        api.get('/drivers/stats').catch(() => ({ data: { data: null } })),
        api.get('/drivers/daily-goal').catch(() => ({ data: { data: null } })),
        api.get('/drivers/demand-heatmap').catch(() => ({ data: { data: [] } })),
      ]);

      if (statsRes.data.data) {
        setStats(statsRes.data.data);
      }

      if (goalRes.data.data) {
        setDailyGoal(goalRes.data.data);
      }

      if (heatmapRes.data.data) {
        setHeatmapAreas(heatmapRes.data.data);
      }
    } catch (error) {
      console.error('Error fetching driver stats:', error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Socket event handlers
  useEffect(() => {
    const handleRideRequest = (request: RideRequest) => {
      setPendingRequest(request);
      setRequestTimeLeft(30); // 30 seconds to accept
      Vibration.vibrate([0, 500, 200, 500]); // Vibration pattern

      // Start countdown
      requestTimerRef.current = setInterval(() => {
        setRequestTimeLeft(prev => {
          if (prev <= 1) {
            clearInterval(requestTimerRef.current!);
            setPendingRequest(null);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    };

    const handleRequestCancelled = () => {
      if (requestTimerRef.current) {
        clearInterval(requestTimerRef.current);
      }
      setPendingRequest(null);
      setRequestTimeLeft(0);
    };

    socketService.on('ride:request', handleRideRequest);
    socketService.on('ride:request:cancelled', handleRequestCancelled);

    return () => {
      socketService.off('ride:request', handleRideRequest);
      socketService.off('ride:request:cancelled', handleRequestCancelled);
      if (requestTimerRef.current) {
        clearInterval(requestTimerRef.current);
      }
    };
  }, []);

  // Online status animation
  useEffect(() => {
    if (isOnline) {
      const pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.2,
            duration: 1000,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 1000,
            useNativeDriver: true,
          }),
        ])
      );
      pulse.start();

      // Start online time tracking
      onlineTimerRef.current = setInterval(() => {
        setOnlineSeconds(prev => prev + 1);
      }, 1000);

      return () => {
        pulse.stop();
        if (onlineTimerRef.current) {
          clearInterval(onlineTimerRef.current);
        }
      };
    } else {
      pulseAnim.setValue(1);
      if (onlineTimerRef.current) {
        clearInterval(onlineTimerRef.current);
      }
    }
  }, [isOnline, pulseAnim]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchStats();
    setRefreshing(false);
  }, [fetchStats]);

  const toggleOnline = async (value: boolean) => {
    if (value) {
      // Going online
      const loc = await getCurrentLocation();
      if (!loc) {
        Alert.alert(
          'Location Required',
          'Please enable location services to go online.',
          [{ text: 'OK' }]
        );
        return;
      }

      try {
        await api.post('/drivers/status', { status: 'online' });
        socketService.goOnline();
        watchLocation();
        setIsOnline(true);
        setOnlineSeconds(0);
      } catch (error) {
        Alert.alert('Error', 'Failed to go online. Please try again.');
      }
    } else {
      // Going offline
      try {
        await api.post('/drivers/status', { status: 'offline' });
        socketService.goOffline();
        stopWatching();
        setIsOnline(false);
      } catch (error) {
        Alert.alert('Error', 'Failed to go offline. Please try again.');
      }
    }
  };

  const handleAcceptRide = async () => {
    if (!pendingRequest) return;

    try {
      await api.post(`/rides/${pendingRequest.id}/accept`);
      if (requestTimerRef.current) {
        clearInterval(requestTimerRef.current);
      }
      setPendingRequest(null);
      navigation.navigate('ActiveRide', { rideId: pendingRequest.id });
    } catch (error) {
      Alert.alert('Error', 'Failed to accept ride. It may have been taken by another driver.');
      setPendingRequest(null);
    }
  };

  const handleDeclineRide = async () => {
    if (!pendingRequest) return;

    try {
      await api.post(`/rides/${pendingRequest.id}/decline`);
    } catch (error) {
      // Silent fail
    }

    if (requestTimerRef.current) {
      clearInterval(requestTimerRef.current);
    }
    setPendingRequest(null);
    setRequestTimeLeft(0);
  };

  const formatOnlineTime = (seconds: number): string => {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    if (hours > 0) {
      return `${hours}h ${minutes}m`;
    }
    return `${minutes}m`;
  };

  const goalProgress = (dailyGoal.current / dailyGoal.target) * 100;
  const greeting = getGreeting();
  const firstName = user?.firstName || 'Driver';

  if (isLoading) {
    return <LoadingSpinner fullScreen />;
  }

  // Render incoming ride request modal
  const renderRideRequest = () => {
    if (!pendingRequest) return null;

    return (
      <View style={styles.requestOverlay}>
        <View style={styles.requestCard}>
          <View style={styles.requestTimer}>
            <Text style={styles.requestTimerText}>{requestTimeLeft}s</Text>
          </View>

          <Text style={styles.requestTitle}>New Ride Request</Text>

          <View style={styles.requestFare}>
            <Text style={styles.requestFareAmount}>
              {formatCurrency(pendingRequest.estimatedFare)}
            </Text>
            <Text style={styles.requestFareLabel}>Estimated fare</Text>
          </View>

          <View style={styles.requestDetails}>
            <View style={styles.requestDetailRow}>
              <Icon name="location" size={18} color="#22C55E" />
              <Text style={styles.requestDetailText} numberOfLines={1}>
                {pendingRequest.pickup.address}
              </Text>
            </View>
            <View style={styles.requestDetailDivider} />
            <View style={styles.requestDetailRow}>
              <Icon name="flag" size={18} color="#EF4444" />
              <Text style={styles.requestDetailText} numberOfLines={1}>
                {pendingRequest.dropoff.address}
              </Text>
            </View>
          </View>

          <View style={styles.requestMeta}>
            <View style={styles.requestMetaItem}>
              <Icon name="speedometer-outline" size={16} color="#6B7280" />
              <Text style={styles.requestMetaText}>
                {(pendingRequest.estimatedDistance / 1000).toFixed(1)} km
              </Text>
            </View>
            <View style={styles.requestMetaItem}>
              <Icon name="time-outline" size={16} color="#6B7280" />
              <Text style={styles.requestMetaText}>
                {formatDuration(pendingRequest.estimatedDuration)}
              </Text>
            </View>
            <View style={styles.requestMetaItem}>
              <Icon name="person-outline" size={16} color="#6B7280" />
              <Text style={styles.requestMetaText}>
                {pendingRequest.riderRating.toFixed(1)} rating
              </Text>
            </View>
          </View>

          <View style={styles.requestActions}>
            <TouchableOpacity
              style={styles.declineButton}
              onPress={handleDeclineRide}
            >
              <Icon name="close" size={24} color="#EF4444" />
              <Text style={styles.declineButtonText}>Decline</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.acceptButton}
              onPress={handleAcceptRide}
            >
              <Icon name="checkmark" size={24} color="#FFF" />
              <Text style={styles.acceptButtonText}>Accept</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#F9FAFB" />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#007AFF" />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text style={styles.greeting}>{greeting},</Text>
            <Text style={styles.userName}>{firstName}</Text>
          </View>
          <View style={styles.headerRight}>
            <View style={styles.ratingBadge}>
              <Icon name="star" size={14} color="#F59E0B" />
              <Text style={styles.ratingText}>{stats.rating.toFixed(1)}</Text>
            </View>
            <Avatar
              name={`${user?.firstName || ''} ${user?.lastName || ''}`}
              uri={user?.profilePhotoUrl}
              size={44}
            />
          </View>
        </View>

        {/* Online Toggle Card */}
        <Card style={[styles.onlineCard, isOnline && styles.onlineCardActive]}>
          <View style={styles.onlineContent}>
            <Animated.View
              style={[
                styles.onlineIndicator,
                isOnline && styles.onlineIndicatorActive,
                { transform: [{ scale: isOnline ? pulseAnim : 1 }] },
              ]}
            >
              <Icon
                name={isOnline ? 'radio-button-on' : 'radio-button-off'}
                size={32}
                color={isOnline ? '#22C55E' : '#9CA3AF'}
              />
            </Animated.View>
            <View style={styles.onlineInfo}>
              <Text style={[styles.onlineStatus, isOnline && styles.onlineStatusActive]}>
                {isOnline ? 'You are online' : 'You are offline'}
              </Text>
              <Text style={styles.onlineSubtext}>
                {isOnline
                  ? `Online for ${formatOnlineTime(onlineSeconds)}`
                  : 'Go online to receive ride requests'}
              </Text>
            </View>
            <Switch
              value={isOnline}
              onValueChange={toggleOnline}
              trackColor={{ false: '#E5E7EB', true: '#BBF7D0' }}
              thumbColor={isOnline ? '#22C55E' : '#FFF'}
              style={styles.onlineSwitch}
            />
          </View>
          {isOnline && location && (
            <View style={styles.locationInfo}>
              <Icon name="locate" size={14} color="#6B7280" />
              <Text style={styles.locationText}>
                {locationLoading ? 'Updating location...' : 'Location tracking active'}
              </Text>
            </View>
          )}
        </Card>

        {/* Daily Goal Progress */}
        <Card style={styles.goalCard}>
          <View style={styles.goalHeader}>
            <Text style={styles.goalTitle}>{dailyGoal.label}</Text>
            <Text style={styles.goalAmount}>
              {formatCurrency(dailyGoal.current)} / {formatCurrency(dailyGoal.target)}
            </Text>
          </View>
          <View style={styles.goalProgressBar}>
            <View style={[styles.goalProgressFill, { width: `${Math.min(goalProgress, 100)}%` }]} />
          </View>
          <Text style={styles.goalPercentage}>{goalProgress.toFixed(0)}% achieved</Text>
        </Card>

        {/* Today's Stats */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Today's performance</Text>
          <View style={styles.statsGrid}>
            <StatCard
              icon="wallet"
              iconColor="#22C55E"
              iconBgColor="#DCFCE7"
              value={formatCurrency(stats.todayEarnings)}
              label="Earnings"
            />
            <StatCard
              icon="car"
              iconColor="#3B82F6"
              iconBgColor="#DBEAFE"
              value={stats.todayTrips.toString()}
              label="Trips"
            />
            <StatCard
              icon="time"
              iconColor="#8B5CF6"
              iconBgColor="#EDE9FE"
              value={`${stats.todayHours.toFixed(1)}h`}
              label="Online hours"
            />
            <StatCard
              icon="checkmark-circle"
              iconColor="#F59E0B"
              iconBgColor="#FEF3C7"
              value={`${stats.acceptanceRate}%`}
              label="Acceptance"
            />
          </View>
        </View>

        {/* Demand Heatmap */}
        {heatmapAreas.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Demand in your area</Text>
              <TouchableOpacity>
                <Text style={styles.seeAllText}>View map</Text>
              </TouchableOpacity>
            </View>
            <Card style={styles.heatmapCard}>
              {heatmapAreas.slice(0, 4).map((area, index) => (
                <View key={index} style={styles.heatmapRow}>
                  <View style={styles.heatmapInfo}>
                    <Icon name="location" size={18} color="#6B7280" />
                    <Text style={styles.heatmapName}>{area.name}</Text>
                  </View>
                  <Badge
                    label={area.level === 'high' ? 'High' : area.level === 'medium' ? 'Medium' : 'Low'}
                    variant={area.level === 'high' ? 'success' : area.level === 'medium' ? 'warning' : 'info'}
                    size="small"
                  />
                </View>
              ))}
            </Card>
          </View>
        )}

        {/* Weekly Summary */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>This week</Text>
          <Card style={styles.weeklyCard}>
            <View style={styles.weeklyRow}>
              <View style={styles.weeklyItem}>
                <Text style={styles.weeklyValue}>{formatCurrency(stats.weeklyEarnings)}</Text>
                <Text style={styles.weeklyLabel}>Total earnings</Text>
              </View>
              <View style={styles.weeklyDivider} />
              <View style={styles.weeklyItem}>
                <Text style={styles.weeklyValue}>{stats.weeklyTrips}</Text>
                <Text style={styles.weeklyLabel}>Total trips</Text>
              </View>
            </View>
          </Card>
        </View>

        {/* Quick Tips */}
        <Card style={styles.tipCard}>
          <View style={styles.tipContent}>
            <View style={styles.tipIcon}>
              <Icon name="bulb" size={24} color="#F59E0B" />
            </View>
            <View style={styles.tipText}>
              <Text style={styles.tipTitle}>Pro tip</Text>
              <Text style={styles.tipDescription}>
                High demand areas are marked on the map. Head there for more ride requests!
              </Text>
            </View>
          </View>
        </Card>

        {/* Earnings Preview */}
        <TouchableOpacity
          style={styles.earningsPreview}
          onPress={() => navigation.navigate('DriverTabs')}
          activeOpacity={0.8}
        >
          <View style={styles.earningsPreviewContent}>
            <Icon name="trending-up" size={24} color="#22C55E" />
            <View style={styles.earningsPreviewText}>
              <Text style={styles.earningsPreviewTitle}>View detailed earnings</Text>
              <Text style={styles.earningsPreviewSubtitle}>
                Track your daily, weekly, and monthly earnings
              </Text>
            </View>
            <Icon name="chevron-forward" size={20} color="#9CA3AF" />
          </View>
        </TouchableOpacity>

        {/* Bottom spacing */}
        <View style={styles.bottomSpacer} />
      </ScrollView>

      {/* Ride Request Modal */}
      {renderRideRequest()}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F9FAFB',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingTop: Platform.OS === 'ios' ? 60 : 24,
    paddingHorizontal: 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  headerLeft: {
    flex: 1,
  },
  greeting: {
    fontSize: 16,
    color: '#6B7280',
  },
  userName: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#1F2937',
    marginTop: 2,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  ratingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 12,
    gap: 4,
  },
  ratingText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#D97706',
  },
  onlineCard: {
    marginBottom: 16,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  onlineCardActive: {
    borderColor: '#22C55E',
    backgroundColor: '#F0FDF4',
  },
  onlineContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  onlineIndicator: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  onlineIndicatorActive: {
    backgroundColor: '#DCFCE7',
  },
  onlineInfo: {
    flex: 1,
  },
  onlineStatus: {
    fontSize: 18,
    fontWeight: '600',
    color: '#6B7280',
  },
  onlineStatusActive: {
    color: '#166534',
  },
  onlineSubtext: {
    fontSize: 13,
    color: '#9CA3AF',
    marginTop: 2,
  },
  onlineSwitch: {
    transform: [{ scaleX: 1.2 }, { scaleY: 1.2 }],
  },
  locationInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    gap: 6,
  },
  locationText: {
    fontSize: 12,
    color: '#6B7280',
  },
  goalCard: {
    marginBottom: 16,
    backgroundColor: '#1F2937',
  },
  goalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  goalTitle: {
    fontSize: 14,
    color: '#9CA3AF',
  },
  goalAmount: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFF',
  },
  goalProgressBar: {
    height: 8,
    backgroundColor: '#374151',
    borderRadius: 4,
    overflow: 'hidden',
  },
  goalProgressFill: {
    height: '100%',
    backgroundColor: '#22C55E',
    borderRadius: 4,
  },
  goalPercentage: {
    fontSize: 12,
    color: '#9CA3AF',
    marginTop: 8,
    textAlign: 'right',
  },
  section: {
    marginTop: 24,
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
    marginBottom: 12,
  },
  seeAllText: {
    fontSize: 14,
    color: '#007AFF',
    fontWeight: '500',
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  heatmapCard: {
    gap: 12,
  },
  heatmapRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heatmapInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  heatmapName: {
    fontSize: 14,
    color: '#374151',
  },
  weeklyCard: {
    backgroundColor: '#FFF',
  },
  weeklyRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  weeklyItem: {
    flex: 1,
    alignItems: 'center',
  },
  weeklyDivider: {
    width: 1,
    height: 40,
    backgroundColor: '#E5E7EB',
  },
  weeklyValue: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#1F2937',
  },
  weeklyLabel: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 4,
  },
  tipCard: {
    marginTop: 24,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  tipContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  tipIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FEF3C7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  tipText: {
    flex: 1,
  },
  tipTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#92400E',
  },
  tipDescription: {
    fontSize: 12,
    color: '#B45309',
    marginTop: 2,
  },
  earningsPreview: {
    marginTop: 24,
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  earningsPreviewContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  earningsPreviewText: {
    flex: 1,
  },
  earningsPreviewTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
  },
  earningsPreviewSubtitle: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
  },
  bottomSpacer: {
    height: 100,
  },

  // Ride Request Modal
  requestOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  requestCard: {
    backgroundColor: '#FFF',
    borderRadius: 24,
    padding: 24,
    width: '100%',
    maxWidth: 400,
  },
  requestTimer: {
    position: 'absolute',
    top: -20,
    alignSelf: 'center',
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#007AFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  requestTimerText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FFF',
  },
  requestTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#1F2937',
    textAlign: 'center',
    marginTop: 16,
    marginBottom: 16,
  },
  requestFare: {
    alignItems: 'center',
    marginBottom: 20,
  },
  requestFareAmount: {
    fontSize: 36,
    fontWeight: 'bold',
    color: '#22C55E',
  },
  requestFareLabel: {
    fontSize: 14,
    color: '#6B7280',
    marginTop: 4,
  },
  requestDetails: {
    backgroundColor: '#F9FAFB',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  requestDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  requestDetailDivider: {
    width: 2,
    height: 24,
    backgroundColor: '#E5E7EB',
    marginLeft: 9,
    marginVertical: 4,
  },
  requestDetailText: {
    flex: 1,
    fontSize: 14,
    color: '#374151',
  },
  requestMeta: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 24,
  },
  requestMetaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  requestMetaText: {
    fontSize: 13,
    color: '#6B7280',
  },
  requestActions: {
    flexDirection: 'row',
    gap: 12,
  },
  declineButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEF2F2',
    paddingVertical: 16,
    borderRadius: 12,
    gap: 8,
  },
  declineButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#EF4444',
  },
  acceptButton: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#22C55E',
    paddingVertical: 16,
    borderRadius: 12,
    gap: 8,
  },
  acceptButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFF',
  },
});
