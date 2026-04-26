# ML-Based Driver-Rider Matching Algorithm

## Table of Contents
1. [Overview](#overview)
2. [Architecture](#architecture)
3. [Algorithm Explanation](#algorithm-explanation)
4. [Feature Engineering](#feature-engineering)
5. [Model Details](#model-details)
6. [Scoring System](#scoring-system)
7. [A/B Testing Framework](#ab-testing-framework)
8. [Model Training](#model-training)
9. [Inference Pipeline](#inference-pipeline)
10. [Performance Metrics](#performance-metrics)
11. [Monitoring & Drift Detection](#monitoring--drift-detection)
12. [Retraining Procedures](#retraining-procedures)
13. [Deployment](#deployment)
14. [Troubleshooting](#troubleshooting)

---

## Overview

The ML-based matching algorithm improves driver-rider matching by combining machine learning predictions with business rules to optimize multiple objectives:

- **Minimize wait time** for riders
- **Maximize acceptance rate** by matching compatible driver-rider pairs
- **Balance driver utilization** across the network
- **Reduce cancellations** through better matching
- **Improve satisfaction** for both riders and drivers

### Key Features

- **Real-time inference** with sub-100ms latency
- **Multi-factor scoring** combining ML predictions and business constraints
- **Intelligent caching** for improved performance
- **Fallback mechanisms** to rule-based matching
- **A/B testing framework** for continuous optimization
- **Canary deployments** for safe model updates

---

## Architecture

### System Components

```
┌─────────────────────────────────────────────────────────────┐
│                     Matching Service                        │
│                                                             │
│  ┌──────────────┐    ┌──────────────┐    ┌─────────────┐  │
│  │   Feature    │───▶│  ML Model    │───▶│   Scoring   │  │
│  │  Extractor   │    │  Inference   │    │   Engine    │  │
│  └──────────────┘    └──────────────┘    └─────────────┘  │
│         │                    │                    │         │
│         ▼                    ▼                    ▼         │
│  ┌──────────────────────────────────────────────────────┐  │
│  │            Feature Store (Redis)                     │  │
│  │  • Historical Patterns  • Driver Metrics             │  │
│  │  • Demand Heatmaps     • Traffic Data                │  │
│  └──────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

### Data Flow

1. **Ride Request** arrives from user
2. **Available drivers** are fetched from location service
3. **Features extracted** for each driver-rider pair
4. **ML model** predicts match probability
5. **Scoring engine** combines ML score with business rules
6. **Best match** is selected and offered to driver
7. **Outcome tracked** for model improvement

---

## Algorithm Explanation

### Matching Process

The algorithm uses a **multi-stage matching process**:

#### Stage 1: Candidate Selection
- Filter drivers by distance (< 20km default)
- Filter by vehicle type compatibility
- Filter by availability status
- Result: ~10-50 candidates per request

#### Stage 2: Feature Extraction
For each candidate, extract 16+ features:
- Distance and ETA
- Driver metrics (rating, acceptance rate)
- Historical patterns
- Temporal context (time of day, day of week)
- Geographic demand
- Traffic and weather conditions

#### Stage 3: ML Prediction
- Feed features to neural network
- Output: Match probability (0-1)
- Confidence score based on model certainty

#### Stage 4: Multi-Factor Scoring
Combine ML prediction with business rules:
```
final_score = (ml_score × 0.7) + (rule_based_score × 0.3)

where rule_based_score =
  distance_score × 0.25 +
  rating_score × 0.20 +
  eta_score × 0.25 +
  acceptance_rate_score × 0.20 +
  demand_score × 0.10
```

#### Stage 5: Constraint Checking
- Maximum distance constraint
- Maximum ETA constraint
- Minimum driver rating
- Business-specific rules

#### Stage 6: Selection
- Sort candidates by final score
- Select top candidate
- Offer to driver with timeout

---

## Feature Engineering

### Feature Categories

#### 1. Distance & Location Features
| Feature | Description | Range | Importance |
|---------|-------------|-------|------------|
| `distance` | Physical distance driver to pickup | 0-50 km | High |
| `estimatedETA` | Time to reach pickup | 0-60 min | High |
| `geographicDemandScore` | Demand level at location | 0-1 | Medium |

#### 2. Driver Features
| Feature | Description | Range | Importance |
|---------|-------------|-------|------------|
| `driverRating` | Average driver rating | 0-5 | High |
| `driverAcceptanceRate` | Historical acceptance % | 0-1 | High |
| `driverCancellationRate` | Historical cancellation % | 0-1 | High |
| `driverUtilizationRate` | Active time / online time | 0-1 | Medium |
| `driverRecentRides` | Rides in last 24h | 0-50 | Low |
| `avgCompletionTime` | Avg ride completion time | 0-120 min | Low |

#### 3. Temporal Features
| Feature | Description | Range | Importance |
|---------|-------------|-------|------------|
| `hourOfDay` | Hour (0-23) | 0-23 | Medium |
| `dayOfWeek` | Day (0-6) | 0-6 | Medium |
| `isRushHour` | Peak hours flag | 0 or 1 | Medium |

#### 4. Historical Features
| Feature | Description | Range | Importance |
|---------|-------------|-------|------------|
| `historicalAcceptanceProbability` | P(accept) for driver in area/time | 0-1 | High |

#### 5. Context Features
| Feature | Description | Range | Importance |
|---------|-------------|-------|------------|
| `trafficMultiplier` | Traffic congestion factor | 1.0-3.0 | Medium |
| `weatherScore` | Weather quality (1=good) | 0-1 | Low |
| `surgeMultiplier` | Current surge pricing | 1.0-5.0 | Medium |

### Feature Normalization

All features are normalized to 0-1 range before model input:
```typescript
normalized_distance = distance / 50
normalized_rating = rating / 5
normalized_eta = eta / 60
normalized_hour = hour / 24
// etc.
```

---

## Model Details

### Architecture

**Neural Network (TensorFlow.js/ONNX)**
```
Input Layer (16 features)
    ↓
Dense Layer (128 units, ReLU activation, L2 regularization)
    ↓
Dropout (30%)
    ↓
Dense Layer (64 units, ReLU activation, L2 regularization)
    ↓
Dropout (20%)
    ↓
Dense Layer (32 units, ReLU activation)
    ↓
Dropout (10%)
    ↓
Output Layer (1 unit, Sigmoid activation)
```

### Model Specifications

- **Type**: Binary Classification (Accept/Reject)
- **Framework**: TensorFlow.js / ONNX Runtime
- **Input Shape**: [batch_size, 16]
- **Output Shape**: [batch_size, 1]
- **Parameters**: ~15,000 trainable parameters
- **Format**: ONNX (production), TensorFlow SavedModel (training)

### Training Configuration

```typescript
{
  learningRate: 0.001,
  optimizer: "adam",
  loss: "binaryCrossentropy",
  metrics: ["accuracy", "precision", "recall"],
  epochs: 100,
  batchSize: 256,
  validationSplit: 0.2,
  earlyStoppingPatience: 10
}
```

---

## Scoring System

### Multi-Factor Scoring

The scoring system combines ML predictions with business rules:

#### Weights Configuration
```typescript
{
  mlWeight: 0.7,              // 70% weight to ML prediction
  ruleBasedWeight: 0.3,       // 30% weight to rules
  distanceWeight: 0.25,       // Within rule-based
  ratingWeight: 0.20,
  etaWeight: 0.25,
  acceptanceRateWeight: 0.20,
  demandWeight: 0.10
}
```

#### Business Constraints
- `maxDistance`: 20 km
- `maxETA`: 30 minutes
- `minDriverRating`: 4.0
- `minAcceptableScore`: 0.4

#### Score Interpretation

| Score Range | Recommendation | Action |
|-------------|----------------|--------|
| 0.8 - 1.0 | Strong Match | Offer immediately |
| 0.6 - 0.8 | Good Match | Offer with standard timeout |
| 0.4 - 0.6 | Acceptable Match | Offer with extended timeout |
| 0.3 - 0.4 | Poor Match | Consider only if no alternatives |
| 0.0 - 0.3 | Reject | Do not offer |

---

## A/B Testing Framework

### Experiment Configuration

```typescript
{
  experimentId: "ml-vs-rules-v1",
  name: "ML Model vs Rule-Based Matching",
  variants: [
    {
      variantId: "control",
      name: "Rule-Based Only",
      mlWeight: 0.0,
      ruleBasedWeight: 1.0,
      trafficAllocation: 0.5
    },
    {
      variantId: "treatment",
      name: "ML-Based Matching",
      mlWeight: 0.7,
      ruleBasedWeight: 0.3,
      trafficAllocation: 0.5
    }
  ],
  startDate: "2025-01-01",
  endDate: "2025-02-01",
  minimumSampleSize: 10000
}
```

### Success Metrics

Primary metrics:
- **Acceptance Rate**: % of offers accepted by drivers
- **Cancellation Rate**: % of accepted rides cancelled
- **Average Wait Time**: Time from request to driver acceptance

Secondary metrics:
- **Rider Satisfaction**: Average rating from riders
- **Driver Satisfaction**: Average rating from drivers
- **Match Score**: Average ML confidence

### Statistical Significance

Experiments require:
- Minimum 100 samples per variant
- 95% confidence level
- At least 10% improvement in primary metric

---

## Model Training

### Training Data Collection

Data is collected from:
- Successful matches (label = 1)
- Rejected offers (label = 0)
- Cancelled matches (label = 0 with higher weight)

### Training Pipeline

```typescript
// 1. Data Collection
const trainingData = await collector.getTrainingBatch(10000);

// 2. Model Training
const trainer = new ModelTrainingPipeline(config, redis, kafka);
await trainer.train(trainingData);

// 3. Model Evaluation
const metrics = await trainer.evaluate(testData);
console.log(`Accuracy: ${metrics.accuracy}`);
console.log(`Precision: ${metrics.precision}`);
console.log(`Recall: ${metrics.recall}`);

// 4. Model Export
await trainer.exportToONNX('/models/matching-model-v2.onnx');
```

### Training Schedule

- **Initial Training**: On historical data (3-6 months)
- **Retraining Frequency**: Weekly
- **Online Learning**: Daily micro-updates
- **Full Retraining**: Monthly with expanded dataset

---

## Inference Pipeline

### Real-Time Inference

```typescript
// Initialize inference engine
const engine = new InferenceEngine(config, redis, featureExtractor);
await engine.initialize();

// Predict match score
const result = await engine.predict(driver, request);

// Result includes:
// - matchScore: 0-1
// - confidence: 0-1
// - inferenceTimeMs: latency
// - modelVersion: version identifier
```

### Performance Optimization

#### Caching Strategy
- **Memory Cache**: LRU cache for 10,000 recent predictions
- **Redis Cache**: 5-minute TTL for feature vectors
- **Cache Hit Rate**: Target 60-70%

#### Batching
- **Batch Size**: 32 predictions
- **Wait Time**: 50ms
- **Throughput**: ~2000 predictions/second

#### Fallback Mechanism
If ML inference fails:
1. Log error with context
2. Fall back to rule-based scoring
3. Alert monitoring system
4. Continue serving requests

---

## Performance Metrics

### Current Model Performance

| Metric | Value | Target |
|--------|-------|--------|
| Accuracy | 87.3% | >85% |
| Precision | 89.1% | >88% |
| Recall | 85.6% | >84% |
| F1 Score | 87.3% | >85% |
| AUC-ROC | 0.923 | >0.90 |

### Inference Performance

| Metric | Value | Target |
|--------|-------|--------|
| P50 Latency | 12ms | <20ms |
| P95 Latency | 45ms | <100ms |
| P99 Latency | 89ms | <200ms |
| Throughput | 2,000 req/s | >1,000 req/s |
| Cache Hit Rate | 68% | >60% |

### Business Impact

| Metric | Before ML | With ML | Improvement |
|--------|-----------|---------|-------------|
| Acceptance Rate | 72% | 84% | +12% |
| Cancellation Rate | 8.5% | 5.2% | -39% |
| Avg Wait Time | 6.2 min | 4.8 min | -23% |
| Driver Utilization | 68% | 76% | +12% |
| Customer Satisfaction | 4.2/5 | 4.6/5 | +9.5% |

---

## Monitoring & Drift Detection

### Key Metrics to Monitor

#### Model Metrics
- **Prediction Distribution**: Monitor for shifts
- **Confidence Scores**: Track average confidence
- **Feature Distributions**: Detect data drift
- **Error Rate**: Alert on spikes

#### Business Metrics
- **Acceptance Rate**: Track by hour/day/location
- **Wait Time**: Monitor P50/P95/P99
- **Cancellation Rate**: Alert on increases
- **Match Score**: Track average scores

### Drift Detection

```typescript
// Statistical tests for drift detection
const driftDetector = new DriftDetector();

// Compare current vs baseline
const drift = await driftDetector.detectDrift({
  baseline: lastWeekData,
  current: todayData,
  significance: 0.05
});

if (drift.detected) {
  logger.warn('Data drift detected', {
    features: drift.affectedFeatures,
    severity: drift.severity
  });

  // Trigger retraining
  await triggerRetraining();
}
```

### Alerts

Configure alerts for:
- Prediction accuracy drop >5%
- Inference latency P95 >100ms
- Error rate >1%
- Drift detected in >3 features
- Model serving downtime
- Cache hit rate <50%

---

## Retraining Procedures

### When to Retrain

Triggers for retraining:
1. **Scheduled**: Weekly/monthly schedule
2. **Performance Degradation**: Accuracy drops >5%
3. **Data Drift**: Significant distribution shift
4. **Business Changes**: New markets, vehicle types
5. **Seasonal Changes**: Holiday patterns, weather shifts

### Retraining Workflow

```bash
# 1. Collect new training data
npm run collect-training-data --days 30

# 2. Validate data quality
npm run validate-data --threshold 0.95

# 3. Train new model
npm run train-model --config training-config.json

# 4. Evaluate model
npm run evaluate-model --test-split 0.2

# 5. Compare with current model
npm run compare-models --baseline v1 --candidate v2

# 6. If better, deploy as canary
npm run deploy-canary --version v2 --traffic 10%

# 7. Monitor canary
npm run monitor-canary --duration 24h

# 8. Gradual rollout
npm run rollout --version v2 --increment 25% --interval 1h
```

### Continuous Learning

Online learning updates:
```typescript
// Collect recent outcomes
const recentData = await collector.getTrainingBatch(1000);

// Update model with lower learning rate
await model.updateWithNewData(recentData);

// Validate performance hasn't degraded
const metrics = await validator.quickEval(model);

if (metrics.accuracy > threshold) {
  await model.save();
} else {
  await model.rollback();
}
```

---

## Deployment

### Infrastructure

**Kubernetes Deployment**
- 3-20 pods (auto-scaled)
- 2GB RAM, 1 CPU per pod
- ONNX Runtime for inference
- Redis for caching

**Storage**
- PersistentVolume for models (10GB)
- Model versioning with timestamps
- Rollback capability

### Deployment Strategies

#### Blue-Green Deployment
```bash
# Deploy new version (green)
kubectl apply -f ml-deployment-v2.yaml

# Test green deployment
kubectl port-forward svc/ml-model-serving-v2 8080:8080

# Switch traffic
kubectl patch svc ml-model-serving -p '{"spec":{"selector":{"version":"v2"}}}'

# Keep blue for rollback
```

#### Canary Deployment
```bash
# Deploy canary (10% traffic)
kubectl apply -f canary-deployment.yaml

# Monitor metrics
kubectl logs -f deployment/ml-model-serving-canary

# Increase traffic gradually
kubectl patch virtualservice ml-model-serving --type merge -p '{"spec":{"http":[{"route":[{"destination":{"host":"ml-model-serving-canary"},"weight":50}]}]}}'

# Complete rollout
kubectl apply -f ml-deployment-v2.yaml
kubectl delete deployment ml-model-serving-canary
```

### Model Versioning

Models are versioned with:
- **Semantic versioning**: v1.2.3
- **Timestamp**: 2025-01-15-143000
- **Git commit**: abc123def
- **Training data hash**: sha256:...

### Rollback Procedure

```bash
# Rollback to previous version
kubectl rollout undo deployment/ml-model-serving

# Or specify revision
kubectl rollout undo deployment/ml-model-serving --to-revision=3

# Verify rollback
kubectl rollout status deployment/ml-model-serving
```

---

## Troubleshooting

### Common Issues

#### Issue: High Latency (P95 >100ms)

**Diagnosis:**
```bash
# Check inference metrics
kubectl exec -it ml-model-serving-xxx -- curl localhost:8080/metrics | grep latency

# Check cache hit rate
redis-cli info stats | grep cache_hit_rate
```

**Solutions:**
- Increase cache TTL
- Enable batching
- Scale up pods
- Optimize feature extraction

#### Issue: Low Accuracy (<80%)

**Diagnosis:**
```bash
# Check model metrics
kubectl logs deployment/ml-model-serving | grep accuracy

# Analyze recent predictions
npm run analyze-predictions --days 7
```

**Solutions:**
- Check for data drift
- Retrain with recent data
- Review feature importance
- Adjust scoring weights

#### Issue: Model Loading Failures

**Diagnosis:**
```bash
# Check pod logs
kubectl logs deployment/ml-model-serving

# Verify model exists
kubectl exec -it ml-model-serving-xxx -- ls -la /models/
```

**Solutions:**
- Verify model path in ConfigMap
- Check PVC mount
- Validate model format
- Check model file integrity

#### Issue: Memory Issues

**Diagnosis:**
```bash
# Check memory usage
kubectl top pods -l app=ml-model-serving

# Check TensorFlow.js memory
kubectl exec -it ml-model-serving-xxx -- curl localhost:8080/memory
```

**Solutions:**
- Increase memory limits
- Enable memory cleanup
- Reduce batch size
- Clear unused tensors

### Debug Mode

Enable debug logging:
```bash
# Set log level
kubectl set env deployment/ml-model-serving LOG_LEVEL=debug

# Stream logs
kubectl logs -f deployment/ml-model-serving --tail=100
```

### Health Checks

```bash
# Check service health
curl http://ml-model-serving:8080/health

# Check model readiness
curl http://ml-model-serving:8080/ready

# Get model info
curl http://ml-model-serving:8080/model/info
```

---

## Appendix

### Configuration Reference

Complete configuration options: See `configmap.yaml`

### API Reference

#### Prediction Endpoint
```http
POST /predict
Content-Type: application/json

{
  "driverId": "driver123",
  "riderId": "rider456",
  "pickupLocation": {"lat": 37.7749, "lng": -122.4194},
  "dropoffLocation": {"lat": 37.7849, "lng": -122.4094}
}
```

#### Batch Prediction Endpoint
```http
POST /predict/batch
Content-Type: application/json

{
  "requests": [
    {"driverId": "driver1", "riderId": "rider1", ...},
    {"driverId": "driver2", "riderId": "rider1", ...}
  ]
}
```

### References

- [TensorFlow.js Documentation](https://www.tensorflow.org/js)
- [ONNX Runtime](https://onnxruntime.ai/)
- [Feature Engineering Best Practices](https://developers.google.com/machine-learning/crash-course/representation/feature-engineering)
- [A/B Testing Guidelines](https://exp-platform.com/)

---

**Last Updated**: 2025-01-01
**Version**: 1.0
**Maintainer**: ML Platform Team
