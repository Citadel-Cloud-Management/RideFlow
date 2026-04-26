/**
 * MongoDB Client Configuration for RideFlow Platform
 */

import mongoose, { Connection } from 'mongoose';

export interface MongoDBConfig {
  url: string;
  dbName?: string;
  options?: mongoose.ConnectOptions;
}

const defaultOptions: mongoose.ConnectOptions = {
  maxPoolSize: 10,
  minPoolSize: 5,
  serverSelectionTimeoutMS: 5000,
  socketTimeoutMS: 45000,
  family: 4, // Use IPv4
  retryWrites: true,
  w: 'majority',
};

class MongoDBClient {
  private static instance: MongoDBClient;
  private connection: Connection | null = null;
  private isConnected = false;

  private constructor() {}

  public static getInstance(): MongoDBClient {
    if (!MongoDBClient.instance) {
      MongoDBClient.instance = new MongoDBClient();
    }
    return MongoDBClient.instance;
  }

  public async connect(config: MongoDBConfig): Promise<Connection> {
    if (this.isConnected && this.connection) {
      return this.connection;
    }

    try {
      const options = { ...defaultOptions, ...config.options };

      await mongoose.connect(config.url, options);

      this.connection = mongoose.connection;
      this.isConnected = true;

      // Event handlers
      this.connection.on('connected', () => {
        console.log('MongoDB connected successfully');
      });

      this.connection.on('error', (err) => {
        console.error('MongoDB connection error:', err);
      });

      this.connection.on('disconnected', () => {
        console.log('MongoDB disconnected');
        this.isConnected = false;
      });

      // Graceful shutdown
      process.on('SIGINT', async () => {
        await this.disconnect();
        process.exit(0);
      });

      return this.connection;
    } catch (error) {
      console.error('Failed to connect to MongoDB:', error);
      throw error;
    }
  }

  public async disconnect(): Promise<void> {
    if (this.connection) {
      await mongoose.disconnect();
      this.isConnected = false;
      this.connection = null;
      console.log('MongoDB disconnected gracefully');
    }
  }

  public getConnection(): Connection | null {
    return this.connection;
  }

  public isDbConnected(): boolean {
    return this.isConnected;
  }

  public async healthCheck(): Promise<boolean> {
    try {
      if (!this.connection) return false;
      await this.connection.db?.admin().ping();
      return true;
    } catch {
      return false;
    }
  }
}

export const mongoClient = MongoDBClient.getInstance();

// Helper function to create connection from environment
export async function connectMongoDB(): Promise<Connection> {
  const url = process.env.MONGODB_URL || 'mongodb://localhost:27017/rideflow';

  return mongoClient.connect({
    url,
    options: {
      dbName: process.env.MONGO_DB || 'rideflow',
    },
  });
}

export default mongoClient;
