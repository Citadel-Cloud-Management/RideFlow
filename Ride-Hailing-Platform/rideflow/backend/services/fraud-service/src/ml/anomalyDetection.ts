import * as tf from '@tensorflow/tfjs-node';
import { Matrix } from 'ml-matrix';
import pino from 'pino';
import { AnomalyDetectionInput, AnomalyDetectionOutput } from '../types';

const logger = pino({ name: 'anomaly-detection' });

/**
 * Isolation Forest implementation for anomaly detection
 * Based on the paper: "Isolation Forest" by Liu, Ting, and Zhou (2008)
 */
export class IsolationForest {
  private trees: IsolationTree[] = [];
  private numTrees: number;
  private sampleSize: number;
  private contamination: number;
  private threshold: number = 0.5;

  constructor(
    numTrees: number = 100,
    sampleSize: number = 256,
    contamination: number = 0.1
  ) {
    this.numTrees = numTrees;
    this.sampleSize = sampleSize;
    this.contamination = contamination;
  }

  async train(data: number[][]): Promise<void> {
    logger.info(`Training Isolation Forest with ${data.length} samples`);

    this.trees = [];
    for (let i = 0; i < this.numTrees; i++) {
      const sample = this.sampleData(data, this.sampleSize);
      const tree = new IsolationTree();
      tree.build(sample, 0);
      this.trees.push(tree);
    }

    // Calculate threshold based on contamination
    const scores = data.map(point => this.predict(point));
    scores.sort((a, b) => b - a);
    const thresholdIndex = Math.floor(scores.length * this.contamination);
    this.threshold = scores[thresholdIndex];

    logger.info(`Training complete. Threshold: ${this.threshold}`);
  }

  predict(point: number[]): number {
    const avgPathLength = this.trees.reduce((sum, tree) => {
      return sum + tree.pathLength(point, 0);
    }, 0) / this.trees.length;

    const c = this.avgPathLengthOfUnsuccessfulSearch(this.sampleSize);
    const anomalyScore = Math.pow(2, -avgPathLength / c);

    return anomalyScore;
  }

  detect(input: AnomalyDetectionInput): AnomalyDetectionOutput {
    const anomalyScore = this.predict(input.features);
    const isAnomaly = anomalyScore > this.threshold;

    return {
      isAnomaly,
      anomalyScore,
      normalizedScore: anomalyScore,
      threshold: this.threshold,
    };
  }

  private sampleData(data: number[][], size: number): number[][] {
    const sample: number[][] = [];
    for (let i = 0; i < size && i < data.length; i++) {
      const randomIndex = Math.floor(Math.random() * data.length);
      sample.push(data[randomIndex]);
    }
    return sample;
  }

  private avgPathLengthOfUnsuccessfulSearch(n: number): number {
    if (n <= 1) return 0;
    return 2 * (Math.log(n - 1) + 0.5772156649) - (2 * (n - 1)) / n;
  }

  save(): any {
    return {
      numTrees: this.numTrees,
      sampleSize: this.sampleSize,
      contamination: this.contamination,
      threshold: this.threshold,
      trees: this.trees.map(tree => tree.serialize()),
    };
  }

  load(data: any): void {
    this.numTrees = data.numTrees;
    this.sampleSize = data.sampleSize;
    this.contamination = data.contamination;
    this.threshold = data.threshold;
    this.trees = data.trees.map((treeData: any) => {
      const tree = new IsolationTree();
      tree.deserialize(treeData);
      return tree;
    });
  }
}

class IsolationTree {
  private splitFeature?: number;
  private splitValue?: number;
  private left?: IsolationTree;
  private right?: IsolationTree;
  private size: number = 0;

