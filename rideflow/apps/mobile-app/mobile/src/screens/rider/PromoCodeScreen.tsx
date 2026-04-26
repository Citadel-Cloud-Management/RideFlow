import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
  Platform,
  Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import { api } from '../../services/api';

interface PromoCode {
  id: string;
  code: string;
  description: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minOrderAmount?: number;
  maxDiscount?: number;
  validFrom: string;
  validUntil: string;
  usageLimit?: number;
  usedCount: number;
  isActive: boolean;
}

export function PromoCodeScreen({ navigation }: any) {
  const [promoCodes, setPromoCodes] = useState<PromoCode[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [promoInput, setPromoInput] = useState('');
  const [isApplying, setIsApplying] = useState(false);
  const [activeTab, setActiveTab] = useState<'available' | 'used'>('available');
  const [shakeAnimation] = useState(new Animated.Value(0));

  useEffect(() => {
    loadPromoCodes();
  }, []);

  const loadPromoCodes = async () => {
    try {
      setIsLoading(true);
      const response = await api.get('/promos/user');
      setPromoCodes(response.data || []);
    } catch (error) {
      console.error('Failed to load promo codes:', error);
      // Mock data for development
      setPromoCodes([
        {
          id: '1',
          code: 'WELCOME50',
          description: 'Get 50% off your first ride',
          discountType: 'percentage',
          discountValue: 50,
          maxDiscount: 500,
          validFrom: new Date().toISOString(),
          validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          usedCount: 0,
          isActive: true,
        },
        {
          id: '2',
          code: 'RIDE200',
          description: '₦200 off rides over ₦1,000',
          discountType: 'fixed',
          discountValue: 200,
          minOrderAmount: 1000,
          validFrom: new Date().toISOString(),
          validUntil: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          usedCount: 0,
          isActive: true,
        },
        {
          id: '3',
          code: 'WEEKEND30',
          description: '30% off weekend rides',
          discountType: 'percentage',
          discountValue: 30,
          maxDiscount: 300,
          validFrom: new Date().toISOString(),
          validUntil: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
          usedCount: 0,
          isActive: true,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const shakeInput = () => {
    Animated.sequence([
      Animated.timing(shakeAnimation, { toValue: 10, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnimation, { toValue: -10, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnimation, { toValue: 10, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnimation, { toValue: 0, duration: 50, useNativeDriver: true }),
    ]).start();
  };

  const handleApplyPromo = async () => {
    if (!promoInput.trim()) {
      shakeInput();
      return;
    }

    setIsApplying(true);
    try {
      const response = await api.post('/promos/apply', { code: promoInput.toUpperCase() });

      // Add to local list if not already there
      const existingPromo = promoCodes.find(p => p.code === response.data.code);
      if (!existingPromo) {
        setPromoCodes((prev) => [response.data, ...prev]);
      }

      setPromoInput('');
      Alert.alert('Success!', `Promo code "${promoInput.toUpperCase()}" has been added to your account`);
    } catch (error: any) {
      shakeInput();
      Alert.alert(
        'Invalid Code',
        error.response?.data?.message || 'This promo code is invalid or has expired'
      );
    } finally {
      setIsApplying(false);
    }
  };

  const formatDiscount = (promo: PromoCode) => {
    if (promo.discountType === 'percentage') {
      return `${promo.discountValue}% OFF`;
    }
    return `₦${promo.discountValue} OFF`;
  };

  const formatExpiryDate = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffTime = date.getTime() - now.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays < 0) return 'Expired';
    if (diffDays === 0) return 'Expires today';
    if (diffDays === 1) return 'Expires tomorrow';
    if (diffDays <= 7) return `Expires in ${diffDays} days`;
    return `Expires ${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
  };

  const isExpired = (dateString: string) => {
    return new Date(dateString) < new Date();
  };

  const getFilteredPromos = () => {
    if (activeTab === 'available') {
      return promoCodes.filter((p) => p.isActive && !isExpired(p.validUntil));
    }
    return promoCodes.filter((p) => !p.isActive || isExpired(p.validUntil));
  };

  const renderPromoCard = ({ item }: { item: PromoCode }) => {
    const expired = isExpired(item.validUntil);
    const expiryText = formatExpiryDate(item.validUntil);
    const isExpiringSoon = !expired && expiryText.includes('days') && parseInt(expiryText) <= 3;

    return (
      <View style={[styles.promoCard, expired && styles.promoCardExpired]}>
        <View style={styles.promoLeft}>
          <View style={[styles.discountBadge, expired && styles.discountBadgeExpired]}>
            <Text style={[styles.discountText, expired && styles.discountTextExpired]}>
              {formatDiscount(item)}
            </Text>
          </View>
        </View>
        <View style={styles.promoContent}>
          <View style={styles.promoHeader}>
            <Text style={[styles.promoCode, expired && styles.promoCodeExpired]}>{item.code}</Text>
            {isExpiringSoon && !expired && (
              <View style={styles.urgentBadge}>
                <Icon name="time-outline" size={12} color="#FF9500" />
                <Text style={styles.urgentText}>Expiring soon</Text>
              </View>
            )}
          </View>
          <Text style={[styles.promoDescription, expired && styles.promoDescriptionExpired]}>
            {item.description}
          </Text>
          <View style={styles.promoFooter}>
            <View style={styles.promoMeta}>
              {item.minOrderAmount && (
                <Text style={styles.promoCondition}>
                  Min order: ₦{item.minOrderAmount.toLocaleString()}
                </Text>
              )}
              {item.maxDiscount && item.discountType === 'percentage' && (
                <Text style={styles.promoCondition}>
                  Max discount: ₦{item.maxDiscount.toLocaleString()}
                </Text>
              )}
            </View>
            <Text style={[
              styles.expiryText,
              expired && styles.expiredText,
              isExpiringSoon && styles.expiryUrgent,
            ]}>
              {expiryText}
            </Text>
          </View>
        </View>
      </View>
    );
  };

  const renderEmptyState = () => (
    <View style={styles.emptyContainer}>
      <Icon name="pricetag-outline" size={64} color="#DDD" />
      <Text style={styles.emptyTitle}>
        {activeTab === 'available' ? 'No promo codes' : 'No used codes'}
      </Text>
      <Text style={styles.emptySubtitle}>
        {activeTab === 'available'
          ? 'Enter a promo code above to get discounts on your rides'
          : 'Your used or expired promo codes will appear here'}
      </Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Icon name="arrow-back" size={24} color="#333" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Promo Codes</Text>
        <View style={styles.headerSpacer} />
      </View>

      {/* Promo Input Section */}
      <View style={styles.inputSection}>
        <Text style={styles.inputLabel}>Have a promo code?</Text>
        <View style={styles.inputRow}>
          <Animated.View
            style={[
              styles.inputContainer,
              { transform: [{ translateX: shakeAnimation }] },
            ]}
          >
            <Icon name="pricetag-outline" size={20} color="#666" />
            <TextInput
              style={styles.promoInput}
              placeholder="Enter code"
              value={promoInput}
              onChangeText={(text) => setPromoInput(text.toUpperCase())}
              autoCapitalize="characters"
              autoCorrect={false}
            />
          </Animated.View>
          <TouchableOpacity
            style={[styles.applyButton, !promoInput.trim() && styles.applyButtonDisabled]}
            onPress={handleApplyPromo}
            disabled={isApplying || !promoInput.trim()}
          >
            {isApplying ? (
              <ActivityIndicator size="small" color="#FFF" />
            ) : (
              <Text style={styles.applyButtonText}>Apply</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* Tabs */}
      <View style={styles.tabContainer}>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'available' && styles.tabActive]}
          onPress={() => setActiveTab('available')}
        >
          <Text style={[styles.tabText, activeTab === 'available' && styles.tabTextActive]}>
            Available
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'used' && styles.tabActive]}
          onPress={() => setActiveTab('used')}
        >
          <Text style={[styles.tabText, activeTab === 'used' && styles.tabTextActive]}>
            Used / Expired
          </Text>
        </TouchableOpacity>
      </View>

      {/* Promo List */}
      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#007AFF" />
        </View>
      ) : (
        <FlatList
          data={getFilteredPromos()}
          renderItem={renderPromoCard}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContainer}
          ListEmptyComponent={renderEmptyState}
          showsVerticalScrollIndicator={false}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1A1A1A',
  },
  headerSpacer: {
    width: 24,
  },
  inputSection: {
    backgroundColor: '#FFF',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: '#333',
    marginBottom: 12,
  },
  inputRow: {
    flexDirection: 'row',
    gap: 12,
  },
  inputContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8F9FA',
    borderRadius: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  promoInput: {
    flex: 1,
    paddingVertical: 12,
    marginLeft: 8,
    fontSize: 16,
    fontWeight: '500',
    letterSpacing: 1,
  },
  applyButton: {
    backgroundColor: '#007AFF',
    borderRadius: 8,
    paddingHorizontal: 20,
    justifyContent: 'center',
  },
  applyButtonDisabled: {
    backgroundColor: '#B0B0B0',
  },
  applyButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFF',
  },
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: '#FFF',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  tab: {
    paddingVertical: 14,
    marginRight: 24,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabActive: {
    borderBottomColor: '#007AFF',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#666',
  },
  tabTextActive: {
    color: '#007AFF',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listContainer: {
    padding: 16,
    paddingBottom: 32,
  },
  promoCard: {
    flexDirection: 'row',
    backgroundColor: '#FFF',
    borderRadius: 12,
    marginBottom: 12,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.08,
        shadowRadius: 8,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  promoCardExpired: {
    opacity: 0.6,
  },
  promoLeft: {
    backgroundColor: '#007AFF',
    padding: 16,
    justifyContent: 'center',
    alignItems: 'center',
    minWidth: 80,
  },
  discountBadge: {
    alignItems: 'center',
  },
  discountBadgeExpired: {
    backgroundColor: '#666',
  },
  discountText: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#FFF',
    textAlign: 'center',
  },
  discountTextExpired: {
    color: '#CCC',
  },
  promoContent: {
    flex: 1,
    padding: 16,
  },
  promoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  promoCode: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#1A1A1A',
    letterSpacing: 1,
  },
  promoCodeExpired: {
    color: '#666',
  },
  urgentBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF5E6',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    marginLeft: 8,
    gap: 4,
  },
  urgentText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#FF9500',
  },
  promoDescription: {
    fontSize: 14,
    color: '#333',
    marginBottom: 8,
  },
  promoDescriptionExpired: {
    color: '#999',
  },
  promoFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  promoMeta: {
    flex: 1,
  },
  promoCondition: {
    fontSize: 11,
    color: '#999',
  },
  expiryText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#34C759',
  },
  expiredText: {
    color: '#FF3B30',
  },
  expiryUrgent: {
    color: '#FF9500',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 60,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: '#1A1A1A',
    marginTop: 16,
  },
  emptySubtitle: {
    fontSize: 14,
    color: '#666',
    marginTop: 8,
    textAlign: 'center',
    paddingHorizontal: 40,
  },
});
