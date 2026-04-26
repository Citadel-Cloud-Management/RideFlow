/**
 * Example: Integrating OpenTelemetry with Payment Service
 *
 * This example shows payment processing with metrics and tracing,
 * including external API calls.
 */

import express from 'express';
import { trace, SpanStatusCode, context } from '@opentelemetry/api';
import {
  setupObservability,
  recordPayment,
  performanceMetrics,
  errorMetrics,
} from '@rideflow/shared/observability';

const app = express();
const tracer = trace.getTracer('payment-service');

// Initialize observability
setupObservability(app, {
  serviceName: 'payment-service',
  serviceVersion: '1.0.0',
});

app.use(express.json());

app.post('/payments', async (req, res) => {
  const { amount, provider, rideId, customerId } = req.body;

  // Create main payment span
  const paymentSpan = tracer.startSpan('processPayment', {
    attributes: {
      'payment.amount': amount,
      'payment.provider': provider,
      'payment.ride_id': rideId,
      'payment.customer_id': customerId,
    },
  });

  try {
    // Step 1: Validate payment method
    const validateSpan = tracer.startSpan('validatePaymentMethod');
    const paymentMethod = await validatePaymentMethod(customerId, provider);
    validateSpan.setAttribute('payment.method_id', paymentMethod.id);
    validateSpan.end();

    // Step 2: Process with external provider
    const providerSpan = tracer.startSpan('externalProviderCall', {
      attributes: {
        'external.service': provider,
        'external.operation': 'charge',
      },
    });

    const externalStart = Date.now();
    performanceMetrics.externalApiCalls.add(1, {
      api: provider,
      endpoint: '/charge',
    });

    let charge;
    try {
      charge = await processWithProvider(provider, {
        amount,
        paymentMethod: paymentMethod.id,
        metadata: { rideId },
      });

      const externalDuration = Date.now() - externalStart;
      performanceMetrics.externalApiDuration.record(externalDuration, {
        api: provider,
        endpoint: '/charge',
        status: 'success',
      });

      providerSpan.setAttribute('charge.id', charge.id);
      providerSpan.setAttribute('charge.status', charge.status);
      providerSpan.setStatus({ code: SpanStatusCode.OK });
    } catch (error) {
      const externalDuration = Date.now() - externalStart;
      performanceMetrics.externalApiDuration.record(externalDuration, {
        api: provider,
        endpoint: '/charge',
        status: 'error',
      });

      providerSpan.setStatus({
        code: SpanStatusCode.ERROR,
        message: error.message,
      });
      providerSpan.recordException(error);
      throw error;
    } finally {
      providerSpan.end();
    }

    // Step 3: Save transaction record
    const saveSpan = tracer.startSpan('saveTransaction');
    const transaction = await saveTransaction({
      rideId,
      customerId,
      amount,
      provider,
      chargeId: charge.id,
      status: 'completed',
    });
    saveSpan.setAttribute('transaction.id', transaction.id);
    saveSpan.end();

    // Step 4: Update ride payment status
    const updateSpan = tracer.startSpan('updateRideStatus');
    await updateRidePaymentStatus(rideId, 'paid');
    updateSpan.end();

    // Record successful payment
    recordPayment(amount, provider, true);
    paymentSpan.setStatus({ code: SpanStatusCode.OK });
    paymentSpan.setAttribute('payment.transaction_id', transaction.id);

    res.json({
      success: true,
      transaction,
      charge,
    });
  } catch (error) {
    // Record failed payment
    recordPayment(amount, provider, false);
    errorMetrics.paymentFailures.add(1, {
      provider,
      error_type: error.code || 'unknown',
    });

    paymentSpan.setStatus({
      code: SpanStatusCode.ERROR,
      message: error.message,
    });
    paymentSpan.recordException(error);

    res.status(400).json({
      success: false,
      error: error.message,
    });
  } finally {
    paymentSpan.end();
  }
});

// Refund endpoint
app.post('/payments/:transactionId/refund', async (req, res) => {
  const { transactionId } = req.params;
  const { amount, reason } = req.body;

  const refundSpan = tracer.startSpan('processRefund', {
    attributes: {
      'refund.transaction_id': transactionId,
      'refund.amount': amount,
      'refund.reason': reason,
    },
  });

  try {
    // Get original transaction
    const transaction = await getTransaction(transactionId);

    // Process refund with provider
    const providerSpan = tracer.startSpan('externalRefundCall');
    const externalStart = Date.now();

    const refund = await processRefundWithProvider(transaction.provider, {
      chargeId: transaction.chargeId,
      amount,
    });

    performanceMetrics.externalApiDuration.record(Date.now() - externalStart, {
      api: transaction.provider,
      endpoint: '/refund',
      status: 'success',
    });

    providerSpan.setAttribute('refund.id', refund.id);
    providerSpan.end();

    // Save refund record
    const refundRecord = await saveRefund({
      transactionId,
      amount,
      reason,
      refundId: refund.id,
      status: 'completed',
    });

    refundSpan.setStatus({ code: SpanStatusCode.OK });

    res.json({
      success: true,
      refund: refundRecord,
    });
  } catch (error) {
    refundSpan.setStatus({
      code: SpanStatusCode.ERROR,
      message: error.message,
    });
    refundSpan.recordException(error);

    res.status(400).json({
      success: false,
      error: error.message,
    });
  } finally {
    refundSpan.end();
  }
});

app.listen(3002, () => {
  console.log('Payment service listening on port 3002');
});

// Placeholder functions
async function validatePaymentMethod(customerId: string, provider: string): Promise<any> {
  return { id: 'pm_123', type: 'card' };
}

async function processWithProvider(provider: string, data: any): Promise<any> {
  // Simulate external API call
  return {
    id: 'ch_123',
    status: 'succeeded',
    amount: data.amount,
  };
}

async function saveTransaction(data: any): Promise<any> {
  return { id: 'txn_123', ...data };
}

async function updateRidePaymentStatus(rideId: string, status: string): Promise<void> {
  // Implementation
}

async function getTransaction(id: string): Promise<any> {
  return {
    id,
    chargeId: 'ch_123',
    provider: 'stripe',
    amount: 25.00,
  };
}

async function processRefundWithProvider(provider: string, data: any): Promise<any> {
  return {
    id: 'ref_123',
    status: 'succeeded',
  };
}

async function saveRefund(data: any): Promise<any> {
  return { id: 'ref_record_123', ...data };
}
