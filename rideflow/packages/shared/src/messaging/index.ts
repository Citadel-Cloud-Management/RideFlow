/**
 * ===========================================
 * RideFlow Messaging Module
 * Secure message handling for SQS/SNS/Kafka
 * ===========================================
 */

// Message signing for SQS/SNS
export {
  MessageSigner,
  SignedMessage,
  MessageMetadata,
  MessageSigningConfig,
  VerificationResult,
  createSignedSQSMessage,
  verifySignedSQSMessage,
  createSignedSNSMessage,
  verifySignedSNSMessage,
  getMessageSigner,
  initializeMessageSigner,
} from './message-signing';

// Kafka SASL configuration
export {
  SecureKafkaClient,
  KafkaSASLConfig,
  KafkaSecurityMetrics,
  createKafkaConfigFromEnv,
  validateKafkaConfig,
  getSecureKafkaClient,
  initializeKafkaClient,
  KAFKA_CONFIGMAP_TEMPLATE,
  KAFKA_SERVER_JAAS_CONFIG,
} from './kafka-sasl-config';
