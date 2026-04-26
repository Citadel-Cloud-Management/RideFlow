import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Icon from 'react-native-vector-icons/Ionicons';
import { WebView } from 'react-native-webview';
import { paymentService } from '../../services/payment';
import { RiderStackParamList } from '../../navigation/RiderNavigator';

type NavigationProp = NativeStackNavigationProp<RiderStackParamList>;

interface PayPalFlowState {
  step: 'loading' | 'authorize' | 'processing' | 'success' | 'error';
  approvalUrl?: string;
  errorMessage?: string;
}

export function AddPayPalScreen() {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<RouteProp<{ params: { clientToken?: string } }, 'params'>>();
  const { clientToken } = route.params || {};

  const [flowState, setFlowState] = useState<PayPalFlowState>({
    step: 'loading',
  });

  useEffect(() => {
    initializePayPalFlow();
  }, []);

  const initializePayPalFlow = async () => {
    try {
      setFlowState({ step: 'loading' });

      // Get PayPal authorization URL from backend
      const { approvalUrl, billingToken } = await paymentService.initializePayPalBillingAgreement();

      if (approvalUrl) {
        setFlowState({
          step: 'authorize',
          approvalUrl,
        });
      } else {
        throw new Error('Failed to get PayPal authorization URL');
      }
    } catch (error: any) {
      setFlowState({
        step: 'error',
        errorMessage: error.message || 'Failed to initialize PayPal',
      });
    }
  };

  const handleWebViewNavigationChange = async (navState: any) => {
    const { url } = navState;

    // Check for success callback
    if (url.includes('/paypal/success') || url.includes('token=') && url.includes('ba_token=')) {
      setFlowState({ step: 'processing' });

      try {
        // Extract token from URL
        const urlParams = new URLSearchParams(url.split('?')[1]);
        const token = urlParams.get('token');
        const baToken = urlParams.get('ba_token');

        // Complete the billing agreement
        await paymentService.completePayPalBillingAgreement(token || baToken || '');

        setFlowState({ step: 'success' });

        // Navigate back after short delay
        setTimeout(() => {
          Alert.alert(
            'PayPal Connected',
            'Your PayPal account has been successfully linked!',
            [{ text: 'OK', onPress: () => navigation.goBack() }]
          );
        }, 1000);
      } catch (error: any) {
        setFlowState({
          step: 'error',
          errorMessage: error.message || 'Failed to complete PayPal setup',
        });
      }
    }

    // Check for cancel callback
    if (url.includes('/paypal/cancel')) {
      navigation.goBack();
    }
  };

  const handleRetry = () => {
    initializePayPalFlow();
  };

  const renderLoading = () => (
    <View style={styles.centerContent}>
      <ActivityIndicator size="large" color="#003087" />
      <Text style={styles.loadingText}>Connecting to PayPal...</Text>
    </View>
  );

  const renderProcessing = () => (
    <View style={styles.centerContent}>
      <ActivityIndicator size="large" color="#003087" />
      <Text style={styles.loadingText}>Completing setup...</Text>
    </View>
  );

  const renderSuccess = () => (
    <View style={styles.centerContent}>
      <View style={styles.successIcon}>
        <Icon name="checkmark-circle" size={80} color="#22C55E" />
      </View>
      <Text style={styles.successTitle}>PayPal Connected!</Text>
      <Text style={styles.successText}>
        Your PayPal account has been successfully linked to your RideFlow account.
      </Text>
    </View>
  );

  const renderError = () => (
    <View style={styles.centerContent}>
      <View style={styles.errorIcon}>
        <Icon name="close-circle" size={80} color="#EF4444" />
      </View>
      <Text style={styles.errorTitle}>Connection Failed</Text>
      <Text style={styles.errorText}>
        {flowState.errorMessage || 'Unable to connect to PayPal. Please try again.'}
      </Text>
      <TouchableOpacity style={styles.retryButton} onPress={handleRetry}>
        <Icon name="refresh" size={20} color="#FFF" />
        <Text style={styles.retryButtonText}>Try Again</Text>
      </TouchableOpacity>
    </View>
  );

  const renderAuthorize = () => (
    <WebView
      source={{ uri: flowState.approvalUrl! }}
      onNavigationStateChange={handleWebViewNavigationChange}
      startInLoadingState
      renderLoading={() => (
        <View style={styles.webViewLoading}>
          <ActivityIndicator size="large" color="#003087" />
        </View>
      )}
      style={styles.webView}
    />
  );

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <Icon name="close" size={24} color="#1F2937" />
        </TouchableOpacity>
        <View style={styles.headerTitleContainer}>
          <Text style={styles.paypalLogo}>Pay</Text>
          <Text style={styles.paypalLogoBold}>Pal</Text>
        </View>
        <View style={styles.headerSpacer} />
      </View>

      {/* Content */}
      <View style={styles.content}>
        {flowState.step === 'loading' && renderLoading()}
        {flowState.step === 'authorize' && renderAuthorize()}
        {flowState.step === 'processing' && renderProcessing()}
        {flowState.step === 'success' && renderSuccess()}
        {flowState.step === 'error' && renderError()}
      </View>

      {/* Info Footer */}
      {flowState.step === 'authorize' && (
        <View style={styles.footer}>
          <Icon name="shield-checkmark" size={16} color="#6B7280" />
          <Text style={styles.footerText}>
            Secure connection to PayPal. RideFlow will never see your PayPal password.
          </Text>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFF',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  paypalLogo: {
    fontSize: 24,
    fontWeight: '400',
    color: '#003087',
    fontStyle: 'italic',
  },
  paypalLogoBold: {
    fontSize: 24,
    fontWeight: '700',
    color: '#009cde',
    fontStyle: 'italic',
  },
  headerSpacer: {
    width: 40,
  },
  content: {
    flex: 1,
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
    backgroundColor: '#003087',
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
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    backgroundColor: '#F9FAFB',
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    gap: 8,
  },
  footerText: {
    fontSize: 12,
    color: '#6B7280',
    flex: 1,
  },
});
