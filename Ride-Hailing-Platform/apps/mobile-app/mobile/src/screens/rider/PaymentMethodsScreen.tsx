import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  RefreshControl,
  Platform,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  paymentService,
  PaymentMethod,
  Wallet,
  ProvidersInfo,
} from '../../services/payment';

// Icons - you can replace with your preferred icon library
const CreditCardIcon = () => <Text style={styles.icon}>💳</Text>;
const BankIcon = () => <Text style={styles.icon}>🏦</Text>;
const WalletIcon = () => <Text style={styles.icon}>👛</Text>;
const ApplePayIcon = () => <Text style={styles.icon}>🍎</Text>;
const GooglePayIcon = () => <Text style={styles.icon}>🟢</Text>;
const PayPalIcon = () => <Text style={styles.icon}>🅿️</Text>;
const AddIcon = () => <Text style={styles.iconAdd}>+</Text>;
const CheckIcon = () => <Text style={styles.checkIcon}>✓</Text>;
const TrashIcon = () => <Text style={styles.trashIcon}>🗑</Text>;

export function PaymentMethodsScreen({ navigation }: any) {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [providers, setProviders] = useState<ProvidersInfo | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [methods, walletData, providersData] = await Promise.all([
        paymentService.getPaymentMethods(),
        paymentService.getWallet(),
        paymentService.getProviders(),
      ]);
      setPaymentMethods(methods);
      setWallet(walletData);
      setProviders(providersData);
    } catch (error: any) {
      console.error('Failed to load payment data:', error);
      Alert.alert('Error', 'Failed to load payment methods');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  const handleAddCard = async () => {
    try {
      // Use Stripe to add a card
      const stripeEnabled = providers?.gateways.find(g => g.id === 'stripe')?.enabled;

      if (stripeEnabled) {
        // Create setup intent for Stripe
        const { clientSecret } = await paymentService.createStripeSetupIntent();

        // Navigate to card input screen with clientSecret
        // Or integrate with @stripe/stripe-react-native
        navigation.navigate('AddCard', { clientSecret });
      } else {
        Alert.alert('Not Available', 'Card payments are not currently available');
      }
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to initialize card setup');
    }
  };

  const handleAddPayPal = async () => {
    try {
      const paypalEnabled = providers?.gateways.find(g => g.id === 'paypal')?.enabled;

      if (paypalEnabled) {
        // Get PayPal client token and launch PayPal flow
        const { clientToken } = await paymentService.getPayPalClientToken();
        navigation.navigate('AddPayPal', { clientToken });
      } else {
        Alert.alert('Not Available', 'PayPal is not currently available');
      }
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to initialize PayPal');
    }
  };

  const handleAddAfricanPayment = async (provider: 'flutterwave' | 'paystack') => {
    try {
      const providerInfo = providers?.gateways.find(g => g.id === provider);

      if (providerInfo?.enabled) {
        // Navigate to African payment provider screen
        navigation.navigate('AddAfricanPayment', { provider });
      } else {
        Alert.alert('Not Available', `${provider} is not currently available in your region`);
      }
    } catch (error: any) {
      Alert.alert('Error', error.message);
    }
  };

  const handleSetDefault = async (method: PaymentMethod) => {
    try {
      await paymentService.setDefaultPaymentMethod(method.id);
      // Update local state
      setPaymentMethods(prev =>
        prev.map(m => ({
          ...m,
          isDefault: m.id === method.id,
        }))
      );
    } catch (error: any) {
      Alert.alert('Error', 'Failed to set default payment method');
    }
  };

  const handleDelete = async (method: PaymentMethod) => {
    Alert.alert(
      'Delete Payment Method',
      `Are you sure you want to remove this ${method.type}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await paymentService.deletePaymentMethod(method.id);
              setPaymentMethods(prev => prev.filter(m => m.id !== method.id));
            } catch (error: any) {
              Alert.alert('Error', 'Failed to delete payment method');
            }
          },
        },
      ]
    );
  };

  const handleTopUpWallet = () => {
    navigation.navigate('TopUpWallet');
  };

  const getMethodIcon = (method: PaymentMethod) => {
    switch (method.type) {
      case 'card':
        return <CreditCardIcon />;
      case 'bank_account':
        return <BankIcon />;
      case 'paypal':
        return <PayPalIcon />;
      case 'apple_pay':
        return <ApplePayIcon />;
      case 'google_pay':
        return <GooglePayIcon />;
      case 'wallet':
        return <WalletIcon />;
      default:
        return <CreditCardIcon />;
    }
  };

  const getCardBrandDisplay = (brand?: string) => {
    switch (brand?.toLowerCase()) {
      case 'visa':
        return 'Visa';
      case 'mastercard':
        return 'Mastercard';
      case 'amex':
        return 'American Express';
      case 'discover':
        return 'Discover';
      default:
        return brand || 'Card';
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#2E7D32" />
          <Text style={styles.loadingText}>Loading payment methods...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        style={styles.scrollView}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {/* Wallet Section */}
        {wallet && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Wallet</Text>
            <View style={styles.walletCard}>
              <View style={styles.walletInfo}>
                <WalletIcon />
                <View style={styles.walletDetails}>
                  <Text style={styles.walletBalance}>
                    {wallet.currency} {wallet.balance.toFixed(2)}
                  </Text>
                  {wallet.coins > 0 && (
                    <Text style={styles.walletCoins}>
                      {wallet.coins} coins {wallet.bonusCoins > 0 && `(+${wallet.bonusCoins} bonus)`}
                    </Text>
                  )}
                </View>
              </View>
              <TouchableOpacity style={styles.topUpButton} onPress={handleTopUpWallet}>
                <Text style={styles.topUpButtonText}>Top Up</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Payment Methods Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Payment Methods</Text>

          {paymentMethods.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyStateText}>No payment methods added yet</Text>
            </View>
          ) : (
            paymentMethods.map(method => (
              <View key={method.id} style={styles.methodCard}>
                <TouchableOpacity
                  style={styles.methodInfo}
                  onPress={() => handleSetDefault(method)}
                >
                  {getMethodIcon(method)}
                  <View style={styles.methodDetails}>
                    <Text style={styles.methodTitle}>
                      {method.type === 'card'
                        ? `${getCardBrandDisplay(method.brand)} •••• ${method.lastFour}`
                        : method.type === 'bank_account'
                        ? `${method.bankName || 'Bank'} •••• ${method.lastFour}`
                        : method.type === 'paypal'
                        ? 'PayPal'
                        : method.type}
                    </Text>
                    {method.type === 'card' && method.expMonth && method.expYear && (
                      <Text style={styles.methodSubtitle}>
                        Expires {method.expMonth}/{method.expYear}
                      </Text>
                    )}
                    {method.isDefault && (
                      <View style={styles.defaultBadge}>
                        <Text style={styles.defaultBadgeText}>Default</Text>
                      </View>
                    )}
                  </View>
                </TouchableOpacity>
                <View style={styles.methodActions}>
                  {!method.isDefault && (
                    <TouchableOpacity
                      style={styles.actionButton}
                      onPress={() => handleSetDefault(method)}
                    >
                      <CheckIcon />
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    style={styles.actionButton}
                    onPress={() => handleDelete(method)}
                  >
                    <TrashIcon />
                  </TouchableOpacity>
                </View>
              </View>
            ))
          )}
        </View>

        {/* Add Payment Methods Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Add Payment Method</Text>

          {/* Card */}
          {providers?.gateways.find(g => g.id === 'stripe')?.enabled && (
            <TouchableOpacity style={styles.addMethodCard} onPress={handleAddCard}>
              <CreditCardIcon />
              <Text style={styles.addMethodText}>Add Credit or Debit Card</Text>
              <AddIcon />
            </TouchableOpacity>
          )}

          {/* Apple Pay (iOS only) */}
          {Platform.OS === 'ios' && providers?.iap.ios && (
            <TouchableOpacity style={styles.addMethodCard} onPress={() => {}}>
              <ApplePayIcon />
              <Text style={styles.addMethodText}>Apple Pay</Text>
              <AddIcon />
            </TouchableOpacity>
          )}

          {/* Google Pay (Android only) */}
          {Platform.OS === 'android' && providers?.iap.android && (
            <TouchableOpacity style={styles.addMethodCard} onPress={() => {}}>
              <GooglePayIcon />
              <Text style={styles.addMethodText}>Google Pay</Text>
              <AddIcon />
            </TouchableOpacity>
          )}

          {/* PayPal */}
          {providers?.gateways.find(g => g.id === 'paypal')?.enabled && (
            <TouchableOpacity style={styles.addMethodCard} onPress={handleAddPayPal}>
              <PayPalIcon />
              <Text style={styles.addMethodText}>PayPal</Text>
              <AddIcon />
            </TouchableOpacity>
          )}

          {/* Flutterwave (African markets) */}
          {providers?.gateways.find(g => g.id === 'flutterwave')?.enabled && (
            <TouchableOpacity
              style={styles.addMethodCard}
              onPress={() => handleAddAfricanPayment('flutterwave')}
            >
              <BankIcon />
              <Text style={styles.addMethodText}>Flutterwave (Card, Bank, Mobile Money)</Text>
              <AddIcon />
            </TouchableOpacity>
          )}

          {/* Paystack (Nigerian market) */}
          {providers?.gateways.find(g => g.id === 'paystack')?.enabled && (
            <TouchableOpacity
              style={styles.addMethodCard}
              onPress={() => handleAddAfricanPayment('paystack')}
            >
              <BankIcon />
              <Text style={styles.addMethodText}>Paystack (Card, Bank, USSD)</Text>
              <AddIcon />
            </TouchableOpacity>
          )}
        </View>

        {/* Subscription Link */}
        <TouchableOpacity
          style={styles.subscriptionLink}
          onPress={() => navigation.navigate('Subscription')}
        >
          <Text style={styles.subscriptionLinkText}>Manage Subscription</Text>
          <Text style={styles.subscriptionArrow}>→</Text>
        </TouchableOpacity>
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
    paddingVertical: 12,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
    marginBottom: 12,
  },
  // Wallet
  walletCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#E8F5E9',
    borderRadius: 12,
    padding: 16,
  },
  walletInfo: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  walletDetails: {
    marginLeft: 12,
  },
  walletBalance: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#2E7D32',
  },
  walletCoins: {
    fontSize: 14,
    color: '#666',
    marginTop: 2,
  },
  topUpButton: {
    backgroundColor: '#2E7D32',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  topUpButtonText: {
    color: '#FFF',
    fontWeight: '600',
  },
  // Payment Methods
  emptyState: {
    padding: 24,
    alignItems: 'center',
  },
  emptyStateText: {
    fontSize: 16,
    color: '#999',
  },
  methodCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FAFAFA',
    borderRadius: 8,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  methodInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  methodDetails: {
    marginLeft: 12,
    flex: 1,
  },
  methodTitle: {
    fontSize: 16,
    fontWeight: '500',
    color: '#333',
  },
  methodSubtitle: {
    fontSize: 14,
    color: '#666',
    marginTop: 2,
  },
  defaultBadge: {
    backgroundColor: '#2E7D32',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    marginTop: 4,
    alignSelf: 'flex-start',
  },
  defaultBadgeText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: '500',
  },
  methodActions: {
    flexDirection: 'row',
  },
  actionButton: {
    padding: 8,
    marginLeft: 8,
  },
  // Add Methods
  addMethodCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FAFAFA',
    borderRadius: 8,
    padding: 16,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    borderStyle: 'dashed',
  },
  addMethodText: {
    flex: 1,
    fontSize: 16,
    color: '#333',
    marginLeft: 12,
  },
  // Icons
  icon: {
    fontSize: 24,
  },
  iconAdd: {
    fontSize: 24,
    color: '#2E7D32',
    fontWeight: 'bold',
  },
  checkIcon: {
    fontSize: 18,
    color: '#2E7D32',
  },
  trashIcon: {
    fontSize: 18,
    color: '#D32F2F',
  },
  // Subscription Link
  subscriptionLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 20,
    marginTop: 8,
    marginBottom: 24,
  },
  subscriptionLinkText: {
    fontSize: 16,
    color: '#2E7D32',
    fontWeight: '500',
  },
  subscriptionArrow: {
    fontSize: 16,
    color: '#2E7D32',
    marginLeft: 8,
  },
});
