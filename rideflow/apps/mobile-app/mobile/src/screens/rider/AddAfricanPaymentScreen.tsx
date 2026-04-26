import React, { useState, useEffect } from 'react';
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
import { WebView } from 'react-native-webview';
import { paymentService } from '../../services/payment';
import { RiderStackParamList } from '../../navigation/RiderNavigator';

type NavigationProp = NativeStackNavigationProp<RiderStackParamList>;

type PaymentProvider = 'flutterwave' | 'paystack';
type PaymentType = 'card' | 'bank' | 'ussd' | 'mobile_money';

interface PaymentOption {
  type: PaymentType;
  label: string;
  description: string;
  icon: string;
}

const PAYMENT_OPTIONS: Record<PaymentProvider, PaymentOption[]> = {
  flutterwave: [
    { type: 'card', label: 'Debit/Credit Card', description: 'Visa, Mastercard, Verve', icon: 'card' },
    { type: 'bank', label: 'Bank Transfer', description: 'Direct bank transfer', icon: 'business' },
    { type: 'mobile_money', label: 'Mobile Money', description: 'M-Pesa, MTN, Airtel', icon: 'phone-portrait' },
  ],
  paystack: [
    { type: 'card', label: 'Debit/Credit Card', description: 'Visa, Mastercard, Verve', icon: 'card' },
    { type: 'bank', label: 'Bank Account', description: 'Pay from bank account', icon: 'business' },
    { type: 'ussd', label: 'USSD', description: 'Pay with bank USSD code', icon: 'keypad' },
  ],
};

interface FlowState {
  step: 'select' | 'loading' | 'webview' | 'processing' | 'success' | 'error';
  paymentUrl?: string;
  errorMessage?: string;
  selectedType?: PaymentType;
}

