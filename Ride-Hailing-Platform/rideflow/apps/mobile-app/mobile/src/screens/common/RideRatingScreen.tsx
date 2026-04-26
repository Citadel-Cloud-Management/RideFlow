import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  TextInput,
  ScrollView,
  Animated,
  Platform,
  KeyboardAvoidingView,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import { api } from '../../services/api';
import { useRideStore } from '../../store/rideStore';

interface RideCompletionData {
  id: string;
  actualFare: number;
  estimatedFare: number;
  distance: number;
  duration: number;
  pickupAddress: string;
  dropoffAddress: string;
  paymentMethod: string;
  driver?: {
    id: string;
    firstName: string;
    lastName: string;
    rating: number;
    vehicle: {
      make: string;
      model: string;
      color: string;
      licensePlate: string;
    };
  };
  rider?: {
    id: string;
    firstName: string;
    lastName: string;
    rating: number;
  };
}

const QUICK_FEEDBACK_OPTIONS = {
  rider: [
    { id: 'clean_car', label: 'Clean car', icon: 'sparkles-outline' },
    { id: 'safe_driving', label: 'Safe driving', icon: 'shield-checkmark-outline' },
    { id: 'friendly', label: 'Friendly', icon: 'happy-outline' },
    { id: 'good_navigation', label: 'Good navigation', icon: 'navigate-outline' },
    { id: 'on_time', label: 'On time', icon: 'time-outline' },
    { id: 'great_conversation', label: 'Great conversation', icon: 'chatbubbles-outline' },
  ],
  driver: [
    { id: 'polite', label: 'Polite', icon: 'happy-outline' },
    { id: 'on_time', label: 'On time', icon: 'time-outline' },
    { id: 'good_directions', label: 'Good directions', icon: 'compass-outline' },
    { id: 'clean_trip', label: 'Clean trip', icon: 'sparkles-outline' },
    { id: 'respectful', label: 'Respectful', icon: 'heart-outline' },
  ],
};

