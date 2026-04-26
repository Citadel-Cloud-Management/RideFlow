# Database Replication Guide

This guide covers PostgreSQL read replica configuration for the RideFlow platform.

## Architecture Overview

The RideFlow platform uses PostgreSQL read replicas for horizontal scaling of read operations.

Benefits:
- Improved Performance: Distributes read load across multiple servers
- High Availability: Provides redundancy for read operations
- Geographical Distribution: Replicas in different Azure regions
- Scalability: Easy to add more replicas as load increases

## Configuration

### Terraform

Location: infrastructure/terraform/modules/database/main.tf

Two read replicas are configured:
- Replica 1: Same region as primary (always deployed)
- Replica 2: Different region (production only)

### Environment Variables

Add to service .env files:

DATABASE_URL=postgresql://user:pass@primary:5432/rideflow
DATABASE_READ_URL_1=postgresql://user:pass@replica1:5432/rideflow
DATABASE_READ_URL_2=postgresql://user:pass@replica2:5432/rideflow
ENABLE_READ_REPLICAS=true
READ_REPLICA_LAG_THRESHOLD_MS=1000

## Connection Manager Usage

Import and initialize:

import { DatabaseConnectionManager } from '@rideflow/shared/database';

const dbManager = new DatabaseConnectionManager({
  writeUrl: process.env.DATABASE_URL,
  readUrls: [
    process.env.DATABASE_READ_URL_1,
    process.env.DATABASE_READ_URL_2
  ].filter(Boolean)
});

Write operations (INSERT, UPDATE, DELETE):
const writeClient = dbManager.getWriteClient();
await writeClient.user.create({ data: userData });

Read operations (SELECT, COUNT):
const readClient = dbManager.getReadClient();
const users = await readClient.user.findMany();

Health checks:
const health = await dbManager.healthCheck();

## Replication Lag Monitoring

Check replication status on primary:

SELECT 
  client_addr,
  application_name,
  state,
  EXTRACT(EPOCH FROM (NOW() - pg_last_xact_replay_timestamp())) AS lag_seconds
FROM pg_stat_replication;

## Best Practices

1. Query Routing:
   - Use writeClient for all mutations
   - Use readClient for all queries
   - For critical reads after writes, use writeClient

2. Monitor replication lag and set alerts for lag > 5 seconds

3. Use connection pooling with PgBouncer

4. Test failover procedures regularly

5. Design for eventual consistency when possible

## Monitoring Queries

Replication status:
SELECT * FROM pg_stat_replication;

Replica lag (run on replica):
SELECT pg_is_in_recovery(), 
       EXTRACT(EPOCH FROM (NOW() - pg_last_xact_replay_timestamp())) AS lag_seconds;

Connection statistics:
SELECT datname, usename, client_addr, state, COUNT(*) 
FROM pg_stat_activity 
WHERE datname = 'rideflow'
GROUP BY datname, usename, client_addr, state;

## Troubleshooting

High replication lag:
- Check for long-running queries
- Monitor network latency
- Verify replica resources

Connection issues:
- Check PgBouncer pool configuration
- Verify SSL certificates
- Check firewall rules

## Support

Contact DevOps team for database issues.
