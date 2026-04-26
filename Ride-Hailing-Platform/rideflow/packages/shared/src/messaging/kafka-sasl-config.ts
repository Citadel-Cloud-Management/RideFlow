/**
 * ===========================================
 * RideFlow Kafka SASL Configuration
 * Secure authentication for Kafka messaging
 * ===========================================
 *
 * This module provides secure Kafka client configuration with:
 * - SASL/SCRAM-SHA-512 authentication
 * - TLS encryption
 * - Connection pooling
 * - Automatic reconnection
 */

import { Kafka, KafkaConfig, SASLOptions, logLevel } from 'kafkajs';

// ===========================================
// TYPES & INTERFACES
// ===========================================

export interface KafkaSASLConfig {
  /** Kafka brokers (e.g., ['kafka-1:9093', 'kafka-2:9093']) */
  brokers: string[];
  /** Client ID for this service */
  clientId: string;
  /** SASL username */
  username: string;
  /** SASL password */
  password: string;
  /** SASL mechanism (default: scram-sha-512) */
  mechanism?: 'scram-sha-256' | 'scram-sha-512' | 'plain';
  /** Enable SSL/TLS (default: true) */
  ssl?: boolean;
  /** Custom CA certificate (PEM format) */
  caCert?: string;
  /** Client certificate for mTLS (PEM format) */
  clientCert?: string;
  /** Client key for mTLS (PEM format) */
  clientKey?: string;
  /** Connection timeout in ms (default: 30000) */
  connectionTimeout?: number;
  /** Request timeout in ms (default: 30000) */
  requestTimeout?: number;
  /** Log level */
  logLevel?: 'ERROR' | 'WARN' | 'INFO' | 'DEBUG';
}

export interface KafkaSecurityMetrics {
  authFailures: number;
  connectionErrors: number;
  lastAuthFailure?: Date;
  lastConnectionError?: Date;
}

// ===========================================
// KAFKA SASL CLIENT
// ===========================================

export class SecureKafkaClient {
  private kafka: Kafka;
  private metrics: KafkaSecurityMetrics = {
    authFailures: 0,
    connectionErrors: 0,
  };

  constructor(config: KafkaSASLConfig) {
    this.kafka = new Kafka(this.buildKafkaConfig(config));
  }

  private buildKafkaConfig(config: KafkaSASLConfig): KafkaConfig {
    // Build SASL options
    const sasl: SASLOptions = {
      mechanism: config.mechanism || 'scram-sha-512',
      username: config.username,
      password: config.password,
    };

    // Build SSL options
    const ssl = config.ssl !== false ? this.buildSSLConfig(config) : undefined;

    // Map log level
    const logLevelMap: Record<string, logLevel> = {
      ERROR: logLevel.ERROR,
      WARN: logLevel.WARN,
      INFO: logLevel.INFO,
      DEBUG: logLevel.DEBUG,
    };

    return {
      clientId: config.clientId,
      brokers: config.brokers,
      sasl,
      ssl,
      connectionTimeout: config.connectionTimeout || 30000,
      requestTimeout: config.requestTimeout || 30000,
      logLevel: logLevelMap[config.logLevel || 'INFO'],
      retry: {
        initialRetryTime: 100,
        retries: 8,
        maxRetryTime: 30000,
        factor: 2,
        multiplier: 1.5,
      },
    };
  }

  private buildSSLConfig(config: KafkaSASLConfig): object | boolean {
    if (config.caCert || config.clientCert) {
      return {
        rejectUnauthorized: true,
        ca: config.caCert ? [config.caCert] : undefined,
        cert: config.clientCert,
        key: config.clientKey,
      };
    }
    return true; // Use system CA store
  }

  /**
   * Get the Kafka client instance
   */
  getClient(): Kafka {
    return this.kafka;
  }

  /**
   * Get security metrics
   */
  getMetrics(): KafkaSecurityMetrics {
    return { ...this.metrics };
  }

  /**
   * Record authentication failure
   */
  recordAuthFailure(): void {
    this.metrics.authFailures++;
    this.metrics.lastAuthFailure = new Date();
  }

  /**
   * Record connection error
   */
  recordConnectionError(): void {
    this.metrics.connectionErrors++;
    this.metrics.lastConnectionError = new Date();
  }
}

// ===========================================
// CONFIGURATION HELPERS
// ===========================================

/**
 * Create Kafka SASL configuration from environment variables
 */
export function createKafkaConfigFromEnv(clientId: string): KafkaSASLConfig {
  const brokers = process.env.KAFKA_BROKERS?.split(',') || [];

  if (brokers.length === 0) {
    throw new Error('KAFKA_BROKERS environment variable not set');
  }

  const username = process.env.KAFKA_SASL_USERNAME;
  const password = process.env.KAFKA_SASL_PASSWORD;

  if (!username || !password) {
    throw new Error(
      'KAFKA_SASL_USERNAME and KAFKA_SASL_PASSWORD environment variables required'
    );
  }

  return {
    brokers,
    clientId,
    username,
    password,
    mechanism:
      (process.env.KAFKA_SASL_MECHANISM as KafkaSASLConfig['mechanism']) ||
      'scram-sha-512',
    ssl: process.env.KAFKA_SSL !== 'false',
    caCert: process.env.KAFKA_CA_CERT,
    clientCert: process.env.KAFKA_CLIENT_CERT,
    clientKey: process.env.KAFKA_CLIENT_KEY,
    connectionTimeout: parseInt(process.env.KAFKA_CONNECTION_TIMEOUT || '30000'),
    requestTimeout: parseInt(process.env.KAFKA_REQUEST_TIMEOUT || '30000'),
    logLevel: (process.env.KAFKA_LOG_LEVEL as KafkaSASLConfig['logLevel']) || 'INFO',
  };
}

