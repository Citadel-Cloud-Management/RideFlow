import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Linking,
  Dimensions,
  Platform,
} from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { useRideStore, Location } from '../../store/rideStore';
import { socketService } from '../../services/socket';
import { api } from '../../services/api';
import { RiderStackParamList } from '../../navigation/RiderNavigator';

type NavigationProp = NativeStackNavigationProp<RiderStackParamList, 'RideTracking'>;
type RideTrackingRouteProp = RouteProp<RiderStackParamList, 'RideTracking'>;

const { width, height } = Dimensions.get('window');
const ASPECT_RATIO = width / height;
const LATITUDE_DELTA = 0.015;
const LONGITUDE_DELTA = LATITUDE_DELTA * ASPECT_RATIO;

const STATUS_CONFIG: Record<string, {
  title: string;
  description: string;
  color: string;
}> = {
  requested: {
    title: 'Finding a driver',
    description: 'Please wait while we connect you with a nearby driver',
    color: '#FF9500',
  },
  accepted: {
    title: 'Driver is on the way',
    description: 'Your driver has accepted the ride',
    color: '#007AFF',
  },
  arrived: {
    title: 'Driver has arrived',
    description: 'Your driver is waiting at the pickup location',
    color: '#34C759',
  },
  in_progress: {
    title: 'On the way',
    description: 'You\'re heading to your destination',
    color: '#007AFF',
  },
  completed: {
    title: 'Ride completed',
    description: 'Thank you for riding with us!',
    color: '#34C759',
  },
  cancelled: {
    title: 'Ride cancelled',
    description: 'This ride has been cancelled',
    color: '#FF3B30',
  },
};