export function AddAfricanPaymentScreen() {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<RouteProp<{ params: { provider: PaymentProvider } }, 'params'>>();
  const { provider } = route.params;

  const [flowState, setFlowState] = useState<FlowState>({
    step: 'select',
  });
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');

  const providerName = provider === 'flutterwave' ? 'Flutterwave' : 'Paystack';
  const providerColor = provider === 'flutterwave' ? '#F5A623' : '#00C3F7';
  const options = PAYMENT_OPTIONS[provider] || [];

  const handleSelectPaymentType = async (type: PaymentType) => {
    if (!email) {
      Alert.alert('Email Required', 'Please enter your email address');
      return;
    }

    setFlowState({ step: 'loading', selectedType: type });

    try {
      // Initialize payment authorization with provider
      const response = await paymentService.initializeAfricanPaymentMethod({
        provider,
        paymentType: type,
        email,
        phone: phone || undefined,
      });

      if (response.authorizationUrl) {
        setFlowState({
          step: 'webview',
          paymentUrl: response.authorizationUrl,
          selectedType: type,
        });
      } else {
        throw new Error('Failed to initialize payment');
      }
    } catch (error: any) {
      setFlowState({
        step: 'error',
        errorMessage: error.message || 'Failed to initialize payment method',
        selectedType: type,
      });
    }
  };

  const handleWebViewNavigationChange = async (navState: any) => {
    const { url } = navState;

    // Check for success callback
    if (url.includes('/callback') && (url.includes('status=success') || url.includes('reference='))) {
      setFlowState(prev => ({ ...prev, step: 'processing' }));

      try {
        // Extract reference from URL
        const urlParams = new URLSearchParams(url.split('?')[1]);
        const reference = urlParams.get('reference') || urlParams.get('trxref');

        // Verify the payment/authorization
        await paymentService.verifyAfricanPaymentMethod({
          provider,
          reference: reference || '',
        });

        setFlowState({ step: 'success' });

        setTimeout(() => {
          Alert.alert(
            'Payment Method Added',
            `Your ${providerName} payment method has been successfully linked!`,
            [{ text: 'OK', onPress: () => navigation.goBack() }]
          );
        }, 1000);
      } catch (error: any) {
        setFlowState({
          step: 'error',
          errorMessage: error.message || 'Failed to verify payment method',
        });
      }
    }

    // Check for cancel/failure callback
    if (url.includes('status=cancelled') || url.includes('status=failed')) {
      setFlowState({
        step: 'error',
        errorMessage: 'Payment setup was cancelled or failed',
      });
    }
  };

  const handleRetry = () => {
    setFlowState({ step: 'select' });
  };

  const renderSelectStep = () => (
    <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent}>
      {/* Provider Info */}
      <View style={[styles.providerBanner, { backgroundColor: providerColor }]}>
        <Text style={styles.providerName}>{providerName}</Text>
        <Text style={styles.providerTagline}>
          {provider === 'flutterwave'
            ? 'Pay easily across Africa'
            : 'Simple payments for Africa'}
        </Text>
      </View>

      {/* Email Input */}
      <View style={styles.inputSection}>
        <Text style={styles.inputLabel}>Email Address</Text>
        <View style={styles.inputWrapper}>
          <Icon name="mail-outline" size={20} color="#9CA3AF" />
          <TextInput
            style={styles.input}
            placeholder="your@email.com"
            placeholderTextColor="#9CA3AF"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
          />
        </View>
      </View>

      {/* Phone Input (optional for mobile money) */}
      <View style={styles.inputSection}>
        <Text style={styles.inputLabel}>Phone Number (Optional)</Text>
        <View style={styles.inputWrapper}>
          <Icon name="call-outline" size={20} color="#9CA3AF" />
          <TextInput
            style={styles.input}
            placeholder="+234 xxx xxx xxxx"
            placeholderTextColor="#9CA3AF"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
          />
        </View>
      </View>

      {/* Payment Options */}
      <View style={styles.optionsSection}>
        <Text style={styles.sectionTitle}>Select Payment Method</Text>
        {options.map((option) => (
          <TouchableOpacity
            key={option.type}
            style={styles.optionCard}
            onPress={() => handleSelectPaymentType(option.type)}
            activeOpacity={0.7}
          >
            <View style={[styles.optionIcon, { backgroundColor: `${providerColor}20` }]}>
              <Icon name={option.icon} size={24} color={providerColor} />
            </View>
            <View style={styles.optionInfo}>
              <Text style={styles.optionLabel}>{option.label}</Text>
              <Text style={styles.optionDescription}>{option.description}</Text>
            </View>
            <Icon name="chevron-forward" size={20} color="#9CA3AF" />
          </TouchableOpacity>
        ))}
      </View>

      {/* Security Note */}
      <View style={styles.securityNote}>
        <Icon name="shield-checkmark" size={18} color="#22C55E" />
        <Text style={styles.securityText}>
          Your payment information is securely processed by {providerName}. RideFlow never stores your card details.
        </Text>
      </View>
    </ScrollView>
  );

  const renderLoading = () => (
    <View style={styles.centerContent}>
      <ActivityIndicator size="large" color={providerColor} />
      <Text style={styles.loadingText}>Initializing {providerName}...</Text>
    </View>
  );

  const renderWebView = () => (
    <WebView
      source={{ uri: flowState.paymentUrl! }}
      onNavigationStateChange={handleWebViewNavigationChange}
      startInLoadingState
      renderLoading={() => (
        <View style={styles.webViewLoading}>
          <ActivityIndicator size="large" color={providerColor} />
        </View>
      )}
      style={styles.webView}
    />
  );

  const renderProcessing = () => (
    <View style={styles.centerContent}>
      <ActivityIndicator size="large" color={providerColor} />
      <Text style={styles.loadingText}>Verifying payment method...</Text>
    </View>
  );

  const renderSuccess = () => (
    <View style={styles.centerContent}>
      <View style={styles.successIcon}>
        <Icon name="checkmark-circle" size={80} color="#22C55E" />
      </View>
      <Text style={styles.successTitle}>Payment Method Added!</Text>
      <Text style={styles.successText}>
        Your {providerName} account has been successfully linked.
      </Text>
    </View>
  );

  const renderError = () => (
    <View style={styles.centerContent}>
      <View style={styles.errorIcon}>
        <Icon name="close-circle" size={80} color="#EF4444" />
      </View>
      <Text style={styles.errorTitle}>Setup Failed</Text>
      <Text style={styles.errorText}>
        {flowState.errorMessage || 'Unable to add payment method. Please try again.'}
      </Text>
      <TouchableOpacity
        style={[styles.retryButton, { backgroundColor: providerColor }]}
        onPress={handleRetry}
      >
        <Icon name="refresh" size={20} color="#FFF" />
        <Text style={styles.retryButtonText}>Try Again</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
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
            <Icon name={flowState.step === 'webview' ? 'close' : 'arrow-back'} size={24} color="#1F2937" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Add {providerName}</Text>
          <View style={styles.headerSpacer} />
        </View>

        {/* Content */}
        <View style={styles.content}>
          {flowState.step === 'select' && renderSelectStep()}
          {flowState.step === 'loading' && renderLoading()}
          {flowState.step === 'webview' && renderWebView()}
          {flowState.step === 'processing' && renderProcessing()}
          {flowState.step === 'success' && renderSuccess()}
          {flowState.step === 'error' && renderError()}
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
  content: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
  },
  providerBanner: {
    borderRadius: 16,
    padding: 24,
    marginBottom: 24,
    alignItems: 'center',
  },
  providerName: {
    fontSize: 28,
    fontWeight: '700',
    color: '#FFF',
    marginBottom: 4,
  },
  providerTagline: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.9)',
  },
  inputSection: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: '#374151',
    marginBottom: 8,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingHorizontal: 12,
    gap: 8,
  },
  input: {
    flex: 1,
    paddingVertical: 14,
    fontSize: 16,
    color: '#1F2937',
  },
  optionsSection: {
    marginTop: 8,
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
    marginBottom: 12,
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  optionIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  optionInfo: {
    flex: 1,
  },
  optionLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
  },
  optionDescription: {
    fontSize: 13,
    color: '#6B7280',
    marginTop: 2,
  },
  securityNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#F0FDF4',
    borderRadius: 12,
    padding: 16,
    gap: 12,
  },
  securityText: {
    flex: 1,
    fontSize: 13,
    color: '#166534',
    lineHeight: 20,
  },
  centerContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: '#6B7280',
  },
  webView: {
    flex: 1,
  },
  webViewLoading: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFF',
  },
  successIcon: {
    marginBottom: 16,
  },
  successTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#1F2937',
    marginBottom: 8,
  },
  successText: {
    fontSize: 16,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 24,
  },
  errorIcon: {
    marginBottom: 16,
  },
  errorTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#1F2937',
    marginBottom: 8,
  },
  errorText: {
    fontSize: 16,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: 24,
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 32,
    borderRadius: 12,
    gap: 8,
  },
  retryButtonText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '600',
  },
});
