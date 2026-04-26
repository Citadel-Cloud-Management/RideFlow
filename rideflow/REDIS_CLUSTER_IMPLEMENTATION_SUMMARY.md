# Redis Cluster Implementation Summary

This document provides a summary of the Redis Cluster configuration implemented for the RideFlow platform.

## Files Created

### 1. Kubernetes Configuration

**Location**: `C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/infrastructure/kubernetes/base/redis/`

- **redis-cluster.yaml** (2.1 KB)
  - ConfigMap with Redis cluster configuration
  - StatefulSet with 6 replicas (3 masters + 3 replicas for production)
  - Headless Service for cluster communication
  - Resource limits and health checks configured
  - Persistent volume claims for data storage

- **redis-cluster-init.yaml** (631 bytes)
  - Kubernetes Job to initialize the Redis cluster
  - Automatically creates cluster with 3 masters and 1 replica per master
  - Waits for all pods to be ready before initialization

### 2. Redis Cluster Client for Node.js

**Location**: `C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/backend/services/shared/src/cache/`

- **redisCluster.ts** (3.3 KB)
  - RedisClusterClient class with full cluster support
  - Smart routing and automatic failover handling
  - Read from replica nodes for better load distribution
  - Support for cache operations, sessions, and geo operations
  - Health check functionality
  - Factory function for easy initialization

**Key Features**:
- Automatic node discovery
- Smart key routing to correct shards
- Read scaling via replica nodes
- Retry logic for failover scenarios
- Built-in error handling and logging

### 3. Docker Compose Configuration

**Location**: `C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/infrastructure/docker-compose/`

- **docker-compose.redis-cluster.yml** (2.6 KB)
  - 3 Redis nodes configured for cluster mode
  - Cluster initialization container
  - Separate volumes for each node
  - Exposed ports for local testing (6379, 6380, 6381)
  - Can be used alongside main docker-compose.yml

**Usage**:
```bash
docker-compose -f docker-compose.yml -f docker-compose.redis-cluster.yml up -d
```

### 4. Terraform Configuration

**Location**: `C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/infrastructure/terraform/modules/cache/`

- **main-cluster.tf** (4.8 KB)
  - Azure Cache for Redis with clustering support
  - Automatic scaling based on environment (dev/staging/prod)
  - Production: Premium SKU with 3 shards
  - Development: Standard SKU without clustering
  - Geo-replication support for production
  - Private endpoint configuration
  - Key Vault integration for secrets

- **variables-cluster.tf** (2.3 KB)
  - Updated variables for cluster configuration
  - Environment-based configurations
  - Geo-replication toggle
  - Validation rules for SKU and capacity

**Note**: These are new files. To apply, replace content in `main.tf` and merge variables into `variables.tf`.

### 5. Documentation

**Location**: `C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/docs/`

- **REDIS_CLUSTER.md** (15 KB)
  - Comprehensive guide covering all aspects
  - Architecture diagrams and explanations
  - Key distribution and hash slots
  - Failover behavior and recovery
  - Connection configuration examples
  - Step-by-step deployment instructions
  - Migration guide from standalone Redis
  - Monitoring and troubleshooting
  - Best practices and common issues

## Implementation Checklist

### Phase 1: Local Development Setup

- [ ] Review and understand Redis cluster architecture
- [ ] Test Docker Compose setup locally:
  ```bash
  cd infrastructure/docker-compose
  docker-compose -f docker-compose.yml -f docker-compose.redis-cluster.yml up -d
  ```
- [ ] Verify cluster initialization:
  ```bash
  docker exec -it rideflow-redis-node-1 redis-cli cluster info
  docker exec -it rideflow-redis-node-1 redis-cli cluster nodes
  ```
- [ ] Update application code to use RedisClusterClient
- [ ] Test basic operations (set, get, del)
- [ ] Test session management
- [ ] Test geo operations for driver locations

### Phase 2: Update Application Code

- [ ] Install ioredis if not already installed:
  ```bash
  npm install ioredis
  ```
