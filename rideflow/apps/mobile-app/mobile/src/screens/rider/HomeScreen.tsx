import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  RefreshControl,
  Dimensions,
  StatusBar,
  Platform,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Icon from 'react-native-vector-icons/Ionicons';
import { RiderStackParamList } from '../../navigation/RiderNavigator';
import { useAuthStore } from '../../store/authStore';
import { useRideStore } from '../../store/rideStore';
import { useLocation } from '../../hooks/useLocation';
import { api } from '../../services/api';
import { Card, Avatar, PromoCard, RideCard, QuickAction, LoadingSpinner } from '../../components';
import { getGreeting, formatCurrency, formatDate, formatTime } from '../../utils/format';
import { SavedPlace, RideSummary, PromoCode } from '../../types';

const { width } = Dimensions.get('window');

type NavigationProp = NativeStackNavigationProp<RiderStackParamList>;

interface RecentRide {
  id: string;
  date: string;
  time: string;
  pickup: string;
  dropoff: string;
  fare: number;
  status: 'completed' | 'cancelled' | 'in_progress';
  driverName?: string;
  vehicleType: string;
}

interface ActivePromo {
  id: string;
  title: string;
  description: string;
  code: string;
  discount: string;
  backgroundColor: string;
}

export function HomeScreen() {
  const navigation = useNavigation<NavigationProp>();
  const { user } = useAuthStore();
  const { currentRide } = useRideStore();
  const { location, getCurrentLocation, loading: locationLoading } = useLocation();

  const [refreshing, setRefreshing] = useState(false);
  const [savedPlaces, setSavedPlaces] = useState<SavedPlace[]>([]);
  const [recentRides, setRecentRides] = useState<RecentRide[]>([]);
  const [activePromos, setActivePromos] = useState<ActivePromo[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [currentAddress, setCurrentAddress] = useState<string>('Getting location...');

  const fetchHomeData = useCallback(async () => {
    try {
      const [placesRes, ridesRes, promosRes] = await Promise.all([
        api.get('/users/saved-places').catch(() => ({ data: { data: [] } })),
        api.get('/rides/history?limit=3').catch(() => ({ data: { data: [] } })),
        api.get('/promos/active').catch(() => ({ data: { data: [] } })),
      ]);

      setSavedPlaces(placesRes.data.data || []);

      // Transform rides data
      const rides = (ridesRes.data.data || []).map((ride: any) => ({
        id: ride.id,
        date: formatDate(ride.createdAt),
        time: formatTime(ride.createdAt),
        pickup: ride.pickupAddress,
        dropoff: ride.dropoffAddress,
        fare: ride.actualFare || ride.estimatedFare,
        status: ride.status,
        driverName: ride.driver ? `${ride.driver.firstName} ${ride.driver.lastName}` : undefined,
        vehicleType: ride.vehicleType,
      }));
      setRecentRides(rides);

      // Transform promos
      const promos = (promosRes.data.data || []).map((promo: any, index: number) => ({
        id: promo.id,
        title: promo.name || 'Special Offer',
        description: promo.description || 'Limited time offer',
        code: promo.code,
        discount: promo.type === 'percentage' ? `${promo.value}%` : formatCurrency(promo.value),
        backgroundColor: ['#1A1A2E', '#16213E', '#0F3460', '#533483'][index % 4],
      }));
      setActivePromos(promos);
    } catch (error) {
      console.error('Error fetching home data:', error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const fetchCurrentAddress = useCallback(async () => {
    try {
      const loc = await getCurrentLocation();
      if (loc) {
        // Reverse geocoding
        const response = await api.get(`/geocode/reverse?lat=${loc.latitude}&lng=${loc.longitude}`).catch(() => null);
        if (response?.data?.address) {
          setCurrentAddress(response.data.address);
        } else {
          setCurrentAddress('Current Location');
        }
      }
    } catch (error) {
      setCurrentAddress('Location unavailable');
    }
  }, [getCurrentLocation]);

  useEffect(() => {
    fetchHomeData();
    fetchCurrentAddress();
  }, [fetchHomeData, fetchCurrentAddress]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([fetchHomeData(), fetchCurrentAddress()]);
    setRefreshing(false);
  }, [fetchHomeData, fetchCurrentAddress]);

  const handleSearchPress = () => {
    navigation.navigate('BookRide', {});
  };

  const handleSavedPlacePress = (place: SavedPlace) => {
    navigation.navigate('BookRide', {
      destination: { lat: place.location.latitude, lng: place.location.longitude },
      destinationAddress: place.address,
    });
  };

  const handleRidePress = (rideId: string) => {
    navigation.navigate('RideHistory', { rideId });
  };

  const handleViewAllRides = () => {
    navigation.navigate('RideHistory', {});
  };

  // If there's an active ride, show tracking prompt
  const renderActiveRideCard = () => {
    if (!currentRide || ['completed', 'cancelled'].includes(currentRide.status)) {
      return null;
    }

    return (
      <TouchableOpacity
        style={styles.activeRideCard}
        onPress={() => navigation.navigate('RideTracking', { rideId: currentRide.id })}
        activeOpacity={0.9}
      >
        <View style={styles.activeRideContent}>
          <View style={styles.activeRideIcon}>
            <Icon name="car" size={24} color="#FFF" />
          </View>
          <View style={styles.activeRideInfo}>
            <Text style={styles.activeRideTitle}>Ride in progress</Text>
            <Text style={styles.activeRideSubtitle} numberOfLines={1}>
              To: {currentRide.dropoffAddress}
            </Text>
          </View>
          <Icon name="chevron-forward" size={24} color="#FFF" />
        </View>
        <View style={styles.activeRideProgress}>
          <View style={[styles.progressBar, { width: '60%' }]} />
        </View>
      </TouchableOpacity>
    );
  };

  const greeting = getGreeting();
  const firstName = user?.firstName || 'there';

  if (isLoading) {
    return <LoadingSpinner fullScreen />;
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFF" />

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
          <TouchableOpacity
            style={styles.notificationButton}
            onPress={() => {/* Navigate to notifications */}}
          >
            <Icon name="notifications-outline" size={24} color="#1F2937" />
            <View style={styles.notificationBadge} />
          </TouchableOpacity>
        </View>

        {/* Active Ride Card */}
        {renderActiveRideCard()}

        {/* Search Bar */}
        <TouchableOpacity style={styles.searchContainer} onPress={handleSearchPress} activeOpacity={0.8}>
          <View style={styles.searchBar}>
            <Icon name="search" size={20} color="#9CA3AF" />
            <Text style={styles.searchPlaceholder}>Where to?</Text>
          </View>
          <TouchableOpacity style={styles.scheduleButton}>
            <Icon name="time-outline" size={18} color="#374151" />
            <Text style={styles.scheduleText}>Now</Text>
            <Icon name="chevron-down" size={14} color="#374151" />
          </TouchableOpacity>
        </TouchableOpacity>

        {/* Current Location */}
        <View style={styles.locationRow}>
          <Icon name="locate" size={18} color="#007AFF" />
          <Text style={styles.locationText} numberOfLines={1}>
            {locationLoading ? 'Getting location...' : currentAddress}
          </Text>
        </View>

        {/* Quick Actions - Saved Places */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Saved places</Text>
            <TouchableOpacity onPress={() => {/* Navigate to saved places */}}>
              <Text style={styles.seeAllText}>See all</Text>
            </TouchableOpacity>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.quickActionsContainer}
          >
            {/* Default Home & Work */}
            <QuickAction
              icon="home"
              label="Home"
              onPress={() => {
                const home = savedPlaces.find(p => p.type === 'home');
                if (home) handleSavedPlacePress(home);
              }}
            />
            <QuickAction
              icon="briefcase"
              label="Work"
              onPress={() => {
                const work = savedPlaces.find(p => p.type === 'work');
                if (work) handleSavedPlacePress(work);
              }}
            />
            {/* Custom saved places */}
            {savedPlaces
              .filter(p => p.type === 'custom')
              .slice(0, 2)
              .map(place => (
                <QuickAction
                  key={place.id}
                  icon="star"
                  label={place.name}
                  onPress={() => handleSavedPlacePress(place)}
                />
              ))}
            <QuickAction
              icon="add"
              label="Add"
              variant="outlined"
              onPress={() => {/* Navigate to add saved place */}}
            />
          </ScrollView>
        </View>

        {/* Active Promotions */}
        {activePromos.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Promotions</Text>
              <TouchableOpacity onPress={() => {/* Navigate to promos */}}>
                <Text style={styles.seeAllText}>See all</Text>
              </TouchableOpacity>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.promosContainer}
              pagingEnabled
              snapToInterval={width - 48}
              decelerationRate="fast"
            >
              {activePromos.map(promo => (
                <View key={promo.id} style={styles.promoWrapper}>
                  <PromoCard
                    title={promo.title}
                    description={promo.description}
                    code={promo.code}
                    discount={promo.discount}
                    backgroundColor={promo.backgroundColor}
                    onPress={() => {/* Copy or apply promo */}}
                  />
                </View>
              ))}
            </ScrollView>
          </View>
        )}

        {/* Ride Services */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Go anywhere</Text>
          <View style={styles.servicesGrid}>
            <TouchableOpacity style={styles.serviceCard} onPress={handleSearchPress}>
              <View style={[styles.serviceIcon, { backgroundColor: '#FEF3C7' }]}>
                <Icon name="car-sport" size={28} color="#D97706" />
              </View>
              <Text style={styles.serviceLabel}>Ride</Text>
              <Text style={styles.serviceSubLabel}>Get a ride now</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.serviceCard} onPress={() => {/* Schedule ride */}}>
              <View style={[styles.serviceIcon, { backgroundColor: '#DBEAFE' }]}>
                <Icon name="calendar" size={28} color="#2563EB" />
              </View>
              <Text style={styles.serviceLabel}>Schedule</Text>
              <Text style={styles.serviceSubLabel}>Book for later</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.serviceCard} onPress={() => {/* Package delivery */}}>
              <View style={[styles.serviceIcon, { backgroundColor: '#D1FAE5' }]}>
                <Icon name="cube" size={28} color="#059669" />
              </View>
              <Text style={styles.serviceLabel}>Package</Text>
              <Text style={styles.serviceSubLabel}>Send items</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.serviceCard} onPress={() => {/* Rental */}}>
              <View style={[styles.serviceIcon, { backgroundColor: '#EDE9FE' }]}>
                <Icon name="time" size={28} color="#7C3AED" />
              </View>
              <Text style={styles.serviceLabel}>Hourly</Text>
              <Text style={styles.serviceSubLabel}>Rent by hour</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Recent Rides */}
        {recentRides.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Recent rides</Text>
              <TouchableOpacity onPress={handleViewAllRides}>
                <Text style={styles.seeAllText}>View all</Text>
              </TouchableOpacity>
            </View>
            {recentRides.map(ride => (
              <RideCard
                key={ride.id}
                id={ride.id}
                date={ride.date}
                time={ride.time}
                pickup={ride.pickup}
                dropoff={ride.dropoff}
                fare={formatCurrency(ride.fare)}
                status={ride.status}
                driverName={ride.driverName}
                vehicleType={ride.vehicleType}
                onPress={() => handleRidePress(ride.id)}
              />
            ))}
          </View>
        )}

        {/* Suggestions / Tips */}
        <Card style={styles.tipCard}>
          <View style={styles.tipContent}>
            <Icon name="shield-checkmark" size={32} color="#22C55E" />
            <View style={styles.tipText}>
              <Text style={styles.tipTitle}>Safety first</Text>
              <Text style={styles.tipDescription}>
                Share your trip with friends and family for added safety
              </Text>
            </View>
          </View>
        </Card>

        {/* Bottom spacing */}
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
  notificationButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFF',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  notificationBadge: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EF4444',
  },
  activeRideCard: {
    backgroundColor: '#007AFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
  },
  activeRideContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  activeRideIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  activeRideInfo: {
    flex: 1,
  },
  activeRideTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFF',
  },
  activeRideSubtitle: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.8)',
    marginTop: 2,
  },
  activeRideProgress: {
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 2,
    marginTop: 12,
  },
  progressBar: {
    height: 4,
    backgroundColor: '#FFF',
    borderRadius: 2,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 12,
    padding: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 3,
  },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 10,
  },
  searchPlaceholder: {
    fontSize: 16,
    color: '#9CA3AF',
  },
  scheduleButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3F4F6',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    gap: 4,
  },
  scheduleText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#374151',
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    marginBottom: 8,
    paddingHorizontal: 4,
    gap: 8,
  },
  locationText: {
    flex: 1,
    fontSize: 13,
    color: '#6B7280',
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
  },
  seeAllText: {
    fontSize: 14,
    color: '#007AFF',
    fontWeight: '500',
  },
  quickActionsContainer: {
    flexDirection: 'row',
    gap: 12,
    paddingRight: 16,
  },
  promosContainer: {
    paddingRight: 16,
  },
  promoWrapper: {
    width: width - 48,
    marginRight: 12,
  },
  servicesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 4,
  },
  serviceCard: {
    width: (width - 44) / 2,
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  serviceIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  serviceLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
  },
  serviceSubLabel: {
    fontSize: 12,
    color: '#9CA3AF',
    marginTop: 2,
  },
  tipCard: {
    marginTop: 24,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  tipContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  tipText: {
    flex: 1,
  },
  tipTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#166534',
  },
  tipDescription: {
    fontSize: 13,
    color: '#15803D',
    marginTop: 4,
  },
  bottomSpacer: {
    height: 100,
  },
});
