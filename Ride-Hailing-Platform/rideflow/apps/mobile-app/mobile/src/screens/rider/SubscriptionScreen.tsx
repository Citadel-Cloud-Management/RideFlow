import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  paymentService,
  SubscriptionPlan,
  ActiveSubscription,
  PaymentProvider,
} from '../../services/payment';

export function SubscriptionScreen({ navigation }: any) {
  const [loading, setLoading] = useState(true);
  const [subscribing, setSubscribing] = useState(false);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [activeSubscription, setActiveSubscription] = useState<ActiveSubscription | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [plansData, activeSub] = await Promise.all([
        paymentService.getSubscriptionPlans('rider'),
        paymentService.getActiveSubscription(),
      ]);
      setPlans(plansData);
      setActiveSubscription(activeSub);
    } catch (error) {
      console.error('Failed to load subscription data:', error);
      Alert.alert('Error', 'Failed to load subscription plans');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSubscribe = async (plan: SubscriptionPlan) => {
    try {
      setSubscribing(true);

      // Determine the best provider based on platform and plan
      let provider: PaymentProvider = 'stripe';

      if (Platform.OS === 'ios' && plan.appleProductId) {
        provider = 'apple_iap';
      } else if (Platform.OS === 'android' && plan.googleProductId) {
        provider = 'google_play';
      }

      // For native IAP, we would use the native purchase flow
      if (provider === 'apple_iap' || provider === 'google_play') {
        // Navigate to IAP purchase flow
        navigation.navigate('IAPPurchase', {
          productId: provider === 'apple_iap' ? plan.appleProductId : plan.googleProductId,
          planId: plan.id,
          isSubscription: true,
        });
        return;
      }

      // For web payments (Stripe, PayPal), create a checkout session
      const session = await paymentService.subscribe({
        planId: plan.id,
        provider,
        returnUrl: 'rideflow://subscription/success',
        cancelUrl: 'rideflow://subscription/cancel',
      });

      if (session.sessionUrl) {
        // Open the checkout URL in a webview or browser
        navigation.navigate('WebCheckout', {
          url: session.sessionUrl,
          title: `Subscribe to ${plan.name}`,
        });
      } else if (session.clientSecret) {
        // Use Stripe payment sheet
        navigation.navigate('StripeCheckout', {
          clientSecret: session.clientSecret,
          planName: plan.name,
        });
      }
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to start subscription');
    } finally {
      setSubscribing(false);
    }
  };

  const handleCancelSubscription = () => {
    if (!activeSubscription) return;

    Alert.alert(
      'Cancel Subscription',
      'Are you sure you want to cancel your subscription? You will continue to have access until the end of your current billing period.',
      [
        { text: 'Keep Subscription', style: 'cancel' },
        {
          text: 'Cancel Subscription',
          style: 'destructive',
          onPress: async () => {
            try {
              await paymentService.cancelSubscription(activeSubscription.id);
              setActiveSubscription(prev =>
                prev ? { ...prev, cancelAtPeriodEnd: true } : null
              );
              Alert.alert(
                'Subscription Cancelled',
                'Your subscription will end at the end of the current billing period.'
              );
            } catch (error: any) {
              Alert.alert('Error', error.message || 'Failed to cancel subscription');
            }
          },
        },
      ]
    );
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString();
  };

  const formatPrice = (plan: SubscriptionPlan) => {
    const price = plan.price.toFixed(2);
    const currency = plan.currency;
    const interval = plan.billingInterval === 'yearly' ? 'year' :
                     plan.billingInterval === 'weekly' ? 'week' : 'month';
    return `${currency} ${price}/${interval}`;
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#2E7D32" />
          <Text style={styles.loadingText}>Loading subscription plans...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView style={styles.scrollView}>
        {/* Active Subscription */}
        {activeSubscription && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Your Subscription</Text>
            <View style={styles.activeSubCard}>
              <View style={styles.activeSubHeader}>
                <Text style={styles.activeSubTitle}>
                  {plans.find(p => p.id === activeSubscription.planId)?.name || 'Premium'}
                </Text>
                <View style={[
                  styles.statusBadge,
                  activeSubscription.status === 'active' && styles.statusActive,
                  activeSubscription.cancelAtPeriodEnd && styles.statusCancelling,
                ]}>
                  <Text style={styles.statusText}>
                    {activeSubscription.cancelAtPeriodEnd ? 'Cancelling' : activeSubscription.status}
                  </Text>
                </View>
              </View>
              <Text style={styles.activeSubPeriod}>
                Current period: {formatDate(activeSubscription.currentPeriodStart)} - {formatDate(activeSubscription.currentPeriodEnd)}
              </Text>
              {activeSubscription.cancelAtPeriodEnd ? (
                <Text style={styles.cancelNotice}>
                  Your subscription will end on {formatDate(activeSubscription.currentPeriodEnd)}
                </Text>
              ) : (
                <TouchableOpacity
                  style={styles.cancelButton}
                  onPress={handleCancelSubscription}
                >
                  <Text style={styles.cancelButtonText}>Cancel Subscription</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        {/* Available Plans */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            {activeSubscription ? 'Change Plan' : 'Choose a Plan'}
          </Text>

          {plans.map(plan => {
            const isCurrentPlan = activeSubscription?.planId === plan.id;
            const isSelected = selectedPlan === plan.id;

            return (
              <TouchableOpacity
                key={plan.id}
                style={[
                  styles.planCard,
                  isSelected && styles.planCardSelected,
                  isCurrentPlan && styles.planCardCurrent,
                ]}
                onPress={() => setSelectedPlan(plan.id)}
                disabled={isCurrentPlan}
              >
                {isCurrentPlan && (
                  <View style={styles.currentPlanBadge}>
                    <Text style={styles.currentPlanBadgeText}>Current</Text>
                  </View>
                )}

                <View style={styles.planHeader}>
                  <Text style={styles.planTier}>{plan.tier.toUpperCase()}</Text>
                  <Text style={styles.planPrice}>{formatPrice(plan)}</Text>
                </View>

                <Text style={styles.planName}>{plan.name}</Text>
                {plan.description && (
                  <Text style={styles.planDescription}>{plan.description}</Text>
                )}

                {/* Features */}
                {plan.features && (
                  <View style={styles.featuresContainer}>
                    {plan.features.discount_percent && (
                      <Text style={styles.featureItem}>
                        ✓ {plan.features.discount_percent}% off all rides
                      </Text>
                    )}
                    {plan.features.surge_cap && (
                      <Text style={styles.featureItem}>
                        ✓ Surge capped at {plan.features.surge_cap}x
                      </Text>
                    )}
                    {plan.features.priority_matching && (
                      <Text style={styles.featureItem}>
                        ✓ Priority driver matching
                      </Text>
                    )}
                    {plan.features.max_free_cancels > 0 && (
                      <Text style={styles.featureItem}>
                        ✓ {plan.features.max_free_cancels} free cancellations/month
                      </Text>
                    )}
                  </View>
                )}

                {!isCurrentPlan && isSelected && (
                  <TouchableOpacity
                    style={styles.subscribeButton}
                    onPress={() => handleSubscribe(plan)}
                    disabled={subscribing}
                  >
                    {subscribing ? (
                      <ActivityIndicator color="#FFF" />
                    ) : (
                      <Text style={styles.subscribeButtonText}>
                        {activeSubscription ? 'Switch to this plan' : 'Subscribe'}
                      </Text>
                    )}
                  </TouchableOpacity>
                )}
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Info */}
        <View style={styles.infoSection}>
          <Text style={styles.infoTitle}>Subscription Benefits</Text>
          <Text style={styles.infoText}>
            • All subscriptions include access to premium features{'\n'}
            • Cancel anytime - no long-term commitment{'\n'}
            • Automatic renewal at the end of each period{'\n'}
            • Savings applied automatically to all eligible rides
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  scrollView: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 12,
    fontSize: 16,
    color: '#666',
  },
  section: {
    marginTop: 16,
    backgroundColor: '#FFF',
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: '#333',
    marginBottom: 16,
  },
  // Active Subscription
  activeSubCard: {
    backgroundColor: '#E8F5E9',
    borderRadius: 12,
    padding: 16,
  },
  activeSubHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  activeSubTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#2E7D32',
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: '#666',
  },
  statusActive: {
    backgroundColor: '#2E7D32',
  },
  statusCancelling: {
    backgroundColor: '#FF9800',
  },
  statusText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  activeSubPeriod: {
    fontSize: 14,
    color: '#666',
    marginBottom: 12,
  },
  cancelNotice: {
    fontSize: 14,
    color: '#FF9800',
    fontStyle: 'italic',
  },
  cancelButton: {
    marginTop: 8,
    paddingVertical: 8,
  },
  cancelButtonText: {
    color: '#D32F2F',
    fontSize: 14,
    fontWeight: '500',
  },
  // Plan Cards
  planCard: {
    backgroundColor: '#FAFAFA',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 2,
    borderColor: '#E0E0E0',
  },
  planCardSelected: {
    borderColor: '#2E7D32',
    backgroundColor: '#F1F8E9',
  },
  planCardCurrent: {
    borderColor: '#2E7D32',
    opacity: 0.7,
  },
  currentPlanBadge: {
    position: 'absolute',
    top: -10,
    right: 16,
    backgroundColor: '#2E7D32',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  currentPlanBadgeText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: '600',
  },
  planHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  planTier: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2E7D32',
    letterSpacing: 1,
  },
  planPrice: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
  },
  planName: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
    marginBottom: 4,
  },
  planDescription: {
    fontSize: 14,
    color: '#666',
    marginBottom: 12,
  },
  featuresContainer: {
    marginTop: 8,
  },
  featureItem: {
    fontSize: 14,
    color: '#333',
    marginBottom: 6,
  },
  subscribeButton: {
    backgroundColor: '#2E7D32',
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 16,
  },
  subscribeButtonText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '600',
  },
  // Info
  infoSection: {
    padding: 20,
    marginTop: 8,
    marginBottom: 32,
  },
  infoTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 8,
  },
  infoText: {
    fontSize: 14,
    color: '#666',
    lineHeight: 22,
  },
});
