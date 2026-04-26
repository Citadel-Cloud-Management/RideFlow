import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  ActivityIndicator,
  Dimensions,
  Platform,
} from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import Geolocation from '@react-native-community/geolocation';
import { useRideStore, Location, RideEstimate } from '../../store/rideStore';
import { RiderStackParamList } from '../../navigation/RiderNavigator';
import { api } from '../../services/api';

type NavigationProp = NativeStackNavigationProp<RiderStackParamList, 'BookRide'>;
type BookRideRouteProp = RouteProp<RiderStackParamList, 'BookRide'>;

const { width, height } = Dimensions.get('window');
const ASPECT_RATIO = width / height;
const LATITUDE_DELTA = 0.015;
const LONGITUDE_DELTA = LATITUDE_DELTA * ASPECT_RATIO;

interface PlacePrediction {
  place_id: string;
  description: string;
  structured_formatting: {
    main_text: string;
    secondary_text: string;
  };
}

const VEHICLE_TYPES = [
  { id: 'economy', name: 'Economy', icon: '🚗', capacity: '4' },
  { id: 'comfort', name: 'Comfort', icon: '🚙', capacity: '4' },
  { id: 'premium', name: 'Premium', icon: '🚘', capacity: '4' },
  { id: 'xl', name: 'XL', icon: '🚐', capacity: '6' },
];

