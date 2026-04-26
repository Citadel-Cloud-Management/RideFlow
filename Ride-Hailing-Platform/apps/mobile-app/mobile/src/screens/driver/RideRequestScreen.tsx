import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Vibration,
  Dimensions,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import Icon from 'react-native-vector-icons/Ionicons';
import { socketService } from '../../services/socket';

const { width } = Dimensions.get('window');
const ACCEPT_TIMEOUT = 15; // seconds

interface RideRequest {
  id: string;
  pickup: {
    lat: number;
    lng: number;
    address: string;
  };
  dropoff: {
    lat: number;
    lng: number;
    address: string;
  };
  estimatedFare: number;
  estimatedDistance: number;
  estimatedDuration: number;
  vehicleType: string;
  rider: {
    firstName: string;
    lastName: string;
    rating: number;
    totalRides: number;
  };
  paymentMethod: string;
  surgeMultiplier?: number;
}

export function RideRequestScreen({ route, navigation }: any) {
  const { rideId, ride: initialRide } = route.params || {};
  const [ride, setRide] = useState<RideRequest | null>(initialRide || null);
  const [timeLeft, setTimeLeft] = useState(ACCEPT_TIMEOUT);
  const [isAccepting, setIsAccepting] = useState(false);
  const [isDeclining, setIsDeclining] = useState(false);

  const progressAnim = useRef(new Animated.Value(1)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const slideAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Vibrate on new request
    Vibration.vibrate([0, 500, 200, 500]);

    // Slide in animation
    Animated.spring(slideAnim, {
      toValue: 1,
      useNativeDriver: true,
      tension: 50,
      friction: 8,
    }).start();

    // Pulse animation for accept button
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.05,
          duration: 500,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 500,
          useNativeDriver: true,
        }),
      ])
    );
    pulse.start();

    // Countdown timer
    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          handleDecline('timeout');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    // Progress bar animation
    Animated.timing(progressAnim, {
      toValue: 0,
      duration: ACCEPT_TIMEOUT * 1000,
      useNativeDriver: false,
    }).start();

    return () => {
      clearInterval(timer);
      pulse.stop();
    };
  }, []);

  const handleAccept = async () => {
    if (isAccepting || !ride) return;

    setIsAccepting(true);
    Vibration.vibrate(100);

    try {
      socketService.acceptRide(ride.id);
      navigation.replace('ActiveRide', { rideId: ride.id });
    } catch (error) {
      console.error('Failed to accept ride:', error);
      setIsAccepting(false);
    }
  };

  const handleDecline = (reason: string = 'declined') => {
    if (isDeclining || !ride) return;

    setIsDeclining(true);
    socketService.declineRide(ride.id, reason);
    navigation.goBack();
  };

  const formatDuration = (minutes: number) => {
    if (minutes < 60) return `${Math.round(minutes)} min`;
    const hours = Math.floor(minutes / 60);
    const mins = Math.round(minutes % 60);
    return `${hours}h ${mins}m`;
  };

  const formatDistance = (km: number) => {
    if (km < 1) return `${Math.round(km * 1000)} m`;
    return `${km.toFixed(1)} km`;
  };

  const getVehicleTypeLabel = (type: string) => {
    const types: Record<string, string> = {
      economy: 'Economy',
      comfort: 'Comfort',
      premium: 'Premium',
      xl: 'XL',
    };
    return types[type] || type;
  };

  const getPaymentIcon = (method: string) => {
    if (method === 'cash') return 'cash-outline';
    if (method === 'card') return 'card-outline';
    if (method === 'wallet') return 'wallet-outline';
    return 'card-outline';
  };

  if (!ride) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.errorContainer}>
          <Icon name="alert-circle-outline" size={48} color="#FF3B30" />
          <Text style={styles.errorText}>Ride request expired</Text>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => navigation.goBack()}
          >
            <Text style={styles.backButtonText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const mapRegion = {
    latitude: (ride.pickup.lat + ride.dropoff.lat) / 2,
    longitude: (ride.pickup.lng + ride.dropoff.lng) / 2,
    latitudeDelta: Math.abs(ride.pickup.lat - ride.dropoff.lat) * 1.5 + 0.01,
    longitudeDelta: Math.abs(ride.pickup.lng - ride.dropoff.lng) * 1.5 + 0.01,
  };

  return (
    <View style={styles.container}>
      {/* Timer Progress Bar */}
      <View style={styles.progressContainer}>
        <Animated.View
          style={[
            styles.progressBar,
            {
              width: progressAnim.interpolate({
                inputRange: [0, 1],
                outputRange: ['0%', '100%'],
              }),
              backgroundColor: progressAnim.interpolate({
                inputRange: [0, 0.3, 1],
                outputRange: ['#FF3B30', '#FF9500', '#34C759'],
              }),
            },
          ]}
        />
      </View>

      {/* Map Preview */}
      <View style={styles.mapContainer}>
        <MapView
          provider={PROVIDER_GOOGLE}
          style={styles.map}
          initialRegion={mapRegion}
          scrollEnabled={false}
          zoomEnabled={false}
          rotateEnabled={false}
        >
          <Marker
            coordinate={{ latitude: ride.pickup.lat, longitude: ride.pickup.lng }}
            title="Pickup"
          >
            <View style={styles.pickupMarker}>
              <Icon name="location" size={24} color="#34C759" />
            </View>
          </Marker>
          <Marker
            coordinate={{ latitude: ride.dropoff.lat, longitude: ride.dropoff.lng }}
            title="Dropoff"
          >
            <View style={styles.dropoffMarker}>
              <Icon name="flag" size={24} color="#FF3B30" />
            </View>
          </Marker>
          <Polyline
            coordinates={[
              { latitude: ride.pickup.lat, longitude: ride.pickup.lng },
              { latitude: ride.dropoff.lat, longitude: ride.dropoff.lng },
            ]}
            strokeColor="#007AFF"
            strokeWidth={3}
            lineDashPattern={[10, 5]}
          />
        </MapView>

        {/* Timer Overlay */}
        <View style={styles.timerOverlay}>
          <Text style={styles.timerText}>{timeLeft}s</Text>
        </View>
      </View>

      {/* Ride Details Card */}
      <Animated.View
        style={[
          styles.detailsCard,
          {
            transform: [
              {
                translateY: slideAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [300, 0],
                }),
              },
            ],
          },
        ]}
      >
        {/* Fare and Trip Info */}
        <View style={styles.fareSection}>
          <View style={styles.fareContainer}>
            <Text style={styles.fareLabel}>Estimated Fare</Text>
            <Text style={styles.fareAmount}>
              ₦{ride.estimatedFare.toLocaleString()}
            </Text>
            {ride.surgeMultiplier && ride.surgeMultiplier > 1 && (
              <View style={styles.surgeBadge}>
                <Icon name="flash" size={12} color="#FFF" />
                <Text style={styles.surgeText}>{ride.surgeMultiplier}x Surge</Text>
              </View>
            )}
          </View>
          <View style={styles.tripInfoContainer}>
            <View style={styles.tripInfo}>
              <Icon name="navigate-outline" size={16} color="#666" />
              <Text style={styles.tripInfoText}>
                {formatDistance(ride.estimatedDistance)}
              </Text>
            </View>
            <View style={styles.tripInfo}>
              <Icon name="time-outline" size={16} color="#666" />
              <Text style={styles.tripInfoText}>
                {formatDuration(ride.estimatedDuration)}
              </Text>
            </View>
          </View>
        </View>

        {/* Vehicle Type & Payment */}
        <View style={styles.metaRow}>
          <View style={styles.metaItem}>
            <Icon name="car-outline" size={20} color="#007AFF" />
            <Text style={styles.metaText}>{getVehicleTypeLabel(ride.vehicleType)}</Text>
          </View>
          <View style={styles.metaItem}>
            <Icon name={getPaymentIcon(ride.paymentMethod)} size={20} color="#34C759" />
            <Text style={styles.metaText}>
              {ride.paymentMethod.charAt(0).toUpperCase() + ride.paymentMethod.slice(1)}
            </Text>
          </View>
        </View>

        {/* Rider Info */}
        <View style={styles.riderSection}>
          <View style={styles.riderAvatar}>
            <Text style={styles.riderInitial}>
              {ride.rider.firstName.charAt(0)}
            </Text>
          </View>
          <View style={styles.riderInfo}>
            <Text style={styles.riderName}>
              {ride.rider.firstName} {ride.rider.lastName.charAt(0)}.
            </Text>
            <View style={styles.riderStats}>
              <Icon name="star" size={14} color="#FFD700" />
              <Text style={styles.riderRating}>{ride.rider.rating.toFixed(1)}</Text>
              <Text style={styles.riderRides}>• {ride.rider.totalRides} rides</Text>
            </View>
          </View>
        </View>

        {/* Locations */}
        <View style={styles.locationsSection}>
          <View style={styles.locationItem}>
            <View style={styles.locationDot}>
              <View style={styles.greenDot} />
            </View>
            <View style={styles.locationTextContainer}>
              <Text style={styles.locationLabel}>PICKUP</Text>
              <Text style={styles.locationAddress} numberOfLines={2}>
                {ride.pickup.address}
              </Text>
            </View>
          </View>
          <View style={styles.locationDivider} />
          <View style={styles.locationItem}>
            <View style={styles.locationDot}>
              <View style={styles.redDot} />
            </View>
            <View style={styles.locationTextContainer}>
              <Text style={styles.locationLabel}>DROPOFF</Text>
              <Text style={styles.locationAddress} numberOfLines={2}>
                {ride.dropoff.address}
              </Text>
            </View>
          </View>
        </View>

        {/* Action Buttons */}
        <View style={styles.buttonContainer}>
          <TouchableOpacity
            style={[styles.declineButton, isDeclining && styles.buttonDisabled]}
            onPress={() => handleDecline('declined')}
            disabled={isDeclining || isAccepting}
          >
            <Icon name="close" size={24} color="#FF3B30" />
            <Text style={styles.declineText}>Decline</Text>
          </TouchableOpacity>

          <Animated.View style={{ transform: [{ scale: pulseAnim }], flex: 2 }}>
            <TouchableOpacity
              style={[styles.acceptButton, isAccepting && styles.buttonDisabled]}
              onPress={handleAccept}
              disabled={isAccepting || isDeclining}
            >
              {isAccepting ? (
                <Text style={styles.acceptText}>Accepting...</Text>
              ) : (
                <>
                  <Icon name="checkmark" size={24} color="#FFF" />
                  <Text style={styles.acceptText}>Accept Ride</Text>
                </>
              )}
            </TouchableOpacity>
          </Animated.View>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  progressContainer: {
    height: 4,
    backgroundColor: '#E0E0E0',
  },
  progressBar: {
    height: '100%',
  },
  mapContainer: {
    height: '35%',
    position: 'relative',
  },
  map: {
    flex: 1,
  },
  pickupMarker: {
    backgroundColor: '#FFF',
    padding: 4,
    borderRadius: 20,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.2,
        shadowRadius: 4,
      },
      android: {
        elevation: 4,
      },
    }),
  },
  dropoffMarker: {
    backgroundColor: '#FFF',
    padding: 4,
    borderRadius: 20,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.2,
        shadowRadius: 4,
      },
      android: {
        elevation: 4,
      },
    }),
  },
  timerOverlay: {
    position: 'absolute',
    top: 16,
    right: 16,
    backgroundColor: 'rgba(0,0,0,0.7)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  timerText: {
    color: '#FFF',
    fontSize: 18,
    fontWeight: 'bold',
  },
  detailsCard: {
    flex: 1,
    backgroundColor: '#FFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    marginTop: -24,
    paddingHorizontal: 20,
    paddingTop: 24,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: -4 },
        shadowOpacity: 0.1,
        shadowRadius: 8,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  fareSection: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  fareContainer: {
    alignItems: 'flex-start',
  },
  fareLabel: {
    fontSize: 12,
    color: '#666',
    marginBottom: 4,
  },
  fareAmount: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#1A1A1A',
  },
  surgeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FF9500',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    marginTop: 4,
  },
  surgeText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 4,
  },
  tripInfoContainer: {
    alignItems: 'flex-end',
  },
  tripInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  tripInfoText: {
    fontSize: 14,
    color: '#666',
    marginLeft: 4,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    backgroundColor: '#F8F9FA',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  metaText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#333',
    marginLeft: 6,
  },
  riderSection: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
    marginBottom: 16,
  },
  riderAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#007AFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  riderInitial: {
    color: '#FFF',
    fontSize: 20,
    fontWeight: 'bold',
  },
  riderInfo: {
    marginLeft: 12,
  },
  riderName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1A1A1A',
  },
  riderStats: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  riderRating: {
    fontSize: 14,
    color: '#333',
    marginLeft: 4,
  },
  riderRides: {
    fontSize: 14,
    color: '#666',
    marginLeft: 8,
  },
  locationsSection: {
    marginBottom: 20,
  },
  locationItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  locationDot: {
    width: 24,
    height: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  greenDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#34C759',
  },
  redDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#FF3B30',
  },
  locationDivider: {
    width: 2,
    height: 20,
    backgroundColor: '#E0E0E0',
    marginLeft: 11,
    marginVertical: 4,
  },
  locationTextContainer: {
    flex: 1,
    marginLeft: 8,
  },
  locationLabel: {
    fontSize: 10,
    color: '#999',
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  locationAddress: {
    fontSize: 14,
    color: '#333',
    marginTop: 2,
  },
  buttonContainer: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 'auto',
    paddingBottom: Platform.OS === 'ios' ? 20 : 24,
  },
  declineButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFF',
    borderWidth: 2,
    borderColor: '#FF3B30',
    paddingVertical: 16,
    borderRadius: 14,
    gap: 8,
  },
  declineText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FF3B30',
  },
  acceptButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#34C759',
    paddingVertical: 16,
    borderRadius: 14,
    gap: 8,
  },
  acceptText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFF',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  errorText: {
    fontSize: 18,
    color: '#666',
    marginTop: 16,
    marginBottom: 24,
  },
  backButton: {
    backgroundColor: '#007AFF',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  backButtonText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '600',
  },
});
