# N+1 Query Fixes - Migration Checklist

Use this checklist to deploy the N+1 query performance optimizations to production.

## Pre-Deployment Checklist

### 1. Review Changes
- [ ] Review all modified files in `backend/services/matching-service/src/services/matchingService.ts`
- [ ] Review all modified files in `backend/services/driver-service/src/services/`
- [ ] Review all modified files in `backend/services/user-service/src/services/`
- [ ] Review new DataLoader utility in `backend/services/shared/utils/dataloader.ts`
- [ ] Review Prisma schema changes in all affected services

### 2. Database Migrations

#### Driver Service
```bash
cd backend/services/driver-service
npx prisma migrate dev --name add_performance_indexes
npx prisma generate
```

Indexes to be created:
- [ ] `drivers(status, online_status)` - Composite index
- [ ] `drivers(email)` - Single column index
- [ ] `drivers(phone)` - Single column index

#### Ride Service
```bash
cd backend/services/ride-service
npx prisma migrate dev --name add_performance_indexes
npx prisma generate
```

Indexes to be created:
- [ ] `trips(rider_id, status)` - Composite index
- [ ] `trips(driver_id, status)` - Composite index
- [ ] `trips(status, created_at)` - Composite index
- [ ] `trips(rider_id, created_at)` - Composite index

### 3. Code Review
- [ ] Ensure all batch methods return results in correct order
- [ ] Verify error handling in batch operations
- [ ] Check that Redis pipeline operations are working correctly
- [ ] Verify DataLoader implementation follows best practices

### 4. Testing

#### Unit Tests
```bash
# Test each service individually
cd backend/services/matching-service && npm test
cd backend/services/driver-service && npm test
cd backend/services/user-service && npm test
```

- [ ] All existing unit tests pass
- [ ] New batch methods are tested
- [ ] DataLoader batching is tested
- [ ] Error handling is tested

#### Integration Tests
```bash
npm run test:integration
```

- [ ] Driver matching flow works correctly
- [ ] Document verification process completes successfully
- [ ] User profile fetching works as expected
- [ ] Driver location updates work correctly

#### Load Tests
```bash
npm run test:load
```

- [ ] Matching service handles 100+ concurrent requests
- [ ] Document processing handles 1000+ documents
- [ ] Database connection pool doesn't exhaust
- [ ] No memory leaks observed

### 5. Performance Baseline
Before deployment, record current metrics:

- [ ] Average driver matching time: ________ms
- [ ] Average document processing time: ________ms
- [ ] Average user profile fetch time: ________ms
- [ ] Average driver location update time: ________ms
- [ ] Database queries per matching request: ________
- [ ] Database queries per document processing: ________

## Deployment Steps

### Step 1: Deploy to Staging

```bash
# Deploy database migrations
npm run deploy:migrations:staging

# Deploy application code
npm run deploy:staging
```

- [ ] Migrations applied successfully
- [ ] Application deployed without errors
- [ ] Health checks passing
- [ ] No errors in logs

### Step 2: Smoke Test Staging

- [ ] Create a test ride request
- [ ] Verify driver matching works (should be much faster)
- [ ] Submit test documents for verification
- [ ] Update driver location
- [ ] Fetch user profile
- [ ] Check database query counts (should be reduced)

### Step 3: Monitor Staging Performance

Monitor for 24 hours:
- [ ] No increase in error rates
- [ ] Response times improved
- [ ] Database load decreased
- [ ] No memory leaks
- [ ] Cache hit rates acceptable

### Step 4: Deploy to Production

```bash
# Schedule maintenance window (optional - no downtime needed)
# Deploy database migrations
npm run deploy:migrations:production

# Deploy application code
npm run deploy:production
```

- [ ] Migrations applied successfully
- [ ] Zero-downtime deployment completed
- [ ] All services healthy
- [ ] No spike in error rates

### Step 5: Monitor Production

Monitor closely for first 2 hours:
- [ ] Error rates normal or improved
- [ ] Response times improved
- [ ] Database CPU usage decreased
- [ ] Database connection count decreased
- [ ] No customer complaints

## Post-Deployment Checklist

### Immediate (First 2 Hours)
- [ ] Monitor error logs
- [ ] Check application metrics dashboard
- [ ] Review database slow query log
- [ ] Monitor API response times
- [ ] Check customer support for issues

### Short Term (First 24 Hours)
- [ ] Compare performance metrics to baseline
- [ ] Verify cache behavior is correct
- [ ] Check for any edge cases or bugs
- [ ] Monitor database performance
- [ ] Review application logs for warnings

### Medium Term (First Week)
- [ ] Document new performance metrics
- [ ] Share results with team
- [ ] Update documentation if needed
- [ ] Train team on new patterns
- [ ] Plan additional optimizations

## Performance Targets

After deployment, these targets should be achieved:

| Metric | Before | Target | Actual |
|--------|--------|--------|--------|
| Driver matching time | 2100ms | <200ms | ___ms |
| Document processing (100 docs) | 5300ms | <300ms | ___ms |
| User profile fetch | 85ms | <20ms | ___ms |
| Driver location update | 45ms | <30ms | ___ms |
| Database queries (matching) | ~25 | <5 | ___ |
| Database queries (doc processing) | ~300 | <10 | ___ |

## Rollback Plan

If issues are encountered:

### Quick Rollback (Application Code)
```bash
# Rollback to previous version
npm run rollback:production
```

### Database Rollback (If Needed)
```bash
# Indexes can be dropped without affecting functionality
cd backend/services/driver-service
npx prisma migrate resolve --rolled-back <migration-name>

cd backend/services/ride-service
npx prisma migrate resolve --rolled-back <migration-name>
```

**Note**: The new indexes only improve performance - they don't change functionality. If there are issues, they can be dropped without breaking the application.

## Communication Plan

### Before Deployment
- [ ] Notify team of deployment schedule
- [ ] Share expected improvements
- [ ] Prepare monitoring dashboard links
- [ ] Set up alerts for critical metrics

### During Deployment
- [ ] Post in team chat when starting
- [ ] Update status as each step completes
- [ ] Report any issues immediately
- [ ] Post completion status

### After Deployment
- [ ] Share performance improvement metrics
- [ ] Document any issues encountered
- [ ] Update team on new patterns to use
- [ ] Schedule knowledge sharing session

## Success Criteria

Deployment is considered successful when:

- [x] All tests passing
- [x] Database migrations applied successfully
- [x] Application deployed without errors
- [x] Error rates normal or improved
- [x] Response times improved by >50%
- [x] Database queries reduced by >40%
- [x] No customer-facing issues
- [x] Team trained on new patterns

## Additional Resources

- [N+1 Query Fixes Documentation](./N+1_QUERY_FIXES.md)
- [DataLoader README](./backend/services/shared/utils/README_DATALOADER.md)
- [Prisma Performance Guide](https://www.prisma.io/docs/guides/performance-and-optimization)
- [Monitoring Dashboard](https://dashboard.rideflow.com/performance)

## Notes

Use this section to track any issues or observations during deployment:

```
Date: ___________
Deployed by: ___________
Issues encountered: ___________
Resolution: ___________
Additional notes: ___________
```

---

**Remember**: These optimizations are backward compatible. The old code paths still work, but the new optimized paths will be used automatically. If any issues occur, we can quickly rollback the application code without database changes.