export function RideRatingScreen({ route, navigation }: any) {
  const { rideId, userType = 'rider' } = route.params || {};
  const [ride, setRide] = useState<RideCompletionData | null>(null);
  const [rating, setRating] = useState(0);
  const [selectedFeedback, setSelectedFeedback] = useState<string[]>([]);
  const [review, setReview] = useState('');
  const [tipAmount, setTipAmount] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(50)).current;
  const starAnims = useRef([...Array(5)].map(() => new Animated.Value(0))).current;

  const { rateRide } = useRideStore();

  useEffect(() => {
    loadRideData();

    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 500,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 500,
        useNativeDriver: true,
      }),
    ]).start();
  }, []);

  useEffect(() => {
    // Animate stars when rating changes
    starAnims.forEach((anim, index) => {
      Animated.spring(anim, {
        toValue: index < rating ? 1 : 0,
        useNativeDriver: true,
        tension: 100,
        friction: 8,
      }).start();
    });
  }, [rating]);

  const loadRideData = async () => {
    try {
      setIsLoading(true);
      const response = await api.get(`/rides/${rideId}`);
      setRide(response.data.ride);
    } catch (error) {
      console.error('Failed to load ride data:', error);
      Alert.alert('Error', 'Failed to load ride details');
    } finally {
      setIsLoading(false);
    }
  };

  const handleStarPress = (starIndex: number) => {
    setRating(starIndex + 1);
  };

  const toggleFeedback = (feedbackId: string) => {
    setSelectedFeedback((prev) =>
      prev.includes(feedbackId)
        ? prev.filter((id) => id !== feedbackId)
        : [...prev, feedbackId]
    );
  };

  const handleSubmit = async () => {
    if (rating === 0) {
      Alert.alert('Rating Required', 'Please select a rating');
      return;
    }

    setIsSubmitting(true);
    try {
      await rateRide(rideId, rating, review);

      // Submit tip if applicable
      if (tipAmount && tipAmount > 0 && userType === 'rider') {
        await api.post(`/rides/${rideId}/tip`, { amount: tipAmount });
      }

      // Navigate based on user type
      if (userType === 'rider') {
        navigation.reset({
          index: 0,
          routes: [{ name: 'RiderTabs' }],
        });
      } else {
        navigation.reset({
          index: 0,
          routes: [{ name: 'DriverTabs' }],
        });
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to submit rating. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSkip = () => {
    if (userType === 'rider') {
      navigation.reset({
        index: 0,
        routes: [{ name: 'RiderTabs' }],
      });
    } else {
      navigation.reset({
        index: 0,
        routes: [{ name: 'DriverTabs' }],
      });
    }
  };

  const formatDuration = (minutes: number) => {
    if (minutes < 60) return `${Math.round(minutes)} min`;
    const hours = Math.floor(minutes / 60);
    const mins = Math.round(minutes % 60);
    return `${hours}h ${mins}m`;
  };

  const person = userType === 'rider' ? ride?.driver : ride?.rider;
  const feedbackOptions = QUICK_FEEDBACK_OPTIONS[userType as keyof typeof QUICK_FEEDBACK_OPTIONS];

  if (isLoading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <Text style={styles.loadingText}>Loading...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <Animated.View
            style={[
              styles.content,
              {
                opacity: fadeAnim,
                transform: [{ translateY: slideAnim }],
              },
            ]}
          >
            {/* Trip Complete Header */}
            <View style={styles.header}>
              <View style={styles.checkCircle}>
                <Icon name="checkmark" size={40} color="#FFF" />
              </View>
              <Text style={styles.headerTitle}>Trip Complete!</Text>
              <Text style={styles.headerSubtitle}>
                {userType === 'rider'
                  ? 'How was your ride?'
                  : 'How was your passenger?'}
              </Text>
            </View>

            {/* Trip Summary */}
            {ride && (
              <View style={styles.tripSummary}>
                <View style={styles.fareSection}>
                  <Text style={styles.fareLabel}>Trip Fare</Text>
                  <Text style={styles.fareAmount}>
                    ₦{(ride.actualFare || ride.estimatedFare).toLocaleString()}
                  </Text>
                </View>
                <View style={styles.tripDetails}>
                  <View style={styles.tripDetail}>
                    <Icon name="navigate-outline" size={16} color="#666" />
                    <Text style={styles.tripDetailText}>
                      {ride.distance.toFixed(1)} km
                    </Text>
                  </View>
                  <View style={styles.tripDetail}>
                    <Icon name="time-outline" size={16} color="#666" />
                    <Text style={styles.tripDetailText}>
                      {formatDuration(ride.duration)}
                    </Text>
                  </View>
                  <View style={styles.tripDetail}>
                    <Icon
                      name={
                        ride.paymentMethod === 'cash'
                          ? 'cash-outline'
                          : 'card-outline'
                      }
                      size={16}
                      color="#666"
                    />
                    <Text style={styles.tripDetailText}>
                      {ride.paymentMethod.charAt(0).toUpperCase() +
                        ride.paymentMethod.slice(1)}
                    </Text>
                  </View>
                </View>
              </View>
            )}

            {/* Person to Rate */}
            {person && (
              <View style={styles.personSection}>
                <View style={styles.personAvatar}>
                  <Text style={styles.personInitial}>
                    {person.firstName.charAt(0)}
                  </Text>
                </View>
                <Text style={styles.personName}>
                  {person.firstName} {person.lastName.charAt(0)}.
                </Text>
                {userType === 'rider' && ride?.driver?.vehicle && (
                  <Text style={styles.vehicleInfo}>
                    {ride.driver.vehicle.color} {ride.driver.vehicle.make}{' '}
                    {ride.driver.vehicle.model}
                  </Text>
                )}
              </View>
            )}

            {/* Star Rating */}
            <View style={styles.ratingSection}>
              <View style={styles.starsContainer}>
                {[...Array(5)].map((_, index) => (
                  <TouchableOpacity
                    key={index}
                    onPress={() => handleStarPress(index)}
                    activeOpacity={0.7}
                  >
                    <Animated.View
                      style={{
                        transform: [
                          {
                            scale: starAnims[index].interpolate({
                              inputRange: [0, 1],
                              outputRange: [1, 1.2],
                            }),
                          },
                        ],
                      }}
                    >
                      <Icon
                        name={index < rating ? 'star' : 'star-outline'}
                        size={48}
                        color={index < rating ? '#FFD700' : '#DDD'}
                      />
                    </Animated.View>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.ratingText}>
                {rating === 0
                  ? 'Tap to rate'
                  : rating === 5
                  ? 'Excellent!'
                  : rating === 4
                  ? 'Great!'
                  : rating === 3
                  ? 'Good'
                  : rating === 2
                  ? 'Fair'
                  : 'Poor'}
              </Text>
            </View>

            {/* Quick Feedback */}
            {rating > 0 && (
              <View style={styles.feedbackSection}>
                <Text style={styles.feedbackTitle}>What went well?</Text>
                <View style={styles.feedbackGrid}>
                  {feedbackOptions.map((option) => (
                    <TouchableOpacity
                      key={option.id}
                      style={[
                        styles.feedbackChip,
                        selectedFeedback.includes(option.id) &&
                          styles.feedbackChipSelected,
                      ]}
                      onPress={() => toggleFeedback(option.id)}
                    >
                      <Icon
                        name={option.icon}
                        size={16}
                        color={
                          selectedFeedback.includes(option.id)
                            ? '#FFF'
                            : '#333'
                        }
                      />
                      <Text
                        style={[
                          styles.feedbackChipText,
                          selectedFeedback.includes(option.id) &&
                            styles.feedbackChipTextSelected,
                        ]}
                      >
                        {option.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}

            {/* Review Input */}
            {rating > 0 && (
              <View style={styles.reviewSection}>
                <Text style={styles.reviewLabel}>Additional comments (optional)</Text>
                <TextInput
                  style={styles.reviewInput}
                  placeholder="Share your experience..."
                  placeholderTextColor="#999"
                  multiline
                  numberOfLines={3}
                  maxLength={500}
                  value={review}
                  onChangeText={setReview}
                />
                <Text style={styles.charCount}>{review.length}/500</Text>
              </View>
            )}

            {/* Tip Section (Rider only) */}
            {userType === 'rider' && rating >= 4 && (
              <View style={styles.tipSection}>
                <Text style={styles.tipTitle}>Add a tip?</Text>
                <View style={styles.tipOptions}>
                  {[100, 200, 500, 1000].map((amount) => (
                    <TouchableOpacity
                      key={amount}
                      style={[
                        styles.tipButton,
                        tipAmount === amount && styles.tipButtonSelected,
                      ]}
                      onPress={() =>
                        setTipAmount(tipAmount === amount ? null : amount)
                      }
                    >
                      <Text
                        style={[
                          styles.tipButtonText,
                          tipAmount === amount && styles.tipButtonTextSelected,
                        ]}
                      >
                        ₦{amount}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                {tipAmount && (
                  <Text style={styles.tipNote}>
                    100% of tips go to your driver
                  </Text>
                )}
              </View>
            )}
          </Animated.View>
        </ScrollView>

        {/* Action Buttons */}
        <View style={styles.bottomButtons}>
          <TouchableOpacity
            style={styles.skipButton}
            onPress={handleSkip}
            disabled={isSubmitting}
          >
            <Text style={styles.skipButtonText}>Skip</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.submitButton,
              rating === 0 && styles.submitButtonDisabled,
            ]}
            onPress={handleSubmit}
            disabled={rating === 0 || isSubmitting}
          >
            <Text style={styles.submitButtonText}>
              {isSubmitting
                ? 'Submitting...'
                : tipAmount
                ? `Submit & Tip ₦${tipAmount}`
                : 'Submit Rating'}
            </Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFF',
  },
  keyboardView: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    fontSize: 16,
    color: '#666',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 100,
  },
  content: {
    padding: 20,
  },
  header: {
    alignItems: 'center',
    marginBottom: 24,
  },
  checkCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#34C759',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#1A1A1A',
    marginBottom: 8,
  },
  headerSubtitle: {
    fontSize: 16,
    color: '#666',
  },
  tripSummary: {
    backgroundColor: '#F8F9FA',
    borderRadius: 16,
    padding: 16,
    marginBottom: 24,
  },
  fareSection: {
    alignItems: 'center',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E0E0E0',
    marginBottom: 12,
  },
  fareLabel: {
    fontSize: 14,
    color: '#666',
    marginBottom: 4,
  },
  fareAmount: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#1A1A1A',
  },
  tripDetails: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  tripDetail: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  tripDetailText: {
    fontSize: 14,
    color: '#666',
    marginLeft: 6,
  },
  personSection: {
    alignItems: 'center',
    marginBottom: 24,
  },
  personAvatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#007AFF',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  personInitial: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#FFF',
  },
  personName: {
    fontSize: 20,
    fontWeight: '600',
    color: '#1A1A1A',
    marginBottom: 4,
  },
  vehicleInfo: {
    fontSize: 14,
    color: '#666',
  },
  ratingSection: {
    alignItems: 'center',
    marginBottom: 24,
  },
  starsContainer: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  ratingText: {
    fontSize: 16,
    color: '#666',
    fontWeight: '500',
  },
  feedbackSection: {
    marginBottom: 24,
  },
  feedbackTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1A1A1A',
    marginBottom: 12,
  },
  feedbackGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  feedbackChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: '#F5F5F5',
    gap: 6,
  },
  feedbackChipSelected: {
    backgroundColor: '#007AFF',
  },
  feedbackChipText: {
    fontSize: 14,
    color: '#333',
  },
  feedbackChipTextSelected: {
    color: '#FFF',
  },
  reviewSection: {
    marginBottom: 24,
  },
  reviewLabel: {
    fontSize: 14,
    color: '#666',
    marginBottom: 8,
  },
  reviewInput: {
    backgroundColor: '#F8F9FA',
    borderRadius: 12,
    padding: 14,
    fontSize: 16,
    color: '#333',
    minHeight: 100,
    textAlignVertical: 'top',
  },
  charCount: {
    fontSize: 12,
    color: '#999',
    textAlign: 'right',
    marginTop: 4,
  },
  tipSection: {
    marginBottom: 24,
    alignItems: 'center',
  },
  tipTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1A1A1A',
    marginBottom: 12,
  },
  tipOptions: {
    flexDirection: 'row',
    gap: 12,
  },
  tipButton: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 25,
    backgroundColor: '#F5F5F5',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  tipButtonSelected: {
    backgroundColor: '#E8F5E9',
    borderColor: '#34C759',
  },
  tipButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  tipButtonTextSelected: {
    color: '#34C759',
  },
  tipNote: {
    fontSize: 12,
    color: '#34C759',
    marginTop: 12,
  },
  bottomButtons: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    padding: 16,
    paddingBottom: Platform.OS === 'ios' ? 34 : 16,
    backgroundColor: '#FFF',
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
    gap: 12,
  },
  skipButton: {
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderRadius: 12,
    backgroundColor: '#F5F5F5',
  },
  skipButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#666',
  },
  submitButton: {
    flex: 1,
    paddingVertical: 16,
    borderRadius: 12,
    backgroundColor: '#007AFF',
    alignItems: 'center',
  },
  submitButtonDisabled: {
    backgroundColor: '#CCC',
  },
  submitButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFF',
  },
});
