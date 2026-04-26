import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  TextInput,
  Animated,
  Dimensions,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import { api } from '../../services/api';
import { formatCurrency, formatDuration, formatDistance } from '../../utils/format';

const { width } = Dimensions.get('window');

interface RideSummary {
  id: string;
  pickup: { address: string };
  dropoff: { address: string };
  actualFare: number;
  estimatedFare: number;
  tip?: number;
  distance: number;
  duration: number;
  paymentMethod: string;
  rider: {
    id: string;
    firstName: string;
    lastName: string;
    rating: number;
    profilePhoto?: string;
  };
  startedAt: string;
  completedAt: string;
  earnings: {
    baseFare: number;
    distanceFare: number;
    timeFare: number;
    tip: number;
    platformFee: number;
    netEarnings: number;
  };
}

export function RideCompleteScreen({ route, navigation }: any) {
  const { rideId } = route.params || {};
  const [rideSummary, setRideSummary] = useState<RideSummary | null>(null);
  const [rating, setRating] = useState(5);
  const [review, setReview] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [hasRated, setHasRated] = useState(false);

  const scaleAnim = useRef(new Animated.Value(0)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const earningsAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    loadRideSummary();

    // Entry animations
    Animated.sequence([
      Animated.timing(scaleAnim, {
        toValue: 1,
        duration: 500,
        useNativeDriver: true,
      }),
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 400,
          useNativeDriver: true,
        }),
        Animated.timing(earningsAnim, {
          toValue: 1,
          duration: 600,
          useNativeDriver: true,
        }),
      ]),
    ]).start();
  }, []);

  const loadRideSummary = async () => {
    try {
      const response = await api.get(`/rides/${rideId}/summary`);
      setRideSummary(response.data.ride);
    } catch (error) {
      console.error('Failed to load ride summary:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleRateRider = async () => {
    if (!rideSummary || isSubmitting || hasRated) return;

    setIsSubmitting(true);
    try {
      await api.post(`/rides/${rideId}/rate`, {
        rating,
        review: review.trim() || undefined,
        ratedBy: 'driver',
      });
      setHasRated(true);
    } catch (error) {
      console.error('Failed to submit rating:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDone = () => {
    navigation.reset({
      index: 0,
      routes: [{ name: 'DriverTabs' }],
    });
  };

  const renderStars = () => {
    return (
      <View style={styles.starsContainer}>
        {[1, 2, 3, 4, 5].map((star) => (
          <TouchableOpacity
            key={star}
            onPress={() => !hasRated && setRating(star)}
            style={styles.starButton}
            disabled={hasRated}
          >
            <Icon
              name={star <= rating ? 'star' : 'star-outline'}
              size={36}
              color={star <= rating ? '#FFD700' : '#DDD'}
            />
          </TouchableOpacity>
        ))}
      </View>
    );
  };

  const getPaymentIcon = (method: string) => {
    switch (method) {
      case 'cash':
        return 'cash-outline';
      case 'card':
        return 'card-outline';
      case 'wallet':
        return 'wallet-outline';
      default:
        return 'card-outline';
    }
  };

  if (isLoading || !rideSummary) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <Text style={styles.loadingText}>Loading ride summary...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Success Header */}
        <Animated.View
          style={[
            styles.successHeader,
            {
              transform: [{ scale: scaleAnim }],
            },
          ]}
        >
          <View style={styles.checkCircle}>
            <Icon name="checkmark" size={48} color="#FFF" />
          </View>
          <Text style={styles.successTitle}>Trip Completed!</Text>
          <Text style={styles.successSubtitle}>Great job on another successful ride</Text>
        </Animated.View>

        {/* Earnings Card */}
        <Animated.View
          style={[
            styles.earningsCard,
            {
              opacity: earningsAnim,
              transform: [
                {
                  translateY: earningsAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [20, 0],
                  }),
                },
              ],
            },
          ]}
        >
          <Text style={styles.earningsLabel}>You earned</Text>
          <Text style={styles.earningsAmount}>
            {formatCurrency(rideSummary.earnings.netEarnings)}
          </Text>

          {rideSummary.earnings.tip > 0 && (
            <View style={styles.tipBadge}>
              <Icon name="gift-outline" size={16} color="#22C55E" />
              <Text style={styles.tipText}>
                Includes {formatCurrency(rideSummary.earnings.tip)} tip
              </Text>
            </View>
          )}

          {/* Earnings Breakdown */}
          <View style={styles.earningsBreakdown}>
            <View style={styles.breakdownRow}>
              <Text style={styles.breakdownLabel}>Base fare</Text>
              <Text style={styles.breakdownValue}>
                {formatCurrency(rideSummary.earnings.baseFare)}
              </Text>
            </View>
            <View style={styles.breakdownRow}>
              <Text style={styles.breakdownLabel}>Distance ({formatDistance(rideSummary.distance)})</Text>
              <Text style={styles.breakdownValue}>
                {formatCurrency(rideSummary.earnings.distanceFare)}
              </Text>
            </View>
            <View style={styles.breakdownRow}>
              <Text style={styles.breakdownLabel}>Time ({formatDuration(rideSummary.duration)})</Text>
              <Text style={styles.breakdownValue}>
                {formatCurrency(rideSummary.earnings.timeFare)}
              </Text>
            </View>
            {rideSummary.earnings.tip > 0 && (
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>Tip</Text>
                <Text style={[styles.breakdownValue, styles.tipValue]}>
                  +{formatCurrency(rideSummary.earnings.tip)}
                </Text>
              </View>
            )}
            <View style={styles.breakdownDivider} />
            <View style={styles.breakdownRow}>
              <Text style={styles.breakdownLabel}>Platform fee</Text>
              <Text style={[styles.breakdownValue, styles.feeValue]}>
                -{formatCurrency(rideSummary.earnings.platformFee)}
              </Text>
            </View>
            <View style={styles.breakdownDivider} />
            <View style={styles.breakdownRow}>
              <Text style={styles.breakdownTotalLabel}>Net earnings</Text>
              <Text style={styles.breakdownTotalValue}>
                {formatCurrency(rideSummary.earnings.netEarnings)}
              </Text>
            </View>
          </View>
        </Animated.View>

        {/* Trip Summary */}
        <Animated.View style={[styles.tripCard, { opacity: fadeAnim }]}>
          <Text style={styles.sectionTitle}>Trip Summary</Text>

          <View style={styles.tripRoute}>
            <View style={styles.routePoint}>
              <View style={styles.greenDot} />
              <Text style={styles.routeAddress} numberOfLines={1}>
                {rideSummary.pickup.address}
              </Text>
            </View>
            <View style={styles.routeLine} />
            <View style={styles.routePoint}>
              <View style={styles.redDot} />
              <Text style={styles.routeAddress} numberOfLines={1}>
                {rideSummary.dropoff.address}
              </Text>
            </View>
          </View>

          <View style={styles.tripStats}>
            <View style={styles.statItem}>
              <Icon name="navigate-outline" size={20} color="#6B7280" />
              <Text style={styles.statValue}>{formatDistance(rideSummary.distance)}</Text>
              <Text style={styles.statLabel}>Distance</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statItem}>
              <Icon name="time-outline" size={20} color="#6B7280" />
              <Text style={styles.statValue}>{formatDuration(rideSummary.duration)}</Text>
              <Text style={styles.statLabel}>Duration</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statItem}>
              <Icon name={getPaymentIcon(rideSummary.paymentMethod)} size={20} color="#6B7280" />
              <Text style={styles.statValue}>
                {rideSummary.paymentMethod.charAt(0).toUpperCase() + rideSummary.paymentMethod.slice(1)}
              </Text>
              <Text style={styles.statLabel}>Payment</Text>
            </View>
          </View>
        </Animated.View>

        {/* Rate Rider */}
        <Animated.View style={[styles.ratingCard, { opacity: fadeAnim }]}>
          <Text style={styles.sectionTitle}>Rate your rider</Text>

          <View style={styles.riderInfo}>
            <View style={styles.riderAvatar}>
              <Text style={styles.riderInitial}>
                {rideSummary.rider.firstName.charAt(0)}
              </Text>
            </View>
            <View style={styles.riderDetails}>
              <Text style={styles.riderName}>
                {rideSummary.rider.firstName} {rideSummary.rider.lastName.charAt(0)}.
              </Text>
              <View style={styles.riderRating}>
                <Icon name="star" size={14} color="#FFD700" />
                <Text style={styles.riderRatingText}>
                  {rideSummary.rider.rating.toFixed(1)}
                </Text>
              </View>
            </View>
          </View>

          {renderStars()}

          {!hasRated && (
            <>
              <TextInput
                style={styles.reviewInput}
                placeholder="Add a comment (optional)"
                placeholderTextColor="#999"
                value={review}
                onChangeText={setReview}
                multiline
                maxLength={200}
              />
              <TouchableOpacity
                style={[styles.submitButton, isSubmitting && styles.submitButtonDisabled]}
                onPress={handleRateRider}
                disabled={isSubmitting}
              >
                <Text style={styles.submitButtonText}>
                  {isSubmitting ? 'Submitting...' : 'Submit Rating'}
                </Text>
              </TouchableOpacity>
            </>
          )}

          {hasRated && (
            <View style={styles.ratedMessage}>
              <Icon name="checkmark-circle" size={24} color="#22C55E" />
              <Text style={styles.ratedText}>Rating submitted!</Text>
            </View>
          )}
        </Animated.View>
      </ScrollView>

      {/* Done Button */}
      <View style={styles.bottomContainer}>
        <TouchableOpacity style={styles.doneButton} onPress={handleDone}>
          <Text style={styles.doneButtonText}>Done</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F9FAFB',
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
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 100,
  },
  successHeader: {
    alignItems: 'center',
    marginBottom: 24,
  },
  checkCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#22C55E',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  successTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#1F2937',
    marginBottom: 4,
  },
  successSubtitle: {
    fontSize: 14,
    color: '#6B7280',
  },
  earningsCard: {
    backgroundColor: '#1F2937',
    borderRadius: 20,
    padding: 24,
    marginBottom: 16,
  },
  earningsLabel: {
    fontSize: 14,
    color: '#9CA3AF',
    textAlign: 'center',
    marginBottom: 4,
  },
  earningsAmount: {
    fontSize: 44,
    fontWeight: 'bold',
    color: '#22C55E',
    textAlign: 'center',
    marginBottom: 8,
  },
  tipBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(34, 197, 94, 0.1)',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
    alignSelf: 'center',
    marginBottom: 20,
    gap: 6,
  },
  tipText: {
    fontSize: 13,
    color: '#22C55E',
    fontWeight: '500',
  },
  earningsBreakdown: {
    borderTopWidth: 1,
    borderTopColor: '#374151',
    paddingTop: 16,
  },
  breakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  breakdownLabel: {
    fontSize: 14,
    color: '#9CA3AF',
  },
  breakdownValue: {
    fontSize: 14,
    color: '#FFF',
    fontWeight: '500',
  },
  tipValue: {
    color: '#22C55E',
  },
  feeValue: {
    color: '#EF4444',
  },
  breakdownDivider: {
    height: 1,
    backgroundColor: '#374151',
    marginVertical: 8,
  },
  breakdownTotalLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFF',
  },
  breakdownTotalValue: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#22C55E',
  },
  tripCard: {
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
  tripRoute: {
    marginBottom: 16,
  },
  routePoint: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  greenDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#22C55E',
    marginRight: 12,
  },
  redDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#EF4444',
    marginRight: 12,
  },
  routeLine: {
    width: 2,
    height: 24,
    backgroundColor: '#E5E7EB',
    marginLeft: 4,
    marginVertical: 4,
  },
  routeAddress: {
    flex: 1,
    fontSize: 14,
    color: '#374151',
  },
  tripStats: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    paddingTop: 16,
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
  },
  statValue: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
    marginTop: 8,
  },
  statLabel: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
  },
  statDivider: {
    width: 1,
    backgroundColor: '#E5E7EB',
    marginHorizontal: 16,
  },
  ratingCard: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 16,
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
  riderInfo: {
    flexDirection: 'row',
    alignItems: 'center',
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
    fontSize: 20,
    fontWeight: 'bold',
    color: '#FFF',
  },
  riderDetails: {
    marginLeft: 12,
  },
  riderName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
  },
  riderRating: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  riderRatingText: {
    fontSize: 14,
    color: '#6B7280',
    marginLeft: 4,
  },
  starsContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginBottom: 16,
  },
  starButton: {
    padding: 4,
  },
  reviewInput: {
    backgroundColor: '#F3F4F6',
    borderRadius: 12,
    padding: 14,
    fontSize: 14,
    color: '#1F2937',
    minHeight: 80,
    textAlignVertical: 'top',
    marginBottom: 16,
  },
  submitButton: {
    backgroundColor: '#007AFF',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  submitButtonDisabled: {
    opacity: 0.6,
  },
  submitButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFF',
  },
  ratedMessage: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    gap: 8,
  },
  ratedText: {
    fontSize: 16,
    color: '#22C55E',
    fontWeight: '500',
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
    borderTopColor: '#F3F4F6',
  },
  doneButton: {
    backgroundColor: '#22C55E',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  doneButtonText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#FFF',
  },
});