/**
 * Validate Kafka SASL configuration
 */
export function validateKafkaConfig(config: KafkaSASLConfig): string[] {
  const errors: string[] = [];

  if (!config.brokers || config.brokers.length === 0) {
    errors.push('At least one broker is required');
  }

  if (!config.clientId) {
    errors.push('Client ID is required');
  }

  if (!config.username) {
    errors.push('SASL username is required');
  }

  if (!config.password) {
    errors.push('SASL password is required');
  }

  if (config.password && config.password.length < 16) {
    errors.push('SASL password should be at least 16 characters');
  }

  if (config.clientCert && !config.clientKey) {
    errors.push('Client key is required when client cert is provided');
  }

  if (config.clientKey && !config.clientCert) {
    errors.push('Client cert is required when client key is provided');
  }

  return errors;
}

// ===========================================
// KUBERNETES CONFIGMAP TEMPLATE
// ===========================================

export const KAFKA_CONFIGMAP_TEMPLATE = `
# ===========================================
# Kafka SASL Configuration ConfigMap
# ===========================================
apiVersion: v1
kind: ConfigMap
metadata:
  name: kafka-client-config
  namespace: rideflow
data:
  # Broker configuration (non-sensitive)
  KAFKA_BROKERS: "kafka-0.kafka-headless.rideflow.svc.cluster.local:9093,kafka-1.kafka-headless.rideflow.svc.cluster.local:9093,kafka-2.kafka-headless.rideflow.svc.cluster.local:9093"
  KAFKA_SASL_MECHANISM: "scram-sha-512"
  KAFKA_SSL: "true"
  KAFKA_CONNECTION_TIMEOUT: "30000"
  KAFKA_REQUEST_TIMEOUT: "30000"
  KAFKA_LOG_LEVEL: "INFO"
---
# Kafka credentials should be stored in AWS Secrets Manager
# and synced via External Secrets Operator
apiVersion: external-secrets.io/v1beta1
kind: ExternalSecret
metadata:
  name: kafka-sasl-credentials
  namespace: rideflow
spec:
  refreshInterval: 1h
  secretStoreRef:
    name: aws-secrets-manager
    kind: SecretStore
  target:
    name: kafka-sasl-secret
    creationPolicy: Owner
  data:
  - secretKey: KAFKA_SASL_USERNAME
    remoteRef:
      key: rideflow/kafka/sasl-credentials
      property: username
  - secretKey: KAFKA_SASL_PASSWORD
    remoteRef:
      key: rideflow/kafka/sasl-credentials
      property: password
`;

// ===========================================
// KAFKA SERVER CONFIGURATION (JAAS)
// ===========================================

export const KAFKA_SERVER_JAAS_CONFIG = `
# ===========================================
# Kafka Server JAAS Configuration
# Store as ConfigMap and mount to Kafka pods
# ===========================================
#
# File: /opt/kafka/config/kafka_server_jaas.conf
#
# KafkaServer {
#   org.apache.kafka.common.security.scram.ScramLoginModule required
#   username="admin"
#   password="\${KAFKA_ADMIN_PASSWORD}";
# };
#
# Client {
#   org.apache.kafka.common.security.scram.ScramLoginModule required
#   username="admin"
#   password="\${KAFKA_ADMIN_PASSWORD}";
# };
#
# ===========================================
# Kafka server.properties additions:
# ===========================================
#
# # SASL Configuration
# listeners=SASL_SSL://0.0.0.0:9093
# advertised.listeners=SASL_SSL://\${HOSTNAME}.\${KAFKA_SERVICE}.\${NAMESPACE}.svc.cluster.local:9093
# security.inter.broker.protocol=SASL_SSL
# sasl.mechanism.inter.broker.protocol=SCRAM-SHA-512
# sasl.enabled.mechanisms=SCRAM-SHA-512
#
# # SSL Configuration
# ssl.keystore.location=/etc/kafka/secrets/kafka.keystore.jks
# ssl.keystore.password=\${SSL_KEYSTORE_PASSWORD}
# ssl.key.password=\${SSL_KEY_PASSWORD}
# ssl.truststore.location=/etc/kafka/secrets/kafka.truststore.jks
# ssl.truststore.password=\${SSL_TRUSTSTORE_PASSWORD}
# ssl.client.auth=required
#
# # ACL Configuration
# authorizer.class.name=kafka.security.authorizer.AclAuthorizer
# super.users=User:admin
# allow.everyone.if.no.acl.found=false
`;

// ===========================================
// FACTORY FUNCTIONS
// ===========================================

let defaultClient: SecureKafkaClient | null = null;

/**
 * Get or create default Kafka client
 */
export function getSecureKafkaClient(
  config?: KafkaSASLConfig
): SecureKafkaClient {
  if (config) {
    defaultClient = new SecureKafkaClient(config);
  }

  if (!defaultClient) {
    throw new Error('Kafka client not initialized. Call with config first.');
  }

  return defaultClient;
}

/**
 * Initialize Kafka client from environment
 */
export function initializeKafkaClient(serviceName: string): SecureKafkaClient {
  const config = createKafkaConfigFromEnv(serviceName);
  const errors = validateKafkaConfig(config);

  if (errors.length > 0) {
    throw new Error(`Kafka configuration errors: ${errors.join(', ')}`);
  }

  return getSecureKafkaClient(config);
}
