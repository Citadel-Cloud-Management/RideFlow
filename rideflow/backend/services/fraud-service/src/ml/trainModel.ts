import * as tf from '@tensorflow/tfjs-node';
import { Redis } from 'ioredis';
import pino from 'pino';
import { IsolationForest, AutoencoderAnomalyDetector, FeatureExtractor } from './anomalyDetection';
import { loadConfig } from '../utils/config';

const logger = pino({ name: 'model-training' });

interface TrainingData {
  features: number[];
  label: number; // 0 for normal, 1 for fraud
}

export class ModelTrainer {
  private redis: Redis;
  private featureExtractor: FeatureExtractor;

  constructor(redis: Redis) {
    this.redis = redis;
    this.featureExtractor = new FeatureExtractor();
  }

  async collectTrainingData(eventType: string, daysBack: number = 30): Promise<TrainingData[]> {
    logger.info(`Collecting training data for ${eventType} (last ${daysBack} days)`);

    const data: TrainingData[] = [];
    const now = new Date();
    const cutoff = new Date(now.getTime() - daysBack * 24 * 60 * 60 * 1000);

    // Get historical events from Redis
    const pattern = `${eventType}:*`;
    const keys = await this.redis.keys(pattern);

    logger.info(`Found ${keys.length} events`);

    for (const key of keys) {
      const eventData = await this.redis.get(key);
      if (!eventData) continue;

      try {
        const event = JSON.parse(eventData);
        const eventDate = new Date(event.timestamp);

        if (eventDate < cutoff) continue;

        // Extract features based on event type
        let features: number[] = [];
        switch (eventType) {
          case 'payment':
            features = this.featureExtractor.extractPaymentFeatures(event);
            break;
          case 'trip':
            features = this.featureExtractor.extractTripFeatures(event);
            break;
          case 'account':
            features = this.featureExtractor.extractAccountFeatures(event);
            break;
          case 'promo':
            features = this.featureExtractor.extractPromoFeatures(event);
            break;
        }

        // Get label (0 = normal, 1 = fraud)
        const label = event.isFraud ? 1 : 0;

        data.push({ features, label });
      } catch (error) {
        logger.warn({ event: 'parse-error', key, error });
      }
    }

    logger.info(`Collected ${data.length} training samples`);
    return data;
  }

  async trainIsolationForest(
    trainingData: TrainingData[],
    numTrees: number = 100,
    sampleSize: number = 256
  ): Promise<IsolationForest> {
    logger.info('Training Isolation Forest model');

    // Filter for normal data only (unsupervised learning)
    const normalData = trainingData
      .filter(d => d.label === 0)
      .map(d => d.features);

    if (normalData.length < 1000) {
      logger.warn(`Insufficient training data: ${normalData.length} samples`);
      throw new Error('Insufficient training data');
    }

    const model = new IsolationForest(numTrees, sampleSize, 0.1);
    await model.train(normalData);

    logger.info('Isolation Forest training complete');

    // Evaluate on test set
    const testData = trainingData.slice(-Math.floor(trainingData.length * 0.2));
    const metrics = this.evaluateModel(model, testData);

    logger.info({
      event: 'model-evaluation',
      metrics,
    });

    return model;
  }

  async trainAutoencoder(
    trainingData: TrainingData[],
    inputDim: number,
    encodingDim: number = 16,
    epochs: number = 50
  ): Promise<AutoencoderAnomalyDetector> {
    logger.info('Training Autoencoder model');

    // Filter for normal data only
    const normalData = trainingData
      .filter(d => d.label === 0)
      .map(d => d.features);

    if (normalData.length < 1000) {
      logger.warn(`Insufficient training data: ${normalData.length} samples`);
      throw new Error('Insufficient training data');
    }

    const model = new AutoencoderAnomalyDetector(inputDim, encodingDim);
    await model.train(normalData, epochs, 32, 0.2);

    logger.info('Autoencoder training complete');

    // Evaluate on test set
    const testData = trainingData.slice(-Math.floor(trainingData.length * 0.2));
    const metrics = await this.evaluateAutoencoderModel(model, testData);

    logger.info({
      event: 'model-evaluation',
      metrics,
    });

    return model;
  }

