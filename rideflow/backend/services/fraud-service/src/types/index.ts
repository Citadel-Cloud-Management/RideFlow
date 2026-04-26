export interface FraudDetectionResult {
  isFraudulent: boolean;
  riskScore: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  detectedPatterns: string[];
  recommendation: 'ALLOW' | 'REVIEW' | 'BLOCK' | 'CHALLENGE';
  confidence: number;
  detectorResults: DetectorResult[];
  metadata: Record<string, any>;
  timestamp: Date;
}

export interface DetectorResult {
  detectorName: string;
  score: number;
  triggered: boolean;
  patterns: string[];
  evidence: Record<string, any>;
}

export interface PaymentEvent {
  eventId: string;
  userId: string;
  paymentId: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  cardBin?: string;
  cardLastFour?: string;
  merchantId?: string;
  ipAddress: string;
  deviceId?: string;
  timestamp: Date;
  metadata: Record<string, any>;
}

export interface TripEvent {
  eventId: string;
  tripId: string;
  userId: string;
  driverId: string;
  pickupLocation: GeoLocation;
  dropoffLocation: GeoLocation;
  requestedAt: Date;
  startedAt?: Date;
  completedAt?: Date;
  fare: number;
  distance: number;
  duration: number;
  route?: GeoLocation[];
  paymentMethod: string;
  deviceId?: string;
  ipAddress: string;
  metadata: Record<string, any>;
}

export interface AccountEvent {
  eventId: string;
  userId: string;
  action: 'SIGNUP' | 'LOGIN' | 'PROFILE_UPDATE' | 'PASSWORD_CHANGE' | 'PHONE_CHANGE';
  ipAddress: string;
  deviceId?: string;
  userAgent?: string;
  email?: string;
  phone?: string;
  timestamp: Date;
  metadata: Record<string, any>;
}

export interface PromoEvent {
  eventId: string;
  userId: string;
  promoCode: string;
  promoId: string;
  discountAmount: number;
  orderId?: string;
  tripId?: string;
  timestamp: Date;
  metadata: Record<string, any>;
}

export interface GeoLocation {
  latitude: number;
  longitude: number;
  accuracy?: number;
}

export interface FraudAlert {
  alertId: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  type: 'PAYMENT' | 'TRIP' | 'ACCOUNT' | 'PROMO';
  entityId: string;
  userId?: string;
  driverId?: string;
  riskScore: number;
  detectedPatterns: string[];
  evidence: Record<string, any>;
  status: 'NEW' | 'INVESTIGATING' | 'CONFIRMED' | 'FALSE_POSITIVE' | 'RESOLVED';
  assignedTo?: string;
  createdAt: Date;
  updatedAt: Date;
  resolvedAt?: Date;
  notes?: CaseNote[];
}

export interface RuleConfig {
  ruleId: string;
  name: string;
  description: string;
  enabled: boolean;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  conditions: RuleCondition[];
  actions: RuleAction[];
  priority: number;
}

export interface RuleCondition {
  field: string;
  operator: 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte' | 'in' | 'nin' | 'contains' | 'regex';
  value: any;
  timeWindow?: number; // in seconds
}

export interface RuleAction {
  type: 'ALERT' | 'BLOCK' | 'REVIEW' | 'LOG' | 'NOTIFY';
  config: Record<string, any>;
}

export interface AnomalyDetectionInput {
  features: number[];
  metadata: Record<string, any>;
}

export interface AnomalyDetectionOutput {
  isAnomaly: boolean;
  anomalyScore: number;
  normalizedScore: number;
  threshold: number;
}

export interface TimeWindowAggregation {
  userId?: string;
  driverId?: string;
  ipAddress?: string;
  deviceId?: string;
  window: number; // in seconds
  metrics: {
    count: number;
    totalAmount?: number;
    uniqueLocations?: number;
    uniquePaymentMethods?: number;
    failedAttempts?: number;
    successfulAttempts?: number;
  };
}

export interface UserBehaviorProfile {
  userId: string;
  avgTripFrequency: number;
  avgTripDistance: number;
  avgTripAmount: number;
  commonLocations: GeoLocation[];
  commonPaymentMethods: string[];
  commonDevices: string[];
  accountAge: number; // in days
  totalTrips: number;
  totalSpent: number;
  lastActivity: Date;
  riskFactors: string[];
  trustScore: number;
}

export interface FraudCase {
  caseId: string;
  userId?: string;
  driverId?: string;
  type: 'PAYMENT' | 'TRIP' | 'ACCOUNT' | 'PROMO';
  alerts: string[]; // alert IDs
  status: 'OPEN' | 'INVESTIGATING' | 'CLOSED';
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  estimatedLoss: number;
  actualLoss?: number;
  assignedTo?: string;
  createdAt: Date;
  updatedAt: Date;
  closedAt?: Date;
  resolution?: string;
  notes: CaseNote[];
}

export interface CaseNote {
  noteId: string;
  authorId: string;
  content: string;
  timestamp: Date;
}

export interface MLModelConfig {
  modelType: 'ISOLATION_FOREST' | 'AUTOENCODER' | 'RANDOM_FOREST';
  version: string;
  features: string[];
  hyperparameters: Record<string, any>;
  trainedAt: Date;
  accuracy?: number;
  precision?: number;
  recall?: number;
  f1Score?: number;
}
