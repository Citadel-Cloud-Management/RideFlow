import { PrismaClient } from '@prisma/client';

interface DatabaseConfig {
  writeUrl: string;
  readUrls: string[];
}

export class DatabaseConnectionManager {
  private writeClient: PrismaClient;
  private readClients: PrismaClient[];
  private currentReadIndex: number = 0;

  constructor(config: DatabaseConfig) {
    // Write client (primary)
    this.writeClient = new PrismaClient({
      datasources: { db: { url: config.writeUrl } }
    });

    // Read clients (replicas) with round-robin
    this.readClients = config.readUrls.map(url => 
      new PrismaClient({
        datasources: { db: { url } }
      })
    );
  }

  // Get write client for INSERT, UPDATE, DELETE
  getWriteClient(): PrismaClient {
    return this.writeClient;
  }

  // Get read client with round-robin load balancing
  getReadClient(): PrismaClient {
    if (this.readClients.length === 0) {
      return this.writeClient; // Fallback to primary
    }
    const client = this.readClients[this.currentReadIndex];
    this.currentReadIndex = (this.currentReadIndex + 1) % this.readClients.length;
    return client;
  }

  async healthCheck(): Promise<{ write: boolean; read: boolean[] }> {
    // Check write connection
    const writeHealthy = await this.checkConnection(this.writeClient);
    
    // Check all read connections
    const readHealthy = await Promise.all(
      this.readClients.map(client => this.checkConnection(client))
    );

    return { write: writeHealthy, read: readHealthy };
  }

  private async checkConnection(client: PrismaClient): Promise<boolean> {
    try {
      await client.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }

  async disconnect(): Promise<void> {
    await this.writeClient.$disconnect();
    await Promise.all(this.readClients.map(c => c.$disconnect()));
  }
}