  private evaluateModel(model: IsolationForest, testData: TrainingData[]): any {
    let truePositives = 0;
    let falsePositives = 0;
    let trueNegatives = 0;
    let falseNegatives = 0;

    for (const sample of testData) {
      const prediction = model.detect({
        features: sample.features,
        metadata: {},
      });

      if (prediction.isAnomaly && sample.label === 1) {
        truePositives++;
      } else if (prediction.isAnomaly && sample.label === 0) {
        falsePositives++;
      } else if (!prediction.isAnomaly && sample.label === 0) {
        trueNegatives++;
      } else if (!prediction.isAnomaly && sample.label === 1) {
        falseNegatives++;
      }
    }

    const precision = truePositives / (truePositives + falsePositives);
    const recall = truePositives / (truePositives + falseNegatives);
    const f1Score = 2 * (precision * recall) / (precision + recall);
    const accuracy = (truePositives + trueNegatives) / testData.length;

    return {
      precision: precision.toFixed(4),
      recall: recall.toFixed(4),
      f1Score: f1Score.toFixed(4),
      accuracy: accuracy.toFixed(4),
      truePositives,
      falsePositives,
      trueNegatives,
      falseNegatives,
    };
  }

  private async evaluateAutoencoderModel(
    model: AutoencoderAnomalyDetector,
    testData: TrainingData[]
  ): Promise<any> {
    let truePositives = 0;
    let falsePositives = 0;
    let trueNegatives = 0;
    let falseNegatives = 0;

    for (const sample of testData) {
      const prediction = await model.detect({
        features: sample.features,
        metadata: {},
      });

      if (prediction.isAnomaly && sample.label === 1) {
        truePositives++;
      } else if (prediction.isAnomaly && sample.label === 0) {
        falsePositives++;
      } else if (!prediction.isAnomaly && sample.label === 0) {
        trueNegatives++;
      } else if (!prediction.isAnomaly && sample.label === 1) {
        falseNegatives++;
      }
    }

    const precision = truePositives / (truePositives + falsePositives);
    const recall = truePositives / (truePositives + falseNegatives);
    const f1Score = 2 * (precision * recall) / (precision + recall);
    const accuracy = (truePositives + trueNegatives) / testData.length;

    return {
      precision: precision.toFixed(4),
      recall: recall.toFixed(4),
      f1Score: f1Score.toFixed(4),
      accuracy: accuracy.toFixed(4),
      truePositives,
      falsePositives,
      trueNegatives,
      falseNegatives,
    };
  }

  async saveModel(model: IsolationForest | AutoencoderAnomalyDetector, name: string): Promise<void> {
    const config = loadConfig();
    const modelPath = `${config.ML_MODEL_PATH}/${name}`;

    if (model instanceof IsolationForest) {
      const modelData = model.save();
      await this.redis.setex(
        `ml:model:${name}`,
        86400 * 30, // 30 days
        JSON.stringify(modelData)
      );
      logger.info(`Isolation Forest model saved: ${name}`);
    } else {
      await model.save(modelPath);
      logger.info(`Autoencoder model saved: ${modelPath}`);
    }

    // Store model metadata
    await this.redis.hset(`ml:model:metadata:${name}`, {
      trainedAt: new Date().toISOString(),
      type: model instanceof IsolationForest ? 'ISOLATION_FOREST' : 'AUTOENCODER',
      version: '1.0.0',
    });
  }
}

// CLI entry point
async function main() {
  const config = loadConfig();
  const redis = new Redis({
    host: config.REDIS_HOST,
    port: parseInt(config.REDIS_PORT),
    password: config.REDIS_PASSWORD,
  });

  const trainer = new ModelTrainer(redis);

  try {
    // Train models for each event type
    const eventTypes = ['payment', 'trip', 'account', 'promo'];

    for (const eventType of eventTypes) {
      logger.info(`\n=== Training models for ${eventType} events ===`);

      // Collect training data
      const trainingData = await trainer.collectTrainingData(eventType, 30);

      if (trainingData.length < 1000) {
        logger.warn(`Skipping ${eventType}: insufficient data`);
        continue;
      }

      // Train Isolation Forest
      const isolationForest = await trainer.trainIsolationForest(trainingData);
      await trainer.saveModel(isolationForest, `${eventType}_isolation_forest`);

      // Train Autoencoder (if enough data)
      if (trainingData.length > 5000) {
        const inputDim = trainingData[0].features.length;
        const autoencoder = await trainer.trainAutoencoder(trainingData, inputDim);
        await trainer.saveModel(autoencoder, `${eventType}_autoencoder`);
      }
    }

    logger.info('\n=== Model training complete ===');
  } catch (error) {
    logger.error({
      event: 'training-error',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    process.exit(1);
  } finally {
    await redis.quit();
  }
}

// Run if executed directly
if (require.main === module) {
  main();
}

// ModelTrainer is already exported at class declaration
