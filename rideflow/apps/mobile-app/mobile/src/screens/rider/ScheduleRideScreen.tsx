import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RiderStackParamList } from '../../navigation/RiderNavigator';
import { api } from '../../services/api';
import { useRideStore, Location, RideEstimate } from '../../store/rideStore';
import { formatCurrency, formatDate, formatTime, formatDuration } from '../../utils/format';

type NavigationProp = NativeStackNavigationProp<RiderStackParamList>;
type RouteProps = RouteProp<RiderStackParamList, 'ScheduleRide'>;

const VEHICLE_TYPES = [
  { id: 'economy', name: 'Economy', icon: 'car-outline', description: 'Affordable rides' },
  { id: 'comfort', name: 'Comfort', icon: 'car-sport-outline', description: 'More space & comfort' },
  { id: 'premium', name: 'Premium', icon: 'car', description: 'Luxury vehicles' },
  { id: 'xl', name: 'XL', icon: 'bus-outline', description: '5-6 passengers' },
];

interface ScheduledRideDetails {
  pickup: Location;
  dropoff: Location;
  pickupAddress: string;
  dropoffAddress: string;
  scheduledTime: Date;
  vehicleType: string;
  notes?: string;
}

export function ScheduleRideScreen() {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<RouteProps>();
  const { pickup, dropoff, pickupAddress, dropoffAddress } = route.params || {};

  const [scheduledDate, setScheduledDate] = useState(new Date(Date.now() + 3600000)); // 1 hour from now
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [selectedVehicle, setSelectedVehicle] = useState('economy');
  const [notes, setNotes] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [estimates, setEstimates] = useState<RideEstimate[]>([]);
  const [fetchingEstimates, setFetchingEstimates] = useState(false);

  // Minimum scheduling time (30 minutes from now)
  const minDate = new Date(Date.now() + 30 * 60 * 1000);
  // Maximum scheduling time (7 days from now)
  const maxDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  useEffect(() => {
    if (pickup && dropoff) {
      fetchEstimates();
    }
  }, [pickup, dropoff]);

  const fetchEstimates = async () => {
    if (!pickup || !dropoff) return;

    setFetchingEstimates(true);
    try {
      const response = await api.post('/rides/estimate', {
        pickup,
        dropoff,
        scheduledTime: scheduledDate.toISOString(),
      });
      setEstimates(response.data.estimates || []);
    } catch (error) {
      console.error('Failed to fetch estimates:', error);
    } finally {
      setFetchingEstimates(false);
    }
  };

  const handleDateChange = (event: any, selectedDate?: Date) => {
    setShowDatePicker(false);
    if (selectedDate) {
      const newDate = new Date(scheduledDate);
      newDate.setFullYear(selectedDate.getFullYear());
      newDate.setMonth(selectedDate.getMonth());
      newDate.setDate(selectedDate.getDate());

      if (newDate < minDate) {
        setScheduledDate(minDate);
      } else if (newDate > maxDate) {
        setScheduledDate(maxDate);
      } else {
        setScheduledDate(newDate);
      }
    }
  };

  const handleTimeChange = (event: any, selectedTime?: Date) => {
    setShowTimePicker(false);
    if (selectedTime) {
      const newDate = new Date(scheduledDate);
      newDate.setHours(selectedTime.getHours());
      newDate.setMinutes(selectedTime.getMinutes());

      if (newDate < minDate) {
        Alert.alert('Invalid Time', 'Please select a time at least 30 minutes from now.');
        return;
      }

      setScheduledDate(newDate);
    }
  };

  const handleScheduleRide = async () => {
    if (!pickup || !dropoff) {
      Alert.alert('Error', 'Please select pickup and dropoff locations');
      return;
    }

    if (scheduledDate < minDate) {
      Alert.alert('Invalid Time', 'Please select a time at least 30 minutes from now.');
      return;
    }

    setIsLoading(true);
    try {
      const response = await api.post('/rides/schedule', {
        pickup,
        dropoff,
        pickupAddress,
        dropoffAddress,
        vehicleType: selectedVehicle,
        scheduledTime: scheduledDate.toISOString(),
        notes: notes.trim() || undefined,
      });

      Alert.alert(
        'Ride Scheduled!',
        `Your ride has been scheduled for ${formatDate(scheduledDate)} at ${formatTime(scheduledDate)}. We'll notify you when a driver is assigned.`,
        [
          {
            text: 'View Scheduled Rides',
            onPress: () => navigation.navigate('RideHistory', {}),
          },
          {
            text: 'OK',
            onPress: () => navigation.navigate('RiderTabs'),
          },
        ]
      );
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to schedule ride. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const getEstimateForVehicle = (vehicleType: string): RideEstimate | undefined => {
    return estimates.find((e) => e.vehicleType === vehicleType);
  };

  const formatScheduleTime = (date: Date): string => {
    const now = new Date();
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);

    if (date.toDateString() === now.toDateString()) {
      return `Today at ${formatTime(date)}`;
    } else if (date.toDateString() === tomorrow.toDateString()) {
      return `Tomorrow at ${formatTime(date)}`;
    }
    return `${formatDate(date)} at ${formatTime(date)}`;
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <Icon name="arrow-back" size={24} color="#1F2937" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Schedule a Ride</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Route Summary */}
        <View style={styles.routeCard}>
          <Text style={styles.sectionTitle}>Trip Details</Text>
          <View style={styles.routeContainer}>
            <View style={styles.routeIndicator}>
              <View style={styles.pickupDot} />
              <View style={styles.routeLine} />
              <View style={styles.dropoffDot} />
            </View>
            <View style={styles.routeAddresses}>
              <Text style={styles.addressText} numberOfLines={1}>
                {pickupAddress || 'Pickup location'}
              </Text>
              <Text style={styles.addressText} numberOfLines={1}>
                {dropoffAddress || 'Dropoff location'}
              </Text>
            </View>
          </View>
        </View>

        {/* Date & Time Selection */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>When do you want to ride?</Text>

          <View style={styles.dateTimeRow}>
            <TouchableOpacity
              style={styles.dateTimeButton}
              onPress={() => setShowDatePicker(true)}
            >
              <Icon name="calendar-outline" size={22} color="#007AFF" />
              <View style={styles.dateTimeInfo}>
                <Text style={styles.dateTimeLabel}>Date</Text>
                <Text style={styles.dateTimeValue}>{formatDate(scheduledDate)}</Text>
              </View>
              <Icon name="chevron-forward" size={18} color="#9CA3AF" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.dateTimeButton}
              onPress={() => setShowTimePicker(true)}
            >
              <Icon name="time-outline" size={22} color="#007AFF" />
              <View style={styles.dateTimeInfo}>
                <Text style={styles.dateTimeLabel}>Time</Text>
                <Text style={styles.dateTimeValue}>{formatTime(scheduledDate)}</Text>
              </View>
              <Icon name="chevron-forward" size={18} color="#9CA3AF" />
            </TouchableOpacity>
          </View>

          <View style={styles.scheduleSummary}>
            <Icon name="information-circle-outline" size={18} color="#6B7280" />
            <Text style={styles.scheduleSummaryText}>
              {formatScheduleTime(scheduledDate)}
            </Text>
          </View>
        </View>

        {/* Vehicle Selection */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Choose your ride</Text>

          {fetchingEstimates ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="small" color="#007AFF" />
              <Text style={styles.loadingText}>Getting estimates...</Text>
            </View>
          ) : (
            <View style={styles.vehicleList}>
              {VEHICLE_TYPES.map((vehicle) => {
                const estimate = getEstimateForVehicle(vehicle.id);
                const isSelected = selectedVehicle === vehicle.id;

                return (
                  <TouchableOpacity
                    key={vehicle.id}
                    style={[styles.vehicleCard, isSelected && styles.vehicleCardSelected]}
                    onPress={() => setSelectedVehicle(vehicle.id)}
                  >
                    <View style={styles.vehicleIconContainer}>
                      <Icon
                        name={vehicle.icon as any}
                        size={28}
                        color={isSelected ? '#007AFF' : '#6B7280'}
                      />
                    </View>
                    <View style={styles.vehicleInfo}>
                      <Text
                        style={[
                          styles.vehicleName,
                          isSelected && styles.vehicleNameSelected,
                        ]}
                      >
                        {vehicle.name}
                      </Text>
                      <Text style={styles.vehicleDescription}>{vehicle.description}</Text>
                    </View>
                    <View style={styles.vehiclePriceContainer}>
                      {estimate ? (
                        <>
                          <Text
                            style={[
                              styles.vehiclePrice,
                              isSelected && styles.vehiclePriceSelected,
                            ]}
                          >
                            {formatCurrency(estimate.estimatedFare)}
                          </Text>
                          <Text style={styles.vehicleDuration}>
                            ~{formatDuration(estimate.estimatedDuration)}
                          </Text>
                        </>
                      ) : (
                        <Text style={styles.vehicleUnavailable}>N/A</Text>
                      )}
                    </View>
                    {isSelected && (
                      <View style={styles.selectedIndicator}>
                        <Icon name="checkmark-circle" size={22} color="#007AFF" />
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>

        {/* Additional Notes */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Additional notes (optional)</Text>
          <TouchableOpacity
            style={styles.notesButton}
            onPress={() => {
              // Could open a modal or navigate to notes screen
              Alert.prompt(
                'Add Notes',
                'Any special instructions for your driver?',
                [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Save', onPress: (text) => setNotes(text || '') },
                ],
                'plain-text',
                notes
              );
            }}
          >
            <Icon name="create-outline" size={20} color="#6B7280" />
            <Text style={styles.notesText}>
              {notes || 'Add pickup instructions, luggage info, etc.'}
            </Text>
            <Icon name="chevron-forward" size={18} color="#9CA3AF" />
          </TouchableOpacity>
        </View>

        {/* Info Banner */}
        <View style={styles.infoBanner}>
          <Icon name="shield-checkmark-outline" size={20} color="#059669" />
          <Text style={styles.infoText}>
            You won't be charged until a driver is assigned. Free cancellation up to 30 minutes before pickup.
          </Text>
        </View>
      </ScrollView>

      {/* Bottom CTA */}
      <View style={styles.bottomContainer}>
        <View style={styles.pricePreview}>
          <Text style={styles.priceLabel}>Estimated fare</Text>
          <Text style={styles.priceValue}>
            {getEstimateForVehicle(selectedVehicle)
              ? formatCurrency(getEstimateForVehicle(selectedVehicle)!.estimatedFare)
              : '--'}
          </Text>
        </View>
        <TouchableOpacity
          style={[styles.scheduleButton, isLoading && styles.scheduleButtonDisabled]}
          onPress={handleScheduleRide}
          disabled={isLoading}
        >
          {isLoading ? (
            <ActivityIndicator color="#FFF" />
          ) : (
            <>
              <Icon name="calendar" size={20} color="#FFF" />
              <Text style={styles.scheduleButtonText}>Schedule Ride</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {/* Date Picker */}
      {showDatePicker && (
        <DateTimePicker
          value={scheduledDate}
          mode="date"
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          onChange={handleDateChange}
          minimumDate={minDate}
          maximumDate={maxDate}
        />
      )}

      {/* Time Picker */}
      {showTimePicker && (
        <DateTimePicker
          value={scheduledDate}
          mode="time"
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          onChange={handleTimeChange}
          minuteInterval={5}
        />
      )}
    </SafeAreaView>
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
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  backButton: {
    padding: 4,
  },
  headerTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: '600',
    color: '#1F2937',
    textAlign: 'center',
  },
  headerSpacer: {
    width: 32,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 120,
  },
  routeCard: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  sectionCard: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
    marginBottom: 16,
  },
  routeContainer: {
    flexDirection: 'row',
  },
  routeIndicator: {
    width: 20,
    alignItems: 'center',
    paddingVertical: 4,
  },
  pickupDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#22C55E',
  },
  routeLine: {
    flex: 1,
    width: 2,
    backgroundColor: '#E5E7EB',
    marginVertical: 4,
  },
  dropoffDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#EF4444',
  },
  routeAddresses: {
    flex: 1,
    marginLeft: 12,
    justifyContent: 'space-between',
    paddingVertical: 2,
    gap: 24,
  },
  addressText: {
    fontSize: 14,
    color: '#374151',
  },
  dateTimeRow: {
    gap: 12,
  },
  dateTimeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3F4F6',
    borderRadius: 12,
    padding: 14,
    marginBottom: 8,
  },
  dateTimeInfo: {
    flex: 1,
    marginLeft: 12,
  },
  dateTimeLabel: {
    fontSize: 12,
    color: '#6B7280',
  },
  dateTimeValue: {
    fontSize: 16,
    fontWeight: '500',
    color: '#1F2937',
    marginTop: 2,
  },
  scheduleSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EBF5FF',
    borderRadius: 8,
    padding: 12,
    gap: 8,
  },
  scheduleSummaryText: {
    fontSize: 14,
    color: '#1D4ED8',
    fontWeight: '500',
  },
  loadingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 8,
  },
  loadingText: {
    fontSize: 14,
    color: '#6B7280',
  },
  vehicleList: {
    gap: 12,
  },
  vehicleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    borderRadius: 12,
    padding: 14,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  vehicleCardSelected: {
    backgroundColor: '#EBF5FF',
    borderColor: '#007AFF',
  },
  vehicleIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  vehicleInfo: {
    flex: 1,
    marginLeft: 12,
  },
  vehicleName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
  },
  vehicleNameSelected: {
    color: '#007AFF',
  },
  vehicleDescription: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
  },
  vehiclePriceContainer: {
    alignItems: 'flex-end',
    marginRight: 8,
  },
  vehiclePrice: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
  },
  vehiclePriceSelected: {
    color: '#007AFF',
  },
  vehicleDuration: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
  },
  vehicleUnavailable: {
    fontSize: 14,
    color: '#9CA3AF',
  },
  selectedIndicator: {
    marginLeft: 8,
  },
  notesButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3F4F6',
    borderRadius: 12,
    padding: 14,
    gap: 12,
  },
  notesText: {
    flex: 1,
    fontSize: 14,
    color: '#6B7280',
  },
  infoBanner: {
    flexDirection: 'row',
    backgroundColor: '#ECFDF5',
    borderRadius: 12,
    padding: 14,
    gap: 12,
    alignItems: 'flex-start',
  },
  infoText: {
    flex: 1,
    fontSize: 13,
    color: '#047857',
    lineHeight: 18,
  },
  bottomContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFF',
    paddingHorizontal: 16,
    paddingVertical: 16,
    paddingBottom: Platform.OS === 'ios' ? 34 : 16,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  pricePreview: {
    flex: 1,
  },
  priceLabel: {
    fontSize: 12,
    color: '#6B7280',
  },
  priceValue: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#1F2937',
  },
  scheduleButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#007AFF',
    paddingVertical: 16,
    borderRadius: 12,
    gap: 8,
  },
  scheduleButtonDisabled: {
    opacity: 0.6,
  },
  scheduleButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFF',
  },
});
