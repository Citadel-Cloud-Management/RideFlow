# Redis Cluster Configuration for RideFlow

This document describes the Redis Cluster setup for the RideFlow platform, including architecture, configuration, deployment, and operational procedures.

## Table of Contents

- [Overview](#overview)
- [Cluster Architecture](#cluster-architecture)
- [Key Distribution and Hash Slots](#key-distribution-and-hash-slots)
- [Failover Behavior](#failover-behavior)
- [Connection Configuration](#connection-configuration)
- [Deployment](#deployment)
- [Migration from Standalone Redis](#migration-from-standalone-redis)
- [Monitoring and Troubleshooting](#monitoring-and-troubleshooting)
- [Best Practices](#best-practices)

## Overview

Redis Cluster provides a way to run a Redis installation where data is automatically sharded across multiple Redis nodes. It also provides high availability through automatic failover when master nodes fail.

### Key Benefits

- **High Availability**: Automatic failover when master nodes fail
- **Horizontal Scaling**: Distribute data across multiple nodes
- **Performance**: Parallel operations across shards
- **No Single Point of Failure**: Multiple masters with replicas

### RideFlow Configuration

- **Production**: 3 master nodes, 3 replica nodes (6 total)
- **Development**: 3 master nodes, no replicas (simplified setup)
- **Hash Slots**: 16,384 slots distributed across masters

## Cluster Architecture

### Production Architecture (3 Masters + 3 Replicas)

```
┌─────────────────────────────────────────────────────────────┐
│                       Redis Cluster                          │
├─────────────────────────────────────────────────────────────┤
│                                                               │
│  Master 1           Master 2           Master 3              │
│  [0-5460]          [5461-10922]      [10923-16383]          │
│     │                  │                  │                  │
│     ▼                  ▼                  ▼                  │
│  Replica 1         Replica 2         Replica 3              │
│  (Slave M1)        (Slave M2)        (Slave M3)             │
│                                                               │
└─────────────────────────────────────────────────────────────┘
```

### Node Responsibilities

1. **Master Nodes**: Handle write operations and serve their hash slot range
2. **Replica Nodes**: Replicate master data and serve read operations
3. **Cluster Bus**: Gossip protocol for node communication (port 16379)
4. **Client Port**: Redis protocol for client connections (port 6379)

### Availability Zones (Azure)

Each master-replica pair is distributed across different availability zones:
- Master 1 + Replica 3: Zone 1
- Master 2 + Replica 1: Zone 2
- Master 3 + Replica 2: Zone 3

## Key Distribution and Hash Slots

### Hash Slot Calculation

Redis Cluster uses CRC16 to determine which slot a key belongs to:

```
HASH_SLOT = CRC16(key) mod 16384
```

### Slot Distribution

- Total slots: 16,384
- Master 1: Slots 0-5460 (5,461 slots)
- Master 2: Slots 5461-10922 (5,462 slots)
- Master 3: Slots 10923-16383 (5,461 slots)

### Hash Tags

Use hash tags to ensure related keys are stored on the same node:

```typescript
// These keys will be on the same node
await redis.set('user:{1234}:profile', profileData);
await redis.set('user:{1234}:settings', settingsData);
await redis.set('user:{1234}:sessions', sessionsData);
```

Only the content within curly braces is hashed: `{1234}`

## Failover Behavior

### Automatic Failover

When a master node fails:

1. **Detection**: Other nodes detect the failure via gossip protocol
2. **Voting**: Replicas vote to elect a new master
3. **Promotion**: One replica is promoted to master
4. **Notification**: All nodes update their cluster topology
5. **Client Redirection**: Clients are redirected to the new master

**Typical Failover Time**: 1-2 seconds

### Manual Failover

For planned maintenance:

```bash
# Trigger manual failover from replica to master
redis-cli --cluster failover <replica-host:port>
```

### Split Brain Prevention

- Minimum replicas to stay online: 1
- Node timeout: 5000ms
- Cluster require full coverage: yes

## Connection Configuration

### Node.js Client Configuration

```typescript
import { createRedisCluster } from '@rideflow/shared/cache/redisCluster';

// Using environment variables
const redis = createRedisCluster();

// Manual configuration
import { RedisClusterClient } from '@rideflow/shared/cache/redisCluster';

const redis = new RedisClusterClient({
  nodes: [
    { host: 'redis-cluster-0', port: 6379 },
    { host: 'redis-cluster-1', port: 6379 },
    { host: 'redis-cluster-2', port: 6379 }
  ],
  password: process.env.REDIS_PASSWORD,
  keyPrefix: 'rideflow:'
});
```

### Environment Variables

```bash
# Development (Docker Compose)
REDIS_CLUSTER_NODES=redis-node-1:6379,redis-node-2:6379,redis-node-3:6379

# Kubernetes
REDIS_CLUSTER_NODES=redis-cluster-0.redis-cluster.rideflow.svc.cluster.local:6379,redis-cluster-1.redis-cluster.rideflow.svc.cluster.local:6379,redis-cluster-2.redis-cluster.rideflow.svc.cluster.local:6379

# Azure Cache for Redis (Premium with clustering)
REDIS_CLUSTER_NODES=rideflow-redis.redis.cache.windows.net:6379
REDIS_PASSWORD=<primary-access-key>
```

### Client Features

- **Smart Routing**: Client knows cluster topology and routes to correct node
- **Automatic Redirection**: Handles MOVED and ASK redirections
- **Read from Replicas**: `scaleReads: 'slave'` distributes reads to replicas
- **Retry Logic**: Automatic retry on failover and cluster down scenarios

## Deployment

### Kubernetes Deployment

1. **Deploy ConfigMap and StatefulSet**:
```bash
kubectl apply -f infrastructure/kubernetes/base/redis/redis-cluster.yaml
```

2. **Wait for all pods to be ready**:
```bash
kubectl wait --for=condition=ready pod -l app=redis-cluster -n rideflow --timeout=300s
```

3. **Initialize the cluster**:
```bash
kubectl apply -f infrastructure/kubernetes/base/redis/redis-cluster-init.yaml
```

4. **Verify cluster status**:
```bash
kubectl exec -it redis-cluster-0 -n rideflow -- redis-cli cluster info
kubectl exec -it redis-cluster-0 -n rideflow -- redis-cli cluster nodes
```

### Docker Compose Deployment

1. **Start Redis Cluster**:
```bash
cd infrastructure/docker-compose
docker-compose -f docker-compose.yml -f docker-compose.redis-cluster.yml up -d
```

2. **Verify cluster**:
```bash
docker exec -it rideflow-redis-node-1 redis-cli cluster info
docker exec -it rideflow-redis-node-1 redis-cli cluster nodes
```

### Azure Cache for Redis Deployment

1. **Apply Terraform configuration**:
```bash
cd infrastructure/terraform
terraform apply -var="environment=prod"
```

2. **Retrieve connection details**:
```bash
terraform output redis_connection_string
terraform output redis_primary_key
```

## Migration from Standalone Redis

### Pre-Migration Checklist

- [ ] Backup all Redis data using `BGSAVE`
- [ ] Review application code for cluster compatibility
- [ ] Test with hash tags for multi-key operations
- [ ] Update monitoring and alerting
- [ ] Plan maintenance window

### Compatibility Considerations

**Not Supported in Cluster Mode:**
- Multi-key operations on different slots
- `SELECT` command (only DB 0 available)
- `MOVE` command
- Some Lua script scenarios

**Requires Hash Tags:**
```typescript
// Before (standalone)
await redis.mget('user:1234', 'user:5678'); // Works

// After (cluster) - Won't work if keys are on different nodes
await redis.mget('user:1234', 'user:5678'); // May fail

// Solution - Use hash tags
await redis.mget('user:{1234}:profile', 'user:{1234}:settings'); // Works
```

### Migration Steps

1. **Set up parallel infrastructure**:
   - Deploy Redis Cluster alongside standalone Redis
   - Do not tear down standalone Redis yet

2. **Update application configuration**:
   ```typescript
   // Use feature flag to switch between standalone and cluster
   const redis = process.env.USE_REDIS_CLUSTER === 'true'
     ? createRedisCluster()
     : createRedisClient();
   ```

3. **Dual-write phase**:
   - Write to both standalone and cluster
   - Read from standalone
   - Monitor for errors

4. **Sync existing data**:
   ```bash
   # Use redis-cli with --cluster-from option
   redis-cli --cluster import <cluster-host>:6379 \
     --cluster-from <standalone-host>:6379 \
     --cluster-copy --cluster-replace
   ```

5. **Switch read traffic**:
   - Enable reads from cluster
   - Monitor performance and errors
   - Keep dual-writes active

6. **Full cutover**:
   - Switch to cluster-only writes
   - Monitor for 24-48 hours
   - Decommission standalone Redis

### Rollback Plan

If issues occur:
1. Switch reads back to standalone
2. Stop writes to cluster
3. Investigate and fix issues
4. Resync data if needed
5. Retry migration

## Monitoring and Troubleshooting

### Key Metrics to Monitor

**Cluster Health**:
- `cluster_state`: Should be "ok"
- `cluster_slots_assigned`: Should be 16384
- `cluster_slots_ok`: Should be 16384
- `cluster_known_nodes`: Should match expected node count

**Node Metrics**:
- Memory usage per node
- CPU usage per node
- Network throughput
- Key distribution across nodes
- Command statistics per node

**Replication Metrics**:
- `master_repl_offset`: Master replication offset
- `slave_repl_offset`: Replica replication offset
- Replication lag

### Health Check Commands

```bash
# Cluster overview
redis-cli cluster info

# Node details
redis-cli cluster nodes

# Slot distribution
redis-cli cluster slots

# Check specific key location
redis-cli cluster keyslot <key-name>

# Check node for specific slot
redis-cli cluster nodes | grep <slot-number>

# Replication info
redis-cli info replication
```

### Common Issues and Solutions

#### Issue: Cluster Cannot Reach Consensus

**Symptoms**: Cluster state shows "fail", nodes cannot agree on topology

**Solutions**:
```bash
# Check node connectivity
redis-cli cluster nodes

# Fix split brain - meet nodes manually
redis-cli --cluster fix <any-node-host>:6379

# Reset node if needed (data loss!)
redis-cli cluster reset hard
```

#### Issue: Uneven Key Distribution

**Symptoms**: Some nodes have significantly more keys than others

**Solutions**:
```bash
# Check key distribution
redis-cli --cluster check <node-host>:6379

# Rebalance cluster
redis-cli --cluster rebalance <node-host>:6379 \
  --cluster-use-empty-masters \
  --cluster-threshold 5
```

#### Issue: Slow Failover

**Symptoms**: Failover takes longer than expected

**Solutions**:
- Reduce `cluster-node-timeout` (currently 5000ms)
- Ensure network latency is low between nodes
- Check replica promotion settings
- Verify sufficient replica count

#### Issue: MOVED/ASK Errors

**Symptoms**: Clients receiving MOVED or ASK redirection errors

**Solutions**:
- Ensure client library supports cluster mode
- Update client cluster topology (usually automatic)
- Check for ongoing cluster rebalancing
- Verify cluster state is "ok"

### Prometheus Metrics

Monitor these metrics in Grafana:

```promql
# Cluster state
redis_cluster_state{cluster="rideflow"} == 1

# Node count
redis_cluster_known_nodes{cluster="rideflow"}

# Slot coverage
redis_cluster_slots_assigned{cluster="rideflow"}

# Keys per node
redis_keys_total{cluster="rideflow"} by (node)

# Memory per node
redis_memory_used_bytes{cluster="rideflow"} by (node)

# Replication lag
redis_replication_lag_seconds{cluster="rideflow"}
```

## Best Practices

### Data Modeling

1. **Use Hash Tags for Related Data**:
   ```typescript
   // Group related keys
   await redis.set('ride:{ride-123}:status', 'in_progress');
   await redis.set('ride:{ride-123}:driver', 'driver-456');
   await redis.set('ride:{ride-123}:location', locationData);
   ```

2. **Avoid Multi-Key Operations Across Slots**:
   ```typescript
   // Bad - keys might be on different nodes
   await redis.mget('user:123', 'user:456', 'user:789');

   // Good - use hash tags or separate calls
   await Promise.all([
     redis.get('user:123'),
     redis.get('user:456'),
     redis.get('user:789')
   ]);
   ```

3. **Use Pipelines Carefully**:
   ```typescript
   // Pipeline works only if all keys are on same slot
   const pipeline = redis.pipeline();
   pipeline.set('user:{123}:name', 'John');
   pipeline.set('user:{123}:email', 'john@example.com');
   await pipeline.exec();
   ```

### Operations

1. **Regular Backups**:
   - Configure RDB snapshots
   - Enable AOF persistence
   - Test restore procedures

2. **Capacity Planning**:
   - Monitor memory usage per node
   - Plan for 20% memory overhead
   - Scale horizontally by adding shards

3. **Security**:
   - Always use password authentication
   - Enable TLS for production
   - Use private endpoints in Azure
   - Implement network isolation

4. **High Availability**:
   - Maintain at least 1 replica per master
   - Distribute nodes across availability zones
   - Enable automatic failover
   - Test failover scenarios regularly

### Performance Optimization

1. **Read Scaling**:
   ```typescript
   // Configure client to read from replicas
   scaleReads: 'slave'
   ```

2. **Connection Pooling**:
   - Reuse cluster client instances
   - Don't create new clients per request
   - Monitor connection count

3. **Key Expiration**:
   ```typescript
   // Always set TTL on cache entries
   await redis.setex('session:abc123', 3600, sessionData);
   ```

4. **Memory Optimization**:
   - Use appropriate data structures
   - Enable key compression for large values
   - Set `maxmemory-policy` to `allkeys-lru`

## Appendix

### Configuration Files

- Kubernetes: `infrastructure/kubernetes/base/redis/redis-cluster.yaml`
- Docker Compose: `infrastructure/docker-compose/docker-compose.redis-cluster.yml`
- Terraform: `infrastructure/terraform/modules/cache/main-cluster.tf`
- Client: `backend/services/shared/src/cache/redisCluster.ts`

### Useful Commands

```bash
# Add node to cluster
redis-cli --cluster add-node <new-node>:6379 <existing-node>:6379

# Remove node from cluster
redis-cli --cluster del-node <node-id>

# Reshard cluster
redis-cli --cluster reshard <node>:6379

# Check cluster
redis-cli --cluster check <node>:6379

# Fix cluster issues
redis-cli --cluster fix <node>:6379

# Get cluster info
redis-cli --cluster info <node>:6379
```

### References

- [Redis Cluster Specification](https://redis.io/topics/cluster-spec)
- [Redis Cluster Tutorial](https://redis.io/topics/cluster-tutorial)
- [Azure Cache for Redis Clustering](https://docs.microsoft.com/en-us/azure/azure-cache-for-redis/cache-how-to-premium-clustering)
- [ioredis Cluster Documentation](https://github.com/luin/ioredis#cluster)

---

**Document Version**: 1.0
**Last Updated**: 2025-12-02
**Maintained By**: RideFlow Infrastructure Team