  build(data: number[][], depth: number, maxDepth: number = 10): void {
    this.size = data.length;

    if (depth >= maxDepth || data.length <= 1) {
      return;
    }

    const numFeatures = data[0].length;
    this.splitFeature = Math.floor(Math.random() * numFeatures);

    const values = data.map(point => point[this.splitFeature!]);
    const minVal = Math.min(...values);
    const maxVal = Math.max(...values);

    if (minVal === maxVal) {
      return;
    }

    this.splitValue = minVal + Math.random() * (maxVal - minVal);

    const leftData = data.filter(point => point[this.splitFeature!] < this.splitValue!);
    const rightData = data.filter(point => point[this.splitFeature!] >= this.splitValue!);

    if (leftData.length > 0) {
      this.left = new IsolationTree();
      this.left.build(leftData, depth + 1, maxDepth);
    }

    if (rightData.length > 0) {
      this.right = new IsolationTree();
      this.right.build(rightData, depth + 1, maxDepth);
    }
  }

  pathLength(point: number[], depth: number): number {
    if (this.splitFeature === undefined || this.splitValue === undefined) {
      return depth + this.avgPathLengthOfUnsuccessfulSearch(this.size);
    }

    if (point[this.splitFeature] < this.splitValue) {
      return this.left ? this.left.pathLength(point, depth + 1) : depth + 1;
    } else {
      return this.right ? this.right.pathLength(point, depth + 1) : depth + 1;
    }
  }

  private avgPathLengthOfUnsuccessfulSearch(n: number): number {
    if (n <= 1) return 0;
    return 2 * (Math.log(n - 1) + 0.5772156649) - (2 * (n - 1)) / n;
  }

  serialize(): any {
    return {
      splitFeature: this.splitFeature,
      splitValue: this.splitValue,
      size: this.size,
      left: this.left?.serialize(),
      right: this.right?.serialize(),
    };
  }

  deserialize(data: any): void {
    this.splitFeature = data.splitFeature;
    this.splitValue = data.splitValue;
    this.size = data.size;

    if (data.left) {
      this.left = new IsolationTree();
      this.left.deserialize(data.left);
    }

    if (data.right) {
      this.right = new IsolationTree();
      this.right.deserialize(data.right);
    }
  }
}

/**
 * Autoencoder-based anomaly detection using TensorFlow.js
 * Detects anomalies by reconstruction error
 */
export class AutoencoderAnomalyDetector {
  private model?: tf.LayersModel;
  private threshold: number = 0;
  private inputDim: number;
  private encodingDim: number;

  constructor(inputDim: number, encodingDim: number = 16) {
    this.inputDim = inputDim;
    this.encodingDim = encodingDim;
  }

  buildModel(): void {
    // Encoder
    const input = tf.input({ shape: [this.inputDim] });
    const encoded = tf.layers.dense({
      units: Math.floor(this.inputDim / 2),
      activation: 'relu',
    }).apply(input) as tf.SymbolicTensor;

    const encoded2 = tf.layers.dense({
      units: this.encodingDim,
      activation: 'relu',
    }).apply(encoded) as tf.SymbolicTensor;

    // Decoder
    const decoded = tf.layers.dense({
      units: Math.floor(this.inputDim / 2),
      activation: 'relu',
    }).apply(encoded2) as tf.SymbolicTensor;

    const output = tf.layers.dense({
      units: this.inputDim,
      activation: 'sigmoid',
    }).apply(decoded) as tf.SymbolicTensor;

    this.model = tf.model({ inputs: input, outputs: output });

    this.model.compile({
      optimizer: tf.train.adam(0.001),
      loss: 'meanSquaredError',
    });

    logger.info('Autoencoder model built successfully');
  }