export function BookRideScreen() {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<BookRideRouteProp>();
  const mapRef = useRef<MapView>(null);

  // Location state
  const [currentLocation, setCurrentLocation] = useState<Location | null>(null);
  const [pickup, setPickup] = useState<Location | null>(null);
  const [dropoff, setDropoff] = useState<Location | null>(null);
  const [pickupAddress, setPickupAddress] = useState('');
  const [dropoffAddress, setDropoffAddress] = useState('');
  const [routeCoordinates, setRouteCoordinates] = useState<Location[]>([]);

  // Search state
  const [searchMode, setSearchMode] = useState<'pickup' | 'dropoff' | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PlacePrediction[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // Booking state
  const [selectedVehicle, setSelectedVehicle] = useState('economy');
  const [step, setStep] = useState<'location' | 'vehicle' | 'confirm'>('location');

  const {
    estimates,
    getEstimates,
    requestRide,
    isLoading,
    error,
    clearEstimates,
  } = useRideStore();

  // Get current location on mount
  useEffect(() => {
    getCurrentLocation();
    return () => {
      clearEstimates();
    };
  }, []);

  // Handle initial destination if passed
  useEffect(() => {
    if (route.params?.destination) {
      setDropoff(route.params.destination);
      setDropoffAddress(route.params.destinationAddress || '');
    }
  }, [route.params]);

  const getCurrentLocation = () => {
    Geolocation.getCurrentPosition(
      async (position) => {
        const location = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        };
        setCurrentLocation(location);
        setPickup(location);

        // Reverse geocode to get address
        try {
          const response = await api.get('/geo/reverse', {
            params: { lat: location.lat, lng: location.lng }
          });
          setPickupAddress(response.data.address || 'Current Location');
        } catch (e) {
          setPickupAddress('Current Location');
        }
      },
      (error) => {
        Alert.alert('Location Error', 'Unable to get your current location');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }
    );
  };

  // Search places
  const searchPlaces = async (query: string) => {
    if (query.length < 3) {
      setSearchResults([]);
      return;
    }

    setIsSearching(true);
    try {
      const response = await api.get('/geo/autocomplete', {
        params: {
          query,
          lat: currentLocation?.lat,
          lng: currentLocation?.lng,
        }
      });
      setSearchResults(response.data.predictions || []);
    } catch (e) {
      console.error('Search error:', e);
    } finally {
      setIsSearching(false);
    }
  };

  // Debounced search
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchQuery) {
        searchPlaces(searchQuery);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Select place from search results
  const selectPlace = async (place: PlacePrediction) => {
    try {
      const response = await api.get('/geo/place-details', {
        params: { placeId: place.place_id }
      });

      const { lat, lng, address } = response.data;
      const location = { lat, lng, address };

      if (searchMode === 'pickup') {
        setPickup(location);
        setPickupAddress(place.description);
      } else {
        setDropoff(location);
        setDropoffAddress(place.description);
      }

      setSearchMode(null);
      setSearchQuery('');
      setSearchResults([]);
    } catch (e) {
      Alert.alert('Error', 'Failed to get place details');
    }
  };

  // Get route and estimates when both locations are set
  useEffect(() => {
    if (pickup && dropoff) {
      fetchRouteAndEstimates();
    }
  }, [pickup, dropoff]);

  const fetchRouteAndEstimates = async () => {
    if (!pickup || !dropoff) return;

    try {
      // Get route
      const routeResponse = await api.get('/geo/directions', {
        params: {
          originLat: pickup.lat,
          originLng: pickup.lng,
          destLat: dropoff.lat,
          destLng: dropoff.lng,
        }
      });

      if (routeResponse.data.route) {
        setRouteCoordinates(routeResponse.data.route);

        // Fit map to route
        if (mapRef.current) {
          mapRef.current.fitToCoordinates(
            routeResponse.data.route.map((c: Location) => ({
              latitude: c.lat,
              longitude: c.lng,
            })),
            {
              edgePadding: { top: 100, right: 50, bottom: 300, left: 50 },
              animated: true,
            }
          );
        }
      }

      // Get fare estimates
      await getEstimates(pickup, dropoff);
      setStep('vehicle');
    } catch (e) {
      console.error('Route error:', e);
    }
  };

  const handleRequestRide = async () => {
    if (!pickup || !dropoff) {
      Alert.alert('Error', 'Please select pickup and dropoff locations');
      return;
    }

    try {
      const ride = await requestRide({
        pickup,
        dropoff,
        pickupAddress,
        dropoffAddress,
        vehicleType: selectedVehicle,
      });

      navigation.navigate('RideTracking', { rideId: ride.id });
    } catch (e: any) {
      Alert.alert('Error', error || 'Failed to request ride');
    }
  };

  const getEstimateForVehicle = (vehicleType: string): RideEstimate | undefined => {
    return estimates.find(e => e.vehicleType === vehicleType);
  };

  const formatDuration = (minutes: number): string => {
    if (minutes < 60) {
      return `${Math.round(minutes)} min`;
    }
    const hours = Math.floor(minutes / 60);
    const mins = Math.round(minutes % 60);
    return `${hours}h ${mins}m`;
  };

  const formatDistance = (km: number): string => {
    return `${km.toFixed(1)} km`;
  };

  const formatPrice = (amount: number): string => {
    return `₦${amount.toLocaleString()}`;
  };

  return (
    <View style={styles.container}>
      {/* Map */}
      <MapView
        ref={mapRef}
        style={styles.map}
        provider={PROVIDER_GOOGLE}
        initialRegion={{
          latitude: currentLocation?.lat || 6.5244,
          longitude: currentLocation?.lng || 3.3792,
          latitudeDelta: LATITUDE_DELTA,
          longitudeDelta: LONGITUDE_DELTA,
        }}
        showsUserLocation
        showsMyLocationButton={false}
      >
        {pickup && (
          <Marker
            coordinate={{ latitude: pickup.lat, longitude: pickup.lng }}
            title="Pickup"
            pinColor="#007AFF"
          />
        )}
        {dropoff && (
          <Marker
            coordinate={{ latitude: dropoff.lat, longitude: dropoff.lng }}
            title="Dropoff"
            pinColor="#FF3B30"
          />
        )}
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

      {/* Location Search Modal */}
      {searchMode && (
        <View style={styles.searchModal}>
          <View style={styles.searchHeader}>
            <TouchableOpacity onPress={() => setSearchMode(null)}>
              <Text style={styles.searchCancel}>Cancel</Text>
            </TouchableOpacity>
            <Text style={styles.searchTitle}>
              {searchMode === 'pickup' ? 'Pickup Location' : 'Dropoff Location'}
            </Text>
            <View style={{ width: 60 }} />
          </View>

          <TextInput
            style={styles.searchInput}
            placeholder={searchMode === 'pickup' ? 'Enter pickup address' : 'Where to?'}
            placeholderTextColor="#999"
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoFocus
          />

          {isSearching ? (
            <ActivityIndicator style={styles.searchLoader} />
          ) : (
            <ScrollView style={styles.searchResults}>
              {searchResults.map((place) => (
                <TouchableOpacity
                  key={place.place_id}
                  style={styles.searchResultItem}
                  onPress={() => selectPlace(place)}
                >
                  <Text style={styles.searchResultMain}>
                    {place.structured_formatting.main_text}
                  </Text>
                  <Text style={styles.searchResultSecondary}>
                    {place.structured_formatting.secondary_text}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
        </View>
      )}

      {/* Bottom Sheet */}
      {!searchMode && (
        <View style={styles.bottomSheet}>
          {/* Location Inputs */}
          <View style={styles.locationInputs}>
            <View style={styles.locationIndicator}>
              <View style={styles.pickupDot} />
              <View style={styles.locationLine} />
              <View style={styles.dropoffDot} />
            </View>

            <View style={styles.locationTexts}>
              <TouchableOpacity
                style={styles.locationInput}
                onPress={() => setSearchMode('pickup')}
              >
                <Text style={pickupAddress ? styles.locationText : styles.locationPlaceholder}>
                  {pickupAddress || 'Enter pickup location'}
                </Text>
              </TouchableOpacity>

              <View style={styles.locationDivider} />

              <TouchableOpacity
                style={styles.locationInput}
                onPress={() => setSearchMode('dropoff')}
              >
                <Text style={dropoffAddress ? styles.locationText : styles.locationPlaceholder}>
                  {dropoffAddress || 'Where to?'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Vehicle Selection */}
          {step !== 'location' && estimates.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.vehicleList}
              contentContainerStyle={styles.vehicleListContent}
            >
              {VEHICLE_TYPES.map((vehicle) => {
                const estimate = getEstimateForVehicle(vehicle.id);
                return (
                  <TouchableOpacity
                    key={vehicle.id}
                    style={[
                      styles.vehicleCard,
                      selectedVehicle === vehicle.id && styles.vehicleCardSelected,
                    ]}
                    onPress={() => setSelectedVehicle(vehicle.id)}
                  >
                    <Text style={styles.vehicleIcon}>{vehicle.icon}</Text>
                    <Text style={styles.vehicleName}>{vehicle.name}</Text>
                    {estimate ? (
                      <>
                        <Text style={styles.vehiclePrice}>
                          {formatPrice(estimate.estimatedFare)}
                        </Text>
                        <Text style={styles.vehicleTime}>
                          {formatDuration(estimate.estimatedDuration)}
                        </Text>
                        {estimate.surgeMultiplier > 1 && (
                          <View style={styles.surgeBadge}>
                            <Text style={styles.surgeText}>
                              {estimate.surgeMultiplier}x
                            </Text>
                          </View>
                        )}
                      </>
                    ) : (
                      <Text style={styles.vehicleUnavailable}>N/A</Text>
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}

          {/* Trip Summary */}
          {step !== 'location' && estimates.length > 0 && (
            <View style={styles.tripSummary}>
              {getEstimateForVehicle(selectedVehicle) && (
                <View style={styles.tripDetails}>
                  <Text style={styles.tripDetailText}>
                    {formatDistance(getEstimateForVehicle(selectedVehicle)!.estimatedDistance)}
                  </Text>
                  <Text style={styles.tripDetailDot}>•</Text>
                  <Text style={styles.tripDetailText}>
                    {formatDuration(getEstimateForVehicle(selectedVehicle)!.estimatedDuration)}
                  </Text>
                </View>
              )}
            </View>
          )}

          {/* Request Button */}
          <TouchableOpacity
            style={[
              styles.requestButton,
              (!pickup || !dropoff || isLoading) && styles.requestButtonDisabled,
            ]}
            onPress={handleRequestRide}
            disabled={!pickup || !dropoff || isLoading}
          >
            {isLoading ? (
              <ActivityIndicator color="#FFF" />
            ) : (
              <Text style={styles.requestButtonText}>
                {pickup && dropoff
                  ? `Request ${VEHICLE_TYPES.find(v => v.id === selectedVehicle)?.name}`
                  : 'Enter destination'}
              </Text>
            )}
          </TouchableOpacity>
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
  map: {
    flex: 1,
  },
  searchModal: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#FFF',
    paddingTop: Platform.OS === 'ios' ? 60 : 20,
  },
  searchHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  searchCancel: {
    color: '#007AFF',
    fontSize: 16,
  },
  searchTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1A1A1A',
  },
  searchInput: {
    backgroundColor: '#F5F5F5',
    marginHorizontal: 16,
    padding: 16,
    borderRadius: 12,
    fontSize: 16,
    color: '#1A1A1A',
  },
  searchLoader: {
    marginTop: 24,
  },
  searchResults: {
    flex: 1,
    marginTop: 16,
  },
  searchResultItem: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  searchResultMain: {
    fontSize: 16,
    fontWeight: '500',
    color: '#1A1A1A',
  },
  searchResultSecondary: {
    fontSize: 14,
    color: '#666',
    marginTop: 2,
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
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 8,
  },
  locationInputs: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    marginBottom: 16,
  },
  locationIndicator: {
    width: 24,
    alignItems: 'center',
    paddingVertical: 16,
  },
  pickupDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#007AFF',
  },
  locationLine: {
    flex: 1,
    width: 2,
    backgroundColor: '#E0E0E0',
    marginVertical: 4,
  },
  dropoffDot: {
    width: 10,
    height: 10,
    backgroundColor: '#FF3B30',
  },
  locationTexts: {
    flex: 1,
    marginLeft: 12,
  },
  locationInput: {
    backgroundColor: '#F5F5F5',
    padding: 14,
    borderRadius: 8,
  },
  locationText: {
    fontSize: 15,
    color: '#1A1A1A',
  },
  locationPlaceholder: {
    fontSize: 15,
    color: '#999',
  },
  locationDivider: {
    height: 8,
  },
  vehicleList: {
    maxHeight: 140,
    marginBottom: 16,
  },
  vehicleListContent: {
    paddingHorizontal: 16,
  },
  vehicleCard: {
    width: 100,
    backgroundColor: '#F5F5F5',
    borderRadius: 12,
    padding: 12,
    marginRight: 12,
    alignItems: 'center',
  },
  vehicleCardSelected: {
    backgroundColor: '#E8F4FF',
    borderWidth: 2,
    borderColor: '#007AFF',
  },
  vehicleIcon: {
    fontSize: 28,
    marginBottom: 4,
  },
  vehicleName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1A1A1A',
    marginBottom: 4,
  },
  vehiclePrice: {
    fontSize: 14,
    fontWeight: '700',
    color: '#007AFF',
  },
  vehicleTime: {
    fontSize: 12,
    color: '#666',
  },
  vehicleUnavailable: {
    fontSize: 12,
    color: '#999',
  },
  surgeBadge: {
    backgroundColor: '#FF9500',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginTop: 4,
  },
  surgeText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#FFF',
  },
  tripSummary: {
    paddingHorizontal: 16,
    marginBottom: 16,
  },
  tripDetails: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tripDetailText: {
    fontSize: 14,
    color: '#666',
  },
  tripDetailDot: {
    fontSize: 14,
    color: '#999',
    marginHorizontal: 8,
  },
  requestButton: {
    backgroundColor: '#007AFF',
    marginHorizontal: 16,
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  requestButtonDisabled: {
    backgroundColor: '#CCC',
  },
  requestButtonText: {
    color: '#FFF',
    fontSize: 18,
    fontWeight: '600',
  },
});