- [ ] Import and use RedisClusterClient in services:
  ```typescript
  import { createRedisCluster } from '@rideflow/shared/cache/redisCluster';
  const redis = createRedisCluster();
  ```
- [ ] Update environment variables:
  ```bash
  REDIS_CLUSTER_NODES=redis-node-1:6379,redis-node-2:6379,redis-node-3:6379
  REDIS_KEY_PREFIX=rideflow:
  ```
- [ ] Review code for cluster compatibility:
  - Replace multi-key operations across different slots
  - Add hash tags for related keys
  - Update Lua scripts if needed
- [ ] Add monitoring for cluster health
- [ ] Update tests to work with cluster mode

### Phase 3: Kubernetes Deployment

- [ ] Review Kubernetes configuration files
- [ ] Update namespace if different from 'rideflow'
- [ ] Apply ConfigMap and StatefulSet:
  ```bash
  kubectl apply -f infrastructure/kubernetes/base/redis/redis-cluster.yaml
  ```
- [ ] Wait for pods to be ready:
  ```bash
  kubectl wait --for=condition=ready pod -l app=redis-cluster -n rideflow --timeout=300s
  ```
- [ ] Initialize cluster:
  ```bash
  kubectl apply -f infrastructure/kubernetes/base/redis/redis-cluster-init.yaml
  ```
- [ ] Verify cluster status:
  ```bash
  kubectl exec -it redis-cluster-0 -n rideflow -- redis-cli cluster info
  kubectl exec -it redis-cluster-0 -n rideflow -- redis-cli cluster nodes
  ```
- [ ] Update application ConfigMaps/Secrets with cluster endpoints
- [ ] Deploy application services with cluster configuration
- [ ] Test application connectivity and operations

### Phase 4: Azure Production Setup

- [ ] Review Terraform configuration in `main-cluster.tf`
- [ ] Update `variables.tf` with new variables from `variables-cluster.tf`
- [ ] Set environment-specific values:
  ```hcl
  environment = "prod"
  enable_geo_replication = true  # Optional
  secondary_location = "East US 2"  # If geo-replication enabled
  ```
- [ ] Plan Terraform changes:
  ```bash
  terraform plan -var="environment=prod"
  ```
- [ ] Apply Terraform configuration:
  ```bash
  terraform apply -var="environment=prod"
  ```
- [ ] Retrieve connection details:
  ```bash
  terraform output redis_connection_string
  ```
- [ ] Update application secrets in Azure Key Vault
- [ ] Configure private endpoints and network security
- [ ] Update monitoring and alerting

### Phase 5: Migration from Standalone Redis

Only if migrating from existing standalone Redis:

- [ ] Review migration guide in REDIS_CLUSTER.md
- [ ] Backup current Redis data
- [ ] Test application with cluster using feature flag
- [ ] Set up dual-write to both standalone and cluster
- [ ] Sync existing data to cluster
- [ ] Switch read traffic to cluster
- [ ] Monitor for 24-48 hours
- [ ] Complete cutover to cluster
- [ ] Decommission standalone Redis

### Phase 6: Monitoring and Operations

- [ ] Configure Prometheus metrics collection
- [ ] Create Grafana dashboards for cluster monitoring
- [ ] Set up alerts for:
  - Cluster state changes
  - Node failures
  - High memory usage
  - Replication lag
  - Uneven key distribution
- [ ] Document runbooks for common issues
- [ ] Test failover scenarios
- [ ] Set up backup and restore procedures
- [ ] Train team on cluster operations

## Configuration Examples

### Environment Variables

**Development (Docker Compose)**:
```bash
REDIS_CLUSTER_NODES=redis-node-1:6379,redis-node-2:6379,redis-node-3:6379
REDIS_KEY_PREFIX=rideflow:
```

**Kubernetes**:
```bash
REDIS_CLUSTER_NODES=redis-cluster-0.redis-cluster.rideflow.svc.cluster.local:6379,redis-cluster-1.redis-cluster.rideflow.svc.cluster.local:6379,redis-cluster-2.redis-cluster.rideflow.svc.cluster.local:6379
REDIS_KEY_PREFIX=rideflow:
```