  async train(
    data: number[][],
    epochs: number = 50,
    batchSize: number = 32,
    validationSplit: number = 0.2
  ): Promise<void> {
    if (!this.model) {
      this.buildModel();
    }

    logger.info(`Training Autoencoder with ${data.length} samples`);

    const xs = tf.tensor2d(data);

    await this.model!.fit(xs, xs, {
      epochs,
      batchSize,
      validationSplit,
      shuffle: true,
      callbacks: {
        onEpochEnd: (epoch, logs) => {
          logger.info(`Epoch ${epoch + 1}: loss = ${logs?.loss.toFixed(4)}`);
        },
      },
    });

    // Calculate threshold based on reconstruction error
    const predictions = this.model!.predict(xs) as tf.Tensor;
    const errors = tf.losses.meanSquaredError(xs, predictions);
    const errorsArray = await errors.array() as number[];

    // Set threshold at 95th percentile
    const sortedErrors = errorsArray.sort((a, b) => a - b);
    this.threshold = sortedErrors[Math.floor(sortedErrors.length * 0.95)];

    logger.info(`Training complete. Threshold: ${this.threshold}`);

    xs.dispose();
    predictions.dispose();
    errors.dispose();
  }

  async detect(input: AnomalyDetectionInput): Promise<AnomalyDetectionOutput> {
    if (!this.model) {
      throw new Error('Model not trained');
    }

    const inputTensor = tf.tensor2d([input.features]);
    const prediction = this.model.predict(inputTensor) as tf.Tensor;

    const error = tf.losses.meanSquaredError(inputTensor, prediction);
    const anomalyScore = (await error.array()) as number;

    const isAnomaly = anomalyScore > this.threshold;
    const normalizedScore = Math.min(anomalyScore / this.threshold, 1);

    inputTensor.dispose();
    prediction.dispose();
    error.dispose();

    return {
      isAnomaly,
      anomalyScore,
      normalizedScore,
      threshold: this.threshold,
    };
  }

  async save(path: string): Promise<void> {
    if (!this.model) {
      throw new Error('No model to save');
    }
    await this.model.save(`file://${path}`);
    logger.info(`Model saved to ${path}`);
  }

  async load(path: string): Promise<void> {
    this.model = await tf.loadLayersModel(`file://${path}/model.json`);
    logger.info(`Model loaded from ${path}`);
  }
}

/**
 * Feature extractor for different event types
 */
export class FeatureExtractor {
  extractPaymentFeatures(event: any): number[] {
    return [
      event.amount / 1000, // Normalized amount
      event.cardBin ? parseInt(event.cardBin.substring(0, 4)) / 10000 : 0,
      this.hashString(event.paymentMethod) / 100,
      this.hashString(event.currency) / 100,
      this.getHourOfDay(event.timestamp),
      this.getDayOfWeek(event.timestamp),
    ];
  }

  extractTripFeatures(event: any): number[] {
    return [
      event.distance / 100, // Normalized distance
      event.duration / 3600, // Duration in hours
      event.fare / 100, // Normalized fare
      event.pickupLocation.latitude,
      event.pickupLocation.longitude,
      event.dropoffLocation.latitude,
      event.dropoffLocation.longitude,
      this.getHourOfDay(event.requestedAt),
      this.getDayOfWeek(event.requestedAt),
    ];
  }

  extractAccountFeatures(event: any): number[] {
    return [
      this.hashString(event.action) / 100,
      this.hashString(event.ipAddress) / 100000,
      event.deviceId ? this.hashString(event.deviceId) / 100000 : 0,
      this.getHourOfDay(event.timestamp),
      this.getDayOfWeek(event.timestamp),
    ];
  }

  extractPromoFeatures(event: any): number[] {
    return [
      event.discountAmount / 100,
      this.hashString(event.promoCode) / 100,
      this.getHourOfDay(event.timestamp),
      this.getDayOfWeek(event.timestamp),
    ];
  }

  private hashString(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return Math.abs(hash);
  }

  private getHourOfDay(timestamp: Date | string): number {
    const date = new Date(timestamp);
    return date.getHours() / 24;
  }

  private getDayOfWeek(timestamp: Date | string): number {
    const date = new Date(timestamp);
    return date.getDay() / 7;
  }
}
