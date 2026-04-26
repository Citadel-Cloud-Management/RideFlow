import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Linking,
  Alert,
  Platform,
  Animated,
  Dimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import Geolocation from 'react-native-geolocation-service';
import Icon from 'react-native-vector-icons/Ionicons';
import { socketService } from '../../services/socket';
import { useRideStore } from '../../store/rideStore';
import { api } from '../../services/api';

const { width, height } = Dimensions.get('window');

// Haversine distance formula helper functions
const deg2rad = (deg: number): number => deg * (Math.PI / 180);

const getDistanceFromLatLonInKm = (
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number => {
  const R = 6371; // Earth's radius in km
  const dLat = deg2rad(lat2 - lat1);
  const dLon = deg2rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(deg2rad(lat1)) *
      Math.cos(deg2rad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

// Calculate ETA based on distance (simple estimation)
const calculateETA = (
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number }
): number => {
  const distanceKm = getDistanceFromLatLonInKm(
    origin.lat,
    origin.lng,
    destination.lat,
    destination.lng
  );
  // Average urban driving speed: 30 km/h (accounts for traffic, stops)
  const averageSpeedKmh = 30;
  const etaMinutes = Math.ceil((distanceKm / averageSpeedKmh) * 60);
  // Return at least 1 minute if there's any distance
  return distanceKm > 0.1 ? Math.max(1, etaMinutes) : 0;
};

type RideStatus = 'accepted' | 'arriving' | 'arrived' | 'in_progress' | 'completed';

interface RideDetails {
  id: string;
  status: RideStatus;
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
  actualFare?: number;
  estimatedDuration: number;
  estimatedDistance: number;
  rider: {
    id: string;
    firstName: string;
    lastName: string;
    phone: string;
    rating: number;
    profilePhoto?: string;
  };
  paymentMethod: string;
  startedAt?: string;
  completedAt?: string;
}

interface DriverLocation {
  lat: number;
  lng: number;
  heading?: number;
}

export function ActiveRideScreen({ route, navigation }: any) {
  const { rideId } = route.params || {};
  const [ride, setRide] = useState<RideDetails | null>(null);
  const [driverLocation, setDriverLocation] = useState<DriverLocation | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [eta, setEta] = useState<number | null>(null);
  const [tripDuration, setTripDuration] = useState(0);

  const mapRef = useRef<MapView>(null);
  const locationWatchId = useRef<number | null>(null);
  const slideAnim = useRef(new Animated.Value(0)).current;
  const tripTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Load ride details
  useEffect(() => {
    loadRideDetails();
    startLocationTracking();

    Animated.spring(slideAnim, {
      toValue: 1,
      useNativeDriver: true,
      tension: 50,
      friction: 8,
    }).start();

    return () => {
      stopLocationTracking();
      if (tripTimerRef.current) {
        clearInterval(tripTimerRef.current);
      }
    };
  }, [rideId]);

  // Trip duration timer
  useEffect(() => {
    if (ride?.status === 'in_progress' && ride.startedAt) {
      tripTimerRef.current = setInterval(() => {
        const startTime = new Date(ride.startedAt!).getTime();
        const now = Date.now();
        setTripDuration(Math.floor((now - startTime) / 1000));
      }, 1000);

      return () => {
        if (tripTimerRef.current) {
          clearInterval(tripTimerRef.current);
        }
      };
    }
  }, [ride?.status, ride?.startedAt]);

  const loadRideDetails = async () => {
    try {
      setIsLoading(true);
      const response = await api.get(`/rides/${rideId}`);
      setRide(response.data.ride);
    } catch (error) {
      console.error('Failed to load ride details:', error);
      Alert.alert('Error', 'Failed to load ride details');
      navigation.goBack();
    } finally {
      setIsLoading(false);
    }
  };

  const startLocationTracking = () => {
    locationWatchId.current = Geolocation.watchPosition(
      (position) => {
        const location = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          heading: position.coords.heading ?? undefined,
        };
        setDriverLocation(location);

        // Send location to server
        socketService.updateLocation(location);

        // Calculate ETA based on ride status
        // During pickup phase (accepted/arriving/arrived): ETA to pickup location
        // During ride phase (in_progress): ETA to dropoff location
        setRide((currentRide) => {
          if (currentRide) {
            const destination =
              currentRide.status === 'in_progress'
                ? currentRide.dropoff
                : currentRide.pickup;

            const etaMinutes = calculateETA(
              { lat: location.lat, lng: location.lng },
              { lat: destination.lat, lng: destination.lng }
            );
            setEta(etaMinutes > 0 ? etaMinutes : null);
          }
          return currentRide;
        });

        // Center map on driver
        mapRef.current?.animateToRegion({
          latitude: location.lat,
          longitude: location.lng,
          latitudeDelta: 0.01,
          longitudeDelta: 0.01,
        });
      },
      (error) => {
        console.error('Location error:', error);
      },
      {
        enableHighAccuracy: true,
        distanceFilter: 10,
        interval: 5000,
        fastestInterval: 2000,
      }
    );
  };

  const stopLocationTracking = () => {
    if (locationWatchId.current !== null) {
      Geolocation.clearWatch(locationWatchId.current);
      locationWatchId.current = null;
    }
  };

  const handleArrivedAtPickup = async () => {
    if (!ride || isProcessing) return;

    setIsProcessing(true);
    try {
      socketService.arrivedAtPickup(ride.id);
      setRide((prev) => prev ? { ...prev, status: 'arrived' } : null);
    } catch (error) {
      Alert.alert('Error', 'Failed to update status');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleStartRide = async () => {
    if (!ride || isProcessing) return;

    setIsProcessing(true);
    try {
      socketService.startRide(ride.id);
      setRide((prev) => prev ? { ...prev, status: 'in_progress', startedAt: new Date().toISOString() } : null);
    } catch (error) {
      Alert.alert('Error', 'Failed to start ride');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCompleteRide = async () => {
    if (!ride || isProcessing) return;

    Alert.alert(
      'Complete Ride',
      'Are you sure you want to complete this ride?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Complete',
          onPress: async () => {
            setIsProcessing(true);
            try {
              socketService.completeRide(ride.id);
              navigation.replace('RideComplete', { rideId: ride.id });
            } catch (error) {
              Alert.alert('Error', 'Failed to complete ride');
            } finally {
              setIsProcessing(false);
            }
          },
        },
      ]
    );
  };

  const handleCancelRide = () => {
    if (!ride) return;

    Alert.alert(
      'Cancel Ride',
      'Are you sure you want to cancel this ride? This may affect your acceptance rate.',
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Yes, Cancel',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.post(`/rides/${ride.id}/cancel`, { reason: 'driver_cancelled' });
              navigation.goBack();
            } catch (error) {
              Alert.alert('Error', 'Failed to cancel ride');
            }
          },
        },
      ]
    );
  };

  const handleCallRider = () => {
    if (!ride?.rider.phone) return;
    Linking.openURL(`tel:${ride.rider.phone}`);
  };

  const handleMessageRider = () => {
    if (!ride?.rider.phone) return;
    Linking.openURL(`sms:${ride.rider.phone}`);
  };

  const handleNavigate = () => {
    if (!ride) return;

    const destination = ride.status === 'in_progress' ? ride.dropoff : ride.pickup;
    const url = Platform.select({
      ios: `maps://app?daddr=${destination.lat},${destination.lng}`,
      android: `google.navigation:q=${destination.lat},${destination.lng}`,
    });

    if (url) {
      Linking.openURL(url).catch(() => {
        // Fallback to Google Maps web
        Linking.openURL(
          `https://www.google.com/maps/dir/?api=1&destination=${destination.lat},${destination.lng}`
        );
      });
    }
  };

  const formatDuration = (seconds: number) => {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;

    if (hours > 0) {
      return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${minutes}:${secs.toString().padStart(2, '0')}`;
  };

  const getStatusLabel = (status: RideStatus) => {
    const labels: Record<RideStatus, string> = {
      accepted: 'Head to Pickup',
      arriving: 'Arriving at Pickup',
      arrived: 'Waiting for Rider',
      in_progress: 'Trip in Progress',
      completed: 'Trip Completed',
    };
    return labels[status] || status;
  };

  const getStatusColor = (status: RideStatus) => {
    const colors: Record<RideStatus, string> = {
      accepted: '#007AFF',
      arriving: '#FF9500',
      arrived: '#34C759',
      in_progress: '#5856D6',
      completed: '#34C759',
    };
    return colors[status] || '#007AFF';
  };

  const renderActionButton = () => {
    if (!ride) return null;

    switch (ride.status) {
      case 'accepted':
      case 'arriving':
        return (
          <TouchableOpacity
            style={[styles.actionButton, { backgroundColor: '#34C759' }]}
            onPress={handleArrivedAtPickup}
            disabled={isProcessing}
          >
            <Icon name="location" size={24} color="#FFF" />
            <Text style={styles.actionButtonText}>
              {isProcessing ? 'Updating...' : "I've Arrived"}
            </Text>
          </TouchableOpacity>
        );

      case 'arrived':
        return (
          <TouchableOpacity
            style={[styles.actionButton, { backgroundColor: '#5856D6' }]}
            onPress={handleStartRide}
            disabled={isProcessing}
          >
            <Icon name="play" size={24} color="#FFF" />
            <Text style={styles.actionButtonText}>
              {isProcessing ? 'Starting...' : 'Start Trip'}
            </Text>
          </TouchableOpacity>
        );

      case 'in_progress':
        return (
          <TouchableOpacity
            style={[styles.actionButton, { backgroundColor: '#FF3B30' }]}
            onPress={handleCompleteRide}
            disabled={isProcessing}
          >
            <Icon name="flag" size={24} color="#FFF" />
            <Text style={styles.actionButtonText}>
              {isProcessing ? 'Completing...' : 'Complete Trip'}
            </Text>
          </TouchableOpacity>
        );

      default:
        return null;
    }
  };

  if (isLoading || !ride) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <Text style={styles.loadingText}>Loading ride...</Text>
      </SafeAreaView>
    );
  }

  const destination = ride.status === 'in_progress' ? ride.dropoff : ride.pickup;
  const mapRegion = driverLocation
    ? {
        latitude: (driverLocation.lat + destination.lat) / 2,
        longitude: (driverLocation.lng + destination.lng) / 2,
        latitudeDelta: Math.abs(driverLocation.lat - destination.lat) * 1.5 + 0.01,
        longitudeDelta: Math.abs(driverLocation.lng - destination.lng) * 1.5 + 0.01,
      }
    : {
        latitude: destination.lat,
        longitude: destination.lng,
        latitudeDelta: 0.02,
        longitudeDelta: 0.02,
      };

  return (
    <View style={styles.container}>
      {/* Map */}
      <MapView
        ref={mapRef}
        provider={PROVIDER_GOOGLE}
        style={styles.map}
        initialRegion={mapRegion}
        showsUserLocation={false}
        showsMyLocationButton={false}
      >
        {/* Driver marker */}
        {driverLocation && (
          <Marker
            coordinate={{ latitude: driverLocation.lat, longitude: driverLocation.lng }}
            anchor={{ x: 0.5, y: 0.5 }}
            rotation={driverLocation.heading || 0}
          >
            <View style={styles.driverMarker}>
              <Icon name="car" size={24} color="#007AFF" />
            </View>
          </Marker>
        )}

        {/* Pickup marker */}
        {ride.status !== 'in_progress' && (
          <Marker
            coordinate={{ latitude: ride.pickup.lat, longitude: ride.pickup.lng }}
            title="Pickup"
          >
            <View style={styles.pickupMarker}>
              <Icon name="location" size={24} color="#34C759" />
            </View>
          </Marker>
        )}

        {/* Dropoff marker */}
        <Marker
          coordinate={{ latitude: ride.dropoff.lat, longitude: ride.dropoff.lng }}
          title="Dropoff"
        >
          <View style={styles.dropoffMarker}>
            <Icon name="flag" size={24} color="#FF3B30" />
          </View>
        </Marker>

        {/* Route line */}
        {driverLocation && (
          <Polyline
            coordinates={[
              { latitude: driverLocation.lat, longitude: driverLocation.lng },
              { latitude: destination.lat, longitude: destination.lng },
            ]}
            strokeColor="#007AFF"
            strokeWidth={4}
          />
        )}
      </MapView>

      {/* Navigation Button */}
      <TouchableOpacity style={styles.navigateButton} onPress={handleNavigate}>
        <Icon name="navigate" size={24} color="#007AFF" />
      </TouchableOpacity>

      {/* Status Header */}
      <View style={[styles.statusHeader, { backgroundColor: getStatusColor(ride.status) }]}>
        <SafeAreaView edges={['top']}>
          <View style={styles.statusContent}>
            <TouchableOpacity onPress={handleCancelRide} style={styles.cancelButton}>
              <Icon name="close" size={24} color="#FFF" />
            </TouchableOpacity>
            <View style={styles.statusInfo}>
              <Text style={styles.statusText}>{getStatusLabel(ride.status)}</Text>
              {ride.status === 'in_progress' && (
                <Text style={styles.timerText}>{formatDuration(tripDuration)}</Text>
              )}
            </View>
            <View style={styles.headerSpacer} />
          </View>
        </SafeAreaView>
      </View>

      {/* Details Card */}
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
        {/* Destination Info */}
        <View style={styles.destinationSection}>
          <View style={styles.destinationIcon}>
            <Icon
              name={ride.status === 'in_progress' ? 'flag' : 'location'}
              size={20}
              color={ride.status === 'in_progress' ? '#FF3B30' : '#34C759'}
            />
          </View>
          <View style={styles.destinationInfo}>
            <Text style={styles.destinationLabel}>
              {ride.status === 'in_progress' ? 'DROPOFF' : 'PICKUP'}
            </Text>
            <Text style={styles.destinationAddress} numberOfLines={2}>
              {ride.status === 'in_progress' ? ride.dropoff.address : ride.pickup.address}
            </Text>
          </View>
          {eta && (
            <View style={styles.etaContainer}>
              <Text style={styles.etaValue}>{eta}</Text>
              <Text style={styles.etaLabel}>min</Text>
            </View>
          )}
        </View>

        {/* Rider Info */}
        <View style={styles.riderSection}>
          <View style={styles.riderAvatar}>
            <Text style={styles.riderInitial}>{ride.rider.firstName.charAt(0)}</Text>
          </View>
          <View style={styles.riderInfo}>
            <Text style={styles.riderName}>
              {ride.rider.firstName} {ride.rider.lastName.charAt(0)}.
            </Text>
            <View style={styles.riderRating}>
              <Icon name="star" size={14} color="#FFD700" />
              <Text style={styles.ratingText}>{ride.rider.rating.toFixed(1)}</Text>
            </View>
          </View>
          <View style={styles.contactButtons}>
            <TouchableOpacity style={styles.contactButton} onPress={handleMessageRider}>
              <Icon name="chatbubble-outline" size={20} color="#007AFF" />
            </TouchableOpacity>
            <TouchableOpacity style={styles.contactButton} onPress={handleCallRider}>
              <Icon name="call-outline" size={20} color="#34C759" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Trip Summary (when in progress) */}
        {ride.status === 'in_progress' && (
          <View style={styles.tripSummary}>
            <View style={styles.summaryItem}>
              <Icon name="navigate-outline" size={16} color="#666" />
              <Text style={styles.summaryText}>{ride.estimatedDistance.toFixed(1)} km</Text>
            </View>
            <View style={styles.summaryItem}>
              <Icon name="cash-outline" size={16} color="#666" />
              <Text style={styles.summaryText}>₦{ride.estimatedFare.toLocaleString()}</Text>
            </View>
            <View style={styles.summaryItem}>
              <Icon name={ride.paymentMethod === 'cash' ? 'cash-outline' : 'card-outline'} size={16} color="#666" />
              <Text style={styles.summaryText}>
                {ride.paymentMethod.charAt(0).toUpperCase() + ride.paymentMethod.slice(1)}
              </Text>
            </View>
          </View>
        )}

        {/* Action Button */}
        {renderActionButton()}
      </Animated.View>
    </View>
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
    backgroundColor: '#FFF',
  },
  loadingText: {
    fontSize: 16,
    color: '#666',
  },
  map: {
    flex: 1,
  },
  driverMarker: {
    backgroundColor: '#FFF',
    padding: 8,
    borderRadius: 20,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 4,
      },
      android: {
        elevation: 4,
      },
    }),
  },
  pickupMarker: {
    backgroundColor: '#FFF',
    padding: 6,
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
    padding: 6,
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
  navigateButton: {
    position: 'absolute',
    right: 16,
    top: height * 0.35,
    backgroundColor: '#FFF',
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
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
  statusHeader: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  statusContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  cancelButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  statusInfo: {
    alignItems: 'center',
  },
  statusText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '600',
  },
  timerText: {
    color: '#FFF',
    fontSize: 24,
    fontWeight: 'bold',
    marginTop: 4,
  },
  headerSpacer: {
    width: 40,
  },
  detailsCard: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: Platform.OS === 'ios' ? 34 : 24,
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
  destinationSection: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  destinationIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F5F5F5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  destinationInfo: {
    flex: 1,
    marginLeft: 12,
  },
  destinationLabel: {
    fontSize: 10,
    color: '#999',
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  destinationAddress: {
    fontSize: 15,
    color: '#1A1A1A',
    marginTop: 2,
  },
  etaContainer: {
    alignItems: 'center',
    marginLeft: 12,
  },
  etaValue: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#007AFF',
  },
  etaLabel: {
    fontSize: 12,
    color: '#666',
  },
  riderSection: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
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
    flex: 1,
    marginLeft: 12,
  },
  riderName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1A1A1A',
  },
  riderRating: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  ratingText: {
    fontSize: 14,
    color: '#333',
    marginLeft: 4,
  },
  contactButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  contactButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F5F5F5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  tripSummary: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  summaryItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  summaryText: {
    fontSize: 14,
    color: '#333',
    marginLeft: 6,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    borderRadius: 14,
    marginTop: 16,
    gap: 8,
  },
  actionButtonText: {
    color: '#FFF',
    fontSize: 18,
    fontWeight: '600',
  },
});
