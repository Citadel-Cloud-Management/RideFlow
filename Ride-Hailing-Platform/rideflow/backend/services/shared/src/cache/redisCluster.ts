import { Cluster, ClusterOptions } from 'ioredis';

interface RedisClusterConfig {
  nodes: Array<{ host: string; port: number }>;
  password?: string;
  keyPrefix?: string;
}

export class RedisClusterClient {
  private cluster: Cluster;

  constructor(config: RedisClusterConfig) {
    const options: ClusterOptions = {
      redisOptions: {
        password: config.password,
        keyPrefix: config.keyPrefix,
      },
      scaleReads: 'slave', // Read from replicas
      enableReadyCheck: true,
      maxRedirections: 16,
      retryDelayOnFailover: 100,
      retryDelayOnClusterDown: 100,
      retryDelayOnTryAgain: 100,
      slotsRefreshTimeout: 1000,
      slotsRefreshInterval: 5000,
    };

    this.cluster = new Cluster(config.nodes, options);

    this.cluster.on('error', (err) => {
      console.error('Redis Cluster Error:', err);
    });

    this.cluster.on('ready', () => {
      console.log('Redis Cluster Ready');
    });

    this.cluster.on('+node', (node) => {
      console.log(`Redis Cluster: Node added ${node.options.host}:${node.options.port}`);
    });

    this.cluster.on('-node', (node) => {
      console.log(`Redis Cluster: Node removed ${node.options.host}:${node.options.port}`);
    });
  }

  getClient(): Cluster {
    return this.cluster;
  }

  // Cache operations
  async get(key: string): Promise<string | null> {
    return this.cluster.get(key);
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (ttlSeconds) {
      await this.cluster.setex(key, ttlSeconds, value);
    } else {
      await this.cluster.set(key, value);
    }
  }

  async del(key: string): Promise<void> {
    await this.cluster.del(key);
  }

  // Session operations
  async setSession(sessionId: string, data: object, ttlSeconds: number): Promise<void> {
    await this.cluster.setex(`session:${sessionId}`, ttlSeconds, JSON.stringify(data));
  }

  async getSession(sessionId: string): Promise<object | null> {
    const data = await this.cluster.get(`session:${sessionId}`);
    return data ? JSON.parse(data) : null;
  }

  // Geo operations for driver locations
  async geoAdd(key: string, longitude: number, latitude: number, member: string): Promise<void> {
    await this.cluster.geoadd(key, longitude, latitude, member);
  }

  async geoRadius(key: string, longitude: number, latitude: number, radius: number, unit: 'km' | 'm'): Promise<string[]> {
    return this.cluster.georadius(key, longitude, latitude, radius, unit);
  }

  // Health check
  async healthCheck(): Promise<{ healthy: boolean; nodes: number }> {
    try {
      const nodes = this.cluster.nodes('master');
      await Promise.all(nodes.map(node => node.ping()));
      return { healthy: true, nodes: nodes.length };
    } catch (error) {
      return { healthy: false, nodes: 0 };
    }
  }

  async disconnect(): Promise<void> {
    await this.cluster.quit();
  }
}

// Factory function
export function createRedisCluster(): RedisClusterClient {
  const nodes = (process.env.REDIS_CLUSTER_NODES || 'localhost:6379')
    .split(',')
    .map(node => {
      const [host, port] = node.split(':');
      return { host, port: parseInt(port) };
    });

  return new RedisClusterClient({
    nodes,
    password: process.env.REDIS_PASSWORD,
    keyPrefix: process.env.REDIS_KEY_PREFIX || 'rideflow:',
  });
}
