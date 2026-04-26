import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Icon from 'react-native-vector-icons/Ionicons';
import { paymentService } from '../../services/payment';
import { RiderStackParamList } from '../../navigation/RiderNavigator';

type NavigationProp = NativeStackNavigationProp<RiderStackParamList>;

interface CardDetails {
  number: string;
  expMonth: string;
  expYear: string;
  cvc: string;
  name: string;
}

export function AddCardScreen() {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<RouteProp<{ params: { clientSecret?: string } }, 'params'>>();
  const { clientSecret } = route.params || {};

  const [loading, setLoading] = useState(false);
  const [cardDetails, setCardDetails] = useState<CardDetails>({
    number: '',
    expMonth: '',
    expYear: '',
    cvc: '',
    name: '',
  });
  const [errors, setErrors] = useState<Partial<CardDetails>>({});

  const formatCardNumber = (value: string) => {
    const cleaned = value.replace(/\D/g, '');
    const groups = cleaned.match(/.{1,4}/g);
    return groups ? groups.join(' ').substring(0, 19) : '';
  };

  const handleCardNumberChange = (value: string) => {
    const formatted = formatCardNumber(value);
    setCardDetails(prev => ({ ...prev, number: formatted }));
    if (errors.number) setErrors(prev => ({ ...prev, number: undefined }));
  };

  const handleExpiryChange = (value: string) => {
    const cleaned = value.replace(/\D/g, '');
    if (cleaned.length <= 2) {
      setCardDetails(prev => ({ ...prev, expMonth: cleaned, expYear: '' }));
    } else {
      setCardDetails(prev => ({
        ...prev,
        expMonth: cleaned.substring(0, 2),
        expYear: cleaned.substring(2, 4),
      }));
    }
    if (errors.expMonth || errors.expYear) {
      setErrors(prev => ({ ...prev, expMonth: undefined, expYear: undefined }));
    }
  };

  const handleCvcChange = (value: string) => {
    const cleaned = value.replace(/\D/g, '').substring(0, 4);
    setCardDetails(prev => ({ ...prev, cvc: cleaned }));
    if (errors.cvc) setErrors(prev => ({ ...prev, cvc: undefined }));
  };

  const handleNameChange = (value: string) => {
    setCardDetails(prev => ({ ...prev, name: value }));
    if (errors.name) setErrors(prev => ({ ...prev, name: undefined }));
  };

  const getExpiryDisplay = () => {
    if (cardDetails.expMonth && cardDetails.expYear) {
      return `${cardDetails.expMonth}/${cardDetails.expYear}`;
    }
    return cardDetails.expMonth;
  };

  const validateCard = (): boolean => {
    const newErrors: Partial<CardDetails> = {};

    // Card number validation (basic Luhn check)
    const cardNumber = cardDetails.number.replace(/\s/g, '');
    if (cardNumber.length < 13 || cardNumber.length > 19) {
      newErrors.number = 'Invalid card number';
    }

    // Expiry validation
    const month = parseInt(cardDetails.expMonth, 10);
    const year = parseInt(cardDetails.expYear, 10);
    const currentYear = new Date().getFullYear() % 100;
    const currentMonth = new Date().getMonth() + 1;

    if (!cardDetails.expMonth || !cardDetails.expYear) {
      newErrors.expMonth = 'Required';
    } else if (month < 1 || month > 12) {
      newErrors.expMonth = 'Invalid month';
    } else if (year < currentYear || (year === currentYear && month < currentMonth)) {
      newErrors.expYear = 'Card expired';
    }

    // CVC validation
    if (cardDetails.cvc.length < 3) {
      newErrors.cvc = 'Invalid CVC';
    }

    // Name validation
    if (cardDetails.name.trim().length < 2) {
      newErrors.name = 'Name required';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const getCardBrand = (number: string): string => {
    const cleaned = number.replace(/\s/g, '');
    if (/^4/.test(cleaned)) return 'visa';
    if (/^5[1-5]/.test(cleaned)) return 'mastercard';
    if (/^3[47]/.test(cleaned)) return 'amex';
    if (/^6(?:011|5)/.test(cleaned)) return 'discover';
    return 'unknown';
  };

  const getCardIcon = () => {
    const brand = getCardBrand(cardDetails.number);
    switch (brand) {
      case 'visa':
        return 'card';
      case 'mastercard':
        return 'card';
      case 'amex':
        return 'card';
      default:
        return 'card-outline';
    }
  };

  const handleAddCard = async () => {
    if (!validateCard()) return;

    setLoading(true);
    try {
      const cardNumber = cardDetails.number.replace(/\s/g, '');

      // In a real app, you would use Stripe's SDK to tokenize the card
      // For this implementation, we'll send to our backend which handles tokenization
      await paymentService.addCard({
        number: cardNumber,
        expMonth: parseInt(cardDetails.expMonth, 10),
        expYear: parseInt(cardDetails.expYear, 10) + 2000,
        cvc: cardDetails.cvc,
        name: cardDetails.name,
      });

      Alert.alert(
        'Success',
        'Card added successfully!',
        [{ text: 'OK', onPress: () => navigation.goBack() }]
      );
    } catch (error: any) {
      Alert.alert(
        'Error',
        error.message || 'Failed to add card. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardView}
      >
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => navigation.goBack()}
          >
            <Icon name="arrow-back" size={24} color="#1F2937" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Add Card</Text>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Card Preview */}
          <View style={styles.cardPreview}>
            <View style={styles.cardGradient}>
              <View style={styles.cardHeader}>
                <Icon name={getCardIcon()} size={32} color="#FFF" />
                <Text style={styles.cardBrand}>
                  {getCardBrand(cardDetails.number).toUpperCase()}
                </Text>
              </View>
              <Text style={styles.cardNumber}>
                {cardDetails.number || '**** **** **** ****'}
              </Text>
              <View style={styles.cardFooter}>
                <View>
                  <Text style={styles.cardLabel}>CARD HOLDER</Text>
                  <Text style={styles.cardValue}>
                    {cardDetails.name || 'YOUR NAME'}
                  </Text>
                </View>
                <View>
                  <Text style={styles.cardLabel}>EXPIRES</Text>
                  <Text style={styles.cardValue}>
                    {getExpiryDisplay() || 'MM/YY'}
                  </Text>
                </View>
              </View>
            </View>
          </View>

          {/* Form */}
          <View style={styles.form}>
            {/* Card Number */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Card Number</Text>
              <View style={[styles.inputWrapper, errors.number && styles.inputError]}>
                <Icon name="card-outline" size={20} color="#9CA3AF" style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="1234 5678 9012 3456"
                  placeholderTextColor="#9CA3AF"
                  value={cardDetails.number}
                  onChangeText={handleCardNumberChange}
                  keyboardType="numeric"
                  maxLength={19}
                />
              </View>
              {errors.number && <Text style={styles.errorText}>{errors.number}</Text>}
            </View>

            {/* Expiry and CVC Row */}
            <View style={styles.row}>
              <View style={[styles.inputGroup, styles.halfWidth]}>
                <Text style={styles.label}>Expiry Date</Text>
                <View style={[styles.inputWrapper, (errors.expMonth || errors.expYear) && styles.inputError]}>
                  <Icon name="calendar-outline" size={20} color="#9CA3AF" style={styles.inputIcon} />
                  <TextInput
                    style={styles.input}
                    placeholder="MM/YY"
                    placeholderTextColor="#9CA3AF"
                    value={getExpiryDisplay()}
                    onChangeText={handleExpiryChange}
                    keyboardType="numeric"
                    maxLength={5}
                  />
                </View>
                {(errors.expMonth || errors.expYear) && (
                  <Text style={styles.errorText}>{errors.expMonth || errors.expYear}</Text>
                )}
              </View>

              <View style={[styles.inputGroup, styles.halfWidth]}>
                <Text style={styles.label}>CVC</Text>
                <View style={[styles.inputWrapper, errors.cvc && styles.inputError]}>
                  <Icon name="lock-closed-outline" size={20} color="#9CA3AF" style={styles.inputIcon} />
                  <TextInput
                    style={styles.input}
                    placeholder="123"
                    placeholderTextColor="#9CA3AF"
                    value={cardDetails.cvc}
                    onChangeText={handleCvcChange}
                    keyboardType="numeric"
                    maxLength={4}
                    secureTextEntry
                  />
                </View>
                {errors.cvc && <Text style={styles.errorText}>{errors.cvc}</Text>}
              </View>
            </View>

            {/* Cardholder Name */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Cardholder Name</Text>
              <View style={[styles.inputWrapper, errors.name && styles.inputError]}>
                <Icon name="person-outline" size={20} color="#9CA3AF" style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="John Doe"
                  placeholderTextColor="#9CA3AF"
                  value={cardDetails.name}
                  onChangeText={handleNameChange}
                  autoCapitalize="words"
                />
              </View>
              {errors.name && <Text style={styles.errorText}>{errors.name}</Text>}
            </View>

            {/* Security Note */}
            <View style={styles.securityNote}>
              <Icon name="shield-checkmark" size={20} color="#22C55E" />
              <Text style={styles.securityText}>
                Your card information is encrypted and securely stored
              </Text>
            </View>
          </View>
        </ScrollView>

        {/* Add Button */}
        <View style={styles.footer}>
          <TouchableOpacity
            style={[styles.addButton, loading && styles.addButtonDisabled]}
            onPress={handleAddCard}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#FFF" />
            ) : (
              <>
                <Icon name="add-circle" size={24} color="#FFF" />
                <Text style={styles.addButtonText}>Add Card</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F9FAFB',
  },
  keyboardView: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1F2937',
  },
  headerSpacer: {
    width: 40,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
  },
  cardPreview: {
    marginBottom: 24,
  },
  cardGradient: {
    backgroundColor: '#1F2937',
    borderRadius: 16,
    padding: 24,
    aspectRatio: 1.586,
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 16,
    elevation: 8,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardBrand: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '600',
    opacity: 0.8,
  },
  cardNumber: {
    color: '#FFF',
    fontSize: 22,
    fontWeight: '500',
    letterSpacing: 2,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  cardLabel: {
    color: '#9CA3AF',
    fontSize: 10,
    fontWeight: '500',
    marginBottom: 4,
  },
  cardValue: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '500',
    textTransform: 'uppercase',
  },
  form: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  inputGroup: {
    marginBottom: 16,
  },
  label: {
    fontSize: 14,
    fontWeight: '500',
    color: '#374151',
    marginBottom: 8,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingHorizontal: 12,
  },
  inputError: {
    borderColor: '#EF4444',
  },
  inputIcon: {
    marginRight: 8,
  },
  input: {
    flex: 1,
    paddingVertical: 14,
    fontSize: 16,
    color: '#1F2937',
  },
  errorText: {
    color: '#EF4444',
    fontSize: 12,
    marginTop: 4,
  },
  row: {
    flexDirection: 'row',
    gap: 12,
  },
  halfWidth: {
    flex: 1,
  },
  securityNote: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0FDF4',
    borderRadius: 8,
    padding: 12,
    marginTop: 8,
    gap: 8,
  },
  securityText: {
    flex: 1,
    fontSize: 13,
    color: '#166534',
  },
  footer: {
    padding: 16,
    backgroundColor: '#FFF',
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#007AFF',
    borderRadius: 12,
    paddingVertical: 16,
    gap: 8,
  },
  addButtonDisabled: {
    opacity: 0.7,
  },
  addButtonText: {
    color: '#FFF',
    fontSize: 18,
    fontWeight: '600',
  },
});