export function RideTrackingScreen() {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<RideTrackingRouteProp>();
  const { rideId } = route.params;

  const mapRef = useRef<MapView>(null);
  const [routeCoordinates, setRouteCoordinates] = useState<Location[]>([]);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

  const {
    currentRide,
    setCurrentRide,
    cancelRide,
    isLoading,
  } = useRideStore();

  // Fetch ride details on mount
  useEffect(() => {
    fetchRideDetails();
    socketService.subscribeToRide(rideId);

    return () => {
      socketService.unsubscribeFromRide(rideId);
    };
  }, [rideId]);

  // Update map when ride or driver location changes
  useEffect(() => {
    if (currentRide && mapRef.current) {
      fitMapToRide();
    }
  }, [currentRide?.driverLocation, currentRide?.status]);

  // Fetch route when driver is assigned
  useEffect(() => {
    if (currentRide?.driver && currentRide.status === 'accepted') {
      fetchRoute();
    }
  }, [currentRide?.driver, currentRide?.status]);

  // Navigate away when ride completes or is cancelled
  useEffect(() => {
    if (currentRide?.status === 'completed') {
      navigation.navigate('RideHistory' as any, { rideId: currentRide.id });
    } else if (currentRide?.status === 'cancelled') {
      Alert.alert('Ride Cancelled', 'This ride has been cancelled', [
        { text: 'OK', onPress: () => navigation.navigate('Home') }
      ]);
    }
  }, [currentRide?.status]);

  const fetchRideDetails = async () => {
    try {
      const response = await api.get(`/rides/${rideId}`);
      setCurrentRide(response.data.data);
    } catch (e) {
      Alert.alert('Error', 'Failed to load ride details');
    }
  };

  const fetchRoute = async () => {
    if (!currentRide) return;

    const origin = currentRide.driverLocation || currentRide.pickup;
    const destination = currentRide.status === 'in_progress'
      ? currentRide.dropoff
      : currentRide.pickup;

    try {
      const response = await api.get('/geo/directions', {
        params: {
          originLat: origin.lat,
          originLng: origin.lng,
          destLat: destination.lat,
          destLng: destination.lng,
        }
      });

      if (response.data.route) {
        setRouteCoordinates(response.data.route);
      }
    } catch (e) {
      console.error('Route fetch error:', e);
    }
  };

  const fitMapToRide = () => {
    if (!currentRide || !mapRef.current) return;

    const coordinates = [
      { latitude: currentRide.pickup.lat, longitude: currentRide.pickup.lng },
      { latitude: currentRide.dropoff.lat, longitude: currentRide.dropoff.lng },
    ];

    if (currentRide.driverLocation) {
      coordinates.push({
        latitude: currentRide.driverLocation.lat,
        longitude: currentRide.driverLocation.lng,
      });
    }

    mapRef.current.fitToCoordinates(coordinates, {
      edgePadding: { top: 100, right: 50, bottom: 350, left: 50 },
      animated: true,
    });
  };

  const handleCancelRide = async () => {
    try {
      await cancelRide(rideId, 'Cancelled by rider');
      navigation.navigate('Home');
    } catch (e: any) {
      Alert.alert('Error', 'Failed to cancel ride');
    }
  };

  const handleCallDriver = () => {
    if (currentRide?.driver?.phone) {
      Linking.openURL(`tel:${currentRide.driver.phone}`);
    }
  };

  const formatETA = (minutes?: number): string => {
    if (!minutes) return '--';
    if (minutes < 1) return 'Arriving';
    return `${Math.round(minutes)} min`;
  };

  const formatPrice = (amount?: number): string => {
    if (!amount) return '--';
    return `₦${amount.toLocaleString()}`;
  };

  if (!currentRide) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#007AFF" />
        <Text style={styles.loadingText}>Loading ride details...</Text>
      </View>
    );
  }

  const statusConfig = STATUS_CONFIG[currentRide.status] || STATUS_CONFIG.requested;

  return (
    <View style={styles.container}>
      {/* Map */}
      <MapView
        ref={mapRef}
        style={styles.map}
        provider={PROVIDER_GOOGLE}
        initialRegion={{
          latitude: currentRide.pickup.lat,
          longitude: currentRide.pickup.lng,
          latitudeDelta: LATITUDE_DELTA,
          longitudeDelta: LONGITUDE_DELTA,
        }}
        showsUserLocation
        showsMyLocationButton={false}
      >
        {/* Pickup Marker */}
        <Marker
          coordinate={{
            latitude: currentRide.pickup.lat,
            longitude: currentRide.pickup.lng,
          }}
          title="Pickup"
          pinColor="#007AFF"
        />

        {/* Dropoff Marker */}
        <Marker
          coordinate={{
            latitude: currentRide.dropoff.lat,
            longitude: currentRide.dropoff.lng,
          }}
          title="Dropoff"
          pinColor="#FF3B30"
        />

        {/* Driver Marker */}
        {currentRide.driverLocation && (
          <Marker
            coordinate={{
              latitude: currentRide.driverLocation.lat,
              longitude: currentRide.driverLocation.lng,
            }}
            title="Driver"
          >
            <View style={styles.driverMarker}>
              <Text style={styles.driverMarkerIcon}>🚗</Text>
            </View>
          </Marker>
        )}

        {/* Route */}
        {routeCoordinates.length > 0 && (
          <Polyline
            coordinates={routeCoordinates.map(c => ({
              latitude: c.lat,
              longitude: c.lng,
            }))}
            strokeColor="#007AFF"
            strokeWidth={4}
          />
        )}
      </MapView>

      {/* Status Header */}
      <View style={[styles.statusHeader, { backgroundColor: statusConfig.color }]}>
        <Text style={styles.statusTitle}>{statusConfig.title}</Text>
        <Text style={styles.statusDescription}>{statusConfig.description}</Text>
        {currentRide.eta && currentRide.status !== 'completed' && (
          <Text style={styles.etaText}>
            ETA: {formatETA(currentRide.eta)}
          </Text>
        )}
      </View>

      {/* Bottom Sheet */}
      <View style={styles.bottomSheet}>
        {/* Driver Info */}
        {currentRide.driver && (
          <View style={styles.driverSection}>
            <View style={styles.driverInfo}>
              <View style={styles.driverAvatar}>
                <Text style={styles.driverAvatarText}>
                  {currentRide.driver.firstName[0]}{currentRide.driver.lastName[0]}
                </Text>
              </View>
              <View style={styles.driverDetails}>
                <Text style={styles.driverName}>
                  {currentRide.driver.firstName} {currentRide.driver.lastName}
                </Text>
                <View style={styles.ratingContainer}>
                  <Text style={styles.ratingIcon}>⭐</Text>
                  <Text style={styles.ratingText}>{currentRide.driver.rating.toFixed(1)}</Text>
                </View>
              </View>
            </View>

            {/* Vehicle Info */}
            <View style={styles.vehicleInfo}>
              <Text style={styles.vehicleName}>
                {currentRide.driver.vehicle.color} {currentRide.driver.vehicle.make} {currentRide.driver.vehicle.model}
              </Text>
              <Text style={styles.licensePlate}>
                {currentRide.driver.vehicle.licensePlate}
              </Text>
            </View>

            {/* Contact Buttons */}
            <View style={styles.contactButtons}>
              <TouchableOpacity
                style={styles.contactButton}
                onPress={handleCallDriver}
              >
                <Text style={styles.contactButtonIcon}>📞</Text>
                <Text style={styles.contactButtonText}>Call</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.contactButton}
                onPress={() => {}}
              >
                <Text style={styles.contactButtonIcon}>💬</Text>
                <Text style={styles.contactButtonText}>Message</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Trip Details */}
        <View style={styles.tripDetails}>
          <View style={styles.tripLocation}>
            <View style={styles.pickupDot} />
            <Text style={styles.tripAddress} numberOfLines={1}>
              {currentRide.pickupAddress}
            </Text>
          </View>
          <View style={styles.tripLocationLine} />
          <View style={styles.tripLocation}>
            <View style={styles.dropoffDot} />
            <Text style={styles.tripAddress} numberOfLines={1}>
              {currentRide.dropoffAddress}
            </Text>
          </View>
        </View>

        {/* Fare */}
        <View style={styles.fareSection}>
          <Text style={styles.fareLabel}>Estimated Fare</Text>
          <Text style={styles.fareAmount}>
            {formatPrice(currentRide.estimatedFare)}
          </Text>
        </View>

        {/* Cancel Button */}
        {['requested', 'accepted'].includes(currentRide.status) && (
          <TouchableOpacity
            style={styles.cancelButton}
            onPress={() => setShowCancelConfirm(true)}
            disabled={isLoading}
          >
            <Text style={styles.cancelButtonText}>
              {isLoading ? 'Cancelling...' : 'Cancel Ride'}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Cancel Confirmation Modal */}
      {showCancelConfirm && (
        <View style={styles.modalOverlay}>
          <View style={styles.confirmModal}>
            <Text style={styles.confirmTitle}>Cancel Ride?</Text>
            <Text style={styles.confirmMessage}>
              You may be charged a cancellation fee if the driver is already on the way.
            </Text>
            <View style={styles.confirmButtons}>
              <TouchableOpacity
                style={styles.confirmCancelButton}
                onPress={() => setShowCancelConfirm(false)}
              >
                <Text style={styles.confirmCancelText}>Keep Ride</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.confirmConfirmButton}
                onPress={handleCancelRide}
              >
                <Text style={styles.confirmConfirmText}>Yes, Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFF',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFF',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: '#666',
  },
  map: {
    flex: 1,
  },
  driverMarker: {
    width: 40,
    height: 40,
    backgroundColor: '#FFF',
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 4,
  },
  driverMarkerIcon: {
    fontSize: 24,
  },
  statusHeader: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 60 : 20,
    left: 16,
    right: 16,
    padding: 16,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 4,
  },
  statusTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFF',
  },
  statusDescription: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.9)',
    marginTop: 4,
  },
  etaText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFF',
    marginTop: 8,
  },
  bottomSheet: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 16,
    paddingBottom: Platform.OS === 'ios' ? 34 : 16,
    paddingHorizontal: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 8,
  },
  driverSection: {
    marginBottom: 16,
  },
  driverInfo: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  driverAvatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#007AFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  driverAvatarText: {
    fontSize: 20,
    fontWeight: '600',
    color: '#FFF',
  },
  driverDetails: {
    flex: 1,
    marginLeft: 12,
  },
  driverName: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1A1A1A',
  },
  ratingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  ratingIcon: {
    fontSize: 14,
    marginRight: 4,
  },
  ratingText: {
    fontSize: 14,
    color: '#666',
  },
  vehicleInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
    padding: 12,
    backgroundColor: '#F5F5F5',
    borderRadius: 8,
  },
  vehicleName: {
    fontSize: 14,
    color: '#1A1A1A',
    fontWeight: '500',
  },
  licensePlate: {
    fontSize: 14,
    fontWeight: '700',
    color: '#007AFF',
  },
  contactButtons: {
    flexDirection: 'row',
    marginTop: 12,
    gap: 12,
  },
  contactButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F5F5F5',
    padding: 12,
    borderRadius: 8,
    gap: 8,
  },
  contactButtonIcon: {
    fontSize: 18,
  },
  contactButtonText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#1A1A1A',
  },
  tripDetails: {
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
    paddingTop: 16,
    marginBottom: 16,
  },
  tripLocation: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  pickupDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#007AFF',
    marginRight: 12,
  },
  dropoffDot: {
    width: 10,
    height: 10,
    backgroundColor: '#FF3B30',
    marginRight: 12,
  },
  tripLocationLine: {
    width: 2,
    height: 24,
    backgroundColor: '#E0E0E0',
    marginLeft: 4,
    marginVertical: 4,
  },
  tripAddress: {
    flex: 1,
    fontSize: 14,
    color: '#666',
  },
  fareSection: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
    paddingTop: 16,
    marginBottom: 16,
  },
  fareLabel: {
    fontSize: 14,
    color: '#666',
  },
  fareAmount: {
    fontSize: 20,
    fontWeight: '700',
    color: '#1A1A1A',
  },
  cancelButton: {
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#FF3B30',
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  cancelButtonText: {
    color: '#FF3B30',
    fontSize: 16,
    fontWeight: '600',
  },
  modalOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  confirmModal: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 24,
    marginHorizontal: 32,
    width: '85%',
  },
  confirmTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#1A1A1A',
    marginBottom: 8,
  },
  confirmMessage: {
    fontSize: 14,
    color: '#666',
    lineHeight: 20,
    marginBottom: 24,
  },
  confirmButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  confirmCancelButton: {
    flex: 1,
    backgroundColor: '#F5F5F5',
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  confirmCancelText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1A1A1A',
  },
  confirmConfirmButton: {
    flex: 1,
    backgroundColor: '#FF3B30',
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  confirmConfirmText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFF',
  },
});
