import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  paymentService,
  Wallet,
  PaymentMethod,
  CoinPackage,
} from '../../services/payment';

const PRESET_AMOUNTS = [10, 20, 50, 100];

export function TopUpWalletScreen({ navigation }: any) {
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [coinPackages, setCoinPackages] = useState<CoinPackage[]>([]);
  const [selectedAmount, setSelectedAmount] = useState<number>(20);
  const [customAmount, setCustomAmount] = useState('');
  const [activeTab, setActiveTab] = useState<'wallet' | 'coins'>('wallet');
  const [selectedPackage, setSelectedPackage] = useState<string | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [walletData, methods, packages] = await Promise.all([
        paymentService.getWallet(),
        paymentService.getPaymentMethods(),
        paymentService.getCoinPackages(),
      ]);
      setWallet(walletData);
      setPaymentMethods(methods);
      setCoinPackages(packages);
    } catch (error) {
      Alert.alert('Error', 'Failed to load payment data');
    } finally {
      setLoading(false);
    }
  };

  const handleTopUp = async () => {
    const amount = customAmount ? parseFloat(customAmount) : selectedAmount;

    if (!amount || amount <= 0) {
      Alert.alert('Invalid Amount', 'Please enter a valid amount');
      return;
    }

    if (amount < 5) {
      Alert.alert('Minimum Amount', 'Minimum top-up amount is $5');
      return;
    }

    const defaultMethod = paymentMethods.find(m => m.isDefault);

    if (!defaultMethod) {
      Alert.alert(
        'No Payment Method',
        'Please add a payment method first',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Add Payment Method',
            onPress: () => navigation.navigate('PaymentMethods'),
          },
        ]
      );
      return;
    }

    try {
      setProcessing(true);

      const session = await paymentService.topUpWallet({
        amount,
        currency: wallet?.currency || 'USD',
        paymentMethodId: defaultMethod.id,
        provider: defaultMethod.provider,
      });

      if (session.sessionUrl) {
        navigation.navigate('WebCheckout', {
          url: session.sessionUrl,
          title: 'Complete Top Up',
          onSuccess: () => {
            loadData();
            navigation.goBack();
          },
        });
      } else if (session.clientSecret) {
        // Payment processed with saved card - show success
        Alert.alert('Success', `$${amount.toFixed(2)} has been added to your wallet`);
        loadData();
        navigation.goBack();
      }
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to process top up');
    } finally {
      setProcessing(false);
    }
  };

  const handleBuyCoins = async (pkg: CoinPackage) => {
    const defaultMethod = paymentMethods.find(m => m.isDefault);

    if (!defaultMethod) {
      Alert.alert(
        'No Payment Method',
        'Please add a payment method first',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Add Payment Method',
            onPress: () => navigation.navigate('PaymentMethods'),
          },
        ]
      );
      return;
    }

    try {
      setProcessing(true);
      setSelectedPackage(pkg.id);

      // For native IAP
      if (Platform.OS === 'ios' && pkg.appleProductId) {
        navigation.navigate('IAPPurchase', {
          productId: pkg.appleProductId,
          packageId: pkg.id,
          isSubscription: false,
        });
        return;
      }

      if (Platform.OS === 'android' && pkg.googleProductId) {
        navigation.navigate('IAPPurchase', {
          productId: pkg.googleProductId,
          packageId: pkg.id,
          isSubscription: false,
        });
        return;
      }

      // For web payment
      const session = await paymentService.purchaseCoinPackage({
        packageId: pkg.id,
        provider: defaultMethod.provider,
        paymentMethodId: defaultMethod.id,
      });

      if (session.sessionUrl) {
        navigation.navigate('WebCheckout', {
          url: session.sessionUrl,
          title: 'Purchase Coins',
          onSuccess: () => {
            loadData();
            Alert.alert('Success', `${pkg.coins + pkg.bonusCoins} coins have been added to your wallet!`);
          },
        });
      }
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to purchase coins');
    } finally {
      setProcessing(false);
      setSelectedPackage(null);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#2E7D32" />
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
        {/* Balance Display */}
        <View style={styles.balanceCard}>
          <Text style={styles.balanceLabel}>Current Balance</Text>
          <Text style={styles.balanceAmount}>
            {wallet?.currency || 'USD'} {wallet?.balance.toFixed(2) || '0.00'}
          </Text>
          {wallet && wallet.coins > 0 && (
            <Text style={styles.coinsBalance}>
              {wallet.coins} coins {wallet.bonusCoins > 0 && `(+${wallet.bonusCoins} bonus)`}
            </Text>
          )}
        </View>

        {/* Tabs */}
        <View style={styles.tabs}>
          <TouchableOpacity
            style={[styles.tab, activeTab === 'wallet' && styles.tabActive]}
            onPress={() => setActiveTab('wallet')}
          >
            <Text style={[styles.tabText, activeTab === 'wallet' && styles.tabTextActive]}>
              Top Up Cash
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, activeTab === 'coins' && styles.tabActive]}
            onPress={() => setActiveTab('coins')}
          >
            <Text style={[styles.tabText, activeTab === 'coins' && styles.tabTextActive]}>
              Buy Coins
            </Text>
          </TouchableOpacity>
        </View>

        {activeTab === 'wallet' ? (
          <View style={styles.content}>
            {/* Amount Selection */}
            <Text style={styles.sectionTitle}>Select Amount</Text>
            <View style={styles.amountGrid}>
              {PRESET_AMOUNTS.map(amount => (
                <TouchableOpacity
                  key={amount}
                  style={[
                    styles.amountButton,
                    selectedAmount === amount && !customAmount && styles.amountButtonSelected,
                  ]}
                  onPress={() => {
                    setSelectedAmount(amount);
                    setCustomAmount('');
                  }}
                >
                  <Text
                    style={[
                      styles.amountButtonText,
                      selectedAmount === amount && !customAmount && styles.amountButtonTextSelected,
                    ]}
                  >
                    ${amount}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Custom Amount */}
            <Text style={styles.sectionTitle}>Or Enter Custom Amount</Text>
            <View style={styles.customAmountContainer}>
              <Text style={styles.currencySymbol}>$</Text>
              <TextInput
                style={styles.customAmountInput}
                value={customAmount}
                onChangeText={setCustomAmount}
                placeholder="0.00"
                keyboardType="decimal-pad"
                returnKeyType="done"
              />
            </View>

            {/* Payment Method Info */}
            {paymentMethods.length > 0 && (
              <View style={styles.paymentMethodInfo}>
                <Text style={styles.paymentMethodLabel}>Payment Method:</Text>
                <Text style={styles.paymentMethodValue}>
                  {paymentMethods.find(m => m.isDefault)?.type === 'card'
                    ? `Card ending in ${paymentMethods.find(m => m.isDefault)?.lastFour}`
                    : paymentMethods.find(m => m.isDefault)?.type || 'None selected'}
                </Text>
              </View>
            )}

            {/* Top Up Button */}
            <TouchableOpacity
              style={[styles.topUpButton, processing && styles.topUpButtonDisabled]}
              onPress={handleTopUp}
              disabled={processing}
            >
              {processing ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <Text style={styles.topUpButtonText}>
                  Top Up ${customAmount || selectedAmount}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.content}>
            {/* Coin Packages */}
            <Text style={styles.sectionTitle}>Choose Coin Package</Text>
            {coinPackages.map(pkg => (
              <TouchableOpacity
                key={pkg.id}
                style={styles.coinPackageCard}
                onPress={() => handleBuyCoins(pkg)}
                disabled={processing}
              >
                <View style={styles.coinPackageInfo}>
                  <Text style={styles.coinAmount}>{pkg.coins} Coins</Text>
                  {pkg.bonusCoins > 0 && (
                    <View style={styles.bonusBadge}>
                      <Text style={styles.bonusText}>+{pkg.bonusCoins} Bonus</Text>
                    </View>
                  )}
                  {pkg.discountPercent && pkg.discountPercent > 0 && (
                    <Text style={styles.discountText}>{pkg.discountPercent}% OFF</Text>
                  )}
                </View>
                <View style={styles.coinPackagePrice}>
                  <Text style={styles.priceText}>
                    {pkg.currency} {pkg.price.toFixed(2)}
                  </Text>
                  {processing && selectedPackage === pkg.id ? (
                    <ActivityIndicator size="small" color="#2E7D32" />
                  ) : (
                    <Text style={styles.buyText}>Buy →</Text>
                  )}
                </View>
              </TouchableOpacity>
            ))}

            <Text style={styles.coinsInfo}>
              Coins can be used for ride boosts, priority matching, and more!
            </Text>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  keyboardView: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  balanceCard: {
    backgroundColor: '#2E7D32',
    padding: 24,
    alignItems: 'center',
  },
  balanceLabel: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 14,
  },
  balanceAmount: {
    color: '#FFF',
    fontSize: 36,
    fontWeight: 'bold',
    marginTop: 4,
  },
  coinsBalance: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 14,
    marginTop: 8,
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: '#FFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E0E0E0',
  },
  tab: {
    flex: 1,
    paddingVertical: 14,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabActive: {
    borderBottomColor: '#2E7D32',
  },
  tabText: {
    fontSize: 16,
    color: '#666',
  },
  tabTextActive: {
    color: '#2E7D32',
    fontWeight: '600',
  },
  content: {
    flex: 1,
    padding: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 12,
    marginTop: 8,
  },
  amountGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  amountButton: {
    width: '47%',
    backgroundColor: '#FFF',
    paddingVertical: 20,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#E0E0E0',
  },
  amountButtonSelected: {
    borderColor: '#2E7D32',
    backgroundColor: '#E8F5E9',
  },
  amountButtonText: {
    fontSize: 20,
    fontWeight: '600',
    color: '#333',
  },
  amountButtonTextSelected: {
    color: '#2E7D32',
  },
  customAmountContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#E0E0E0',
    paddingHorizontal: 16,
  },
  currencySymbol: {
    fontSize: 24,
    color: '#666',
  },
  customAmountInput: {
    flex: 1,
    fontSize: 24,
    paddingVertical: 16,
    paddingHorizontal: 8,
    color: '#333',
  },
  paymentMethodInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#FFF',
    padding: 16,
    borderRadius: 8,
    marginTop: 16,
  },
  paymentMethodLabel: {
    color: '#666',
    fontSize: 14,
  },
  paymentMethodValue: {
    color: '#333',
    fontSize: 14,
    fontWeight: '500',
  },
  topUpButton: {
    backgroundColor: '#2E7D32',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 24,
  },
  topUpButtonDisabled: {
    opacity: 0.7,
  },
  topUpButtonText: {
    color: '#FFF',
    fontSize: 18,
    fontWeight: '600',
  },
  // Coins
  coinPackageCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  coinPackageInfo: {
    flex: 1,
  },
  coinAmount: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
  },
  bonusBadge: {
    backgroundColor: '#FFF3E0',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    alignSelf: 'flex-start',
    marginTop: 4,
  },
  bonusText: {
    color: '#FF9800',
    fontSize: 12,
    fontWeight: '600',
  },
  discountText: {
    color: '#D32F2F',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
  },
  coinPackagePrice: {
    alignItems: 'flex-end',
  },
  priceText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#2E7D32',
  },
  buyText: {
    color: '#2E7D32',
    fontSize: 14,
    marginTop: 4,
  },
  coinsInfo: {
    textAlign: 'center',
    color: '#666',
    fontSize: 14,
    marginTop: 16,
    fontStyle: 'italic',
  },
});