**Azure**:
```bash
REDIS_CLUSTER_NODES=rideflow-redis.redis.cache.windows.net:6379
REDIS_PASSWORD=<from-key-vault>
REDIS_KEY_PREFIX=rideflow:
```

### Application Code Examples

**Basic Usage**:
```typescript
import { createRedisCluster } from '@rideflow/shared/cache/redisCluster';

const redis = createRedisCluster();

// Cache operations
await redis.set('key', 'value', 3600); // with TTL
const value = await redis.get('key');
await redis.del('key');

// Session management
await redis.setSession('session-id', { userId: '123' }, 3600);
const session = await redis.getSession('session-id');

// Geo operations for driver tracking
await redis.geoAdd('drivers:online', longitude, latitude, 'driver-123');
const nearbyDrivers = await redis.geoRadius('drivers:online', userLon, userLat, 5, 'km');

// Health check
const health = await redis.healthCheck();
console.log(`Cluster health: ${health.healthy}, Nodes: ${health.nodes}`);
```

**Using Hash Tags**:
```typescript
// Group related keys to ensure they're on the same node
const rideId = 'ride-123';
await redis.set(`ride:{${rideId}}:status`, 'in_progress');
await redis.set(`ride:{${rideId}}:driver`, 'driver-456');
await redis.set(`ride:{${rideId}}:location`, JSON.stringify(location));

// Multi-key operations work because all keys are on same slot
const pipeline = redis.getClient().pipeline();
pipeline.get(`ride:{${rideId}}:status`);
pipeline.get(`ride:{${rideId}}:driver`);
pipeline.get(`ride:{${rideId}}:location`);
const results = await pipeline.exec();
```

## Quick Start Commands

**Start Local Cluster**:
```bash
cd infrastructure/docker-compose
docker-compose -f docker-compose.yml -f docker-compose.redis-cluster.yml up -d
```

**Check Cluster Status**:
```bash
docker exec -it rideflow-redis-node-1 redis-cli cluster info
docker exec -it rideflow-redis-node-1 redis-cli cluster nodes
```

**Test Connection**:
```bash
docker exec -it rideflow-redis-node-1 redis-cli set test "Hello Cluster"
docker exec -it rideflow-redis-node-1 redis-cli get test
```

**Deploy to Kubernetes**:
```bash
kubectl apply -f infrastructure/kubernetes/base/redis/redis-cluster.yaml
kubectl wait --for=condition=ready pod -l app=redis-cluster -n rideflow --timeout=300s
kubectl apply -f infrastructure/kubernetes/base/redis/redis-cluster-init.yaml
```

**Check Kubernetes Cluster**:
```bash
kubectl exec -it redis-cluster-0 -n rideflow -- redis-cli cluster info
kubectl exec -it redis-cluster-0 -n rideflow -- redis-cli cluster nodes
```

## Architecture Benefits

### High Availability
- Automatic failover when master nodes fail
- No single point of failure
- 99.9% uptime SLA with proper configuration

### Scalability
- Horizontal scaling by adding more shards
- Read scaling via replica nodes
- Handles millions of operations per second

### Performance
- Parallel operations across shards
- Reduced latency with data locality
- Smart client-side routing

### Reliability
- Data replication across nodes
- Persistent storage with AOF
- Regular snapshots with RDB

## Next Steps

1. Review all documentation in `docs/REDIS_CLUSTER.md`
2. Test locally with Docker Compose
3. Update application code gradually
4. Deploy to development/staging environments
5. Monitor and optimize
6. Plan production rollout
7. Train operations team

## Support and Resources

- **Documentation**: `docs/REDIS_CLUSTER.md`
- **Redis Cluster Docs**: https://redis.io/topics/cluster-tutorial
- **ioredis Cluster**: https://github.com/luin/ioredis#cluster
- **Azure Redis**: https://docs.microsoft.com/en-us/azure/azure-cache-for-redis/

---

**Implementation Date**: 2025-12-02
**Status**: Ready for Implementation
**Priority**: High (required for production scalability)
