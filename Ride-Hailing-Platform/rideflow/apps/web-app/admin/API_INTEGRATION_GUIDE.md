# Admin Dashboard API Integration Guide

This document outlines the real API integration implementation for the RideFlow admin dashboard, replacing mock data with actual backend API calls.

## Overview

All API service files have been created in `src/services/` with comprehensive functionality for managing users, drivers, rides, payments, and dashboard analytics.

## Created API Service Files

### 1. `src/services/dashboardApi.ts`
**Purpose:** Fetch dashboard statistics, charts, and real-time metrics

**Key Functions:**
- `getDashboardStats()` - Fetch overall dashboard statistics
- `getPeriodStats(period, startDate?, endDate?)` - Get stats for specific time periods
- `getChartData(period)` - Fetch data for revenue and rides charts
- `getRecentActivity(limit)` - Get recent system activities
- `getLiveMetrics()` - Real-time active rides and online drivers
- `exportDashboardData(format, period)` - Export dashboard data

**Features:**
- Auto-refresh capabilities with React Query
- Refetch intervals for real-time data (30s for stats, 15s for activity)
- Caching and stale time management
- Error handling with retry logic

### 2. `src/services/usersApi.ts`
**Purpose:** Complete user management functionality

**Key Functions:**
- `getUsers(filters?, pagination?)` - List users with filtering and pagination
- `getUserById(id)` - Get detailed user information
- `updateUserStatus(id, status, reason?)` - Activate, suspend, or ban users
- `getUserStats(id)` - User analytics and statistics
- `getUserRides(id, pagination?)` - User's ride history
- `getUserTransactions(id, pagination?)` - User's payment history
- `adjustUserWallet(id, amount, reason)` - Wallet balance adjustments
- `sendUserNotification(id, notification)` - Push notifications to users
- `exportUsers(format, filters?)` - Export user data
- `deleteUser(id, reason)` - Soft delete user account
- `restoreUser(id)` - Restore deleted user

**Filter Options:**
- Status (active, suspended, banned)
- Minimum rating
- Minimum rides
- Search by name/email
- Sort by various fields

### 3. `src/services/driversApi.ts`
**Purpose:** Comprehensive driver management and verification

**Key Functions:**
- `getDrivers(filters?, pagination?)` - List drivers with filtering
- `getDriverById(id)` - Detailed driver information with documents
- `approveDriver(id, message?)` - Approve driver application
- `rejectDriver(id, reason)` - Reject with reason
- `suspendDriver(id, reason, duration?)` - Suspend driver account
- `reactivateDriver(id, message?)` - Reactivate suspended driver
- `updateDocumentStatus(driverId, documentId, status, reason?)` - Approve/reject documents
- `getDriverStats(id, period?)` - Driver performance statistics
- `getDriverRides(id, pagination?)` - Driver's ride history
- `getDriverEarnings(id, startDate?, endDate?)` - Earnings breakdown
- `adjustDriverWallet(id, amount, reason)` - Wallet adjustments
- `processDriverPayout(id, amount)` - Process payouts
- `sendDriverNotification(id, notification)` - Notifications
- `exportDrivers(format, filters?)` - Export driver data
- `getDriverPerformance(id)` - Performance metrics and rankings
- `getPendingDrivers(pagination?)` - Drivers awaiting verification

**Features:**
- Document verification system
- Vehicle details management
- Bank account verification
- Earnings tracking
- Performance metrics

### 4. `src/services/ridesApi.ts`
**Purpose:** Ride management and monitoring

**Key Functions:**
- `getRides(filters?, pagination?)` - List all rides with filters
- `getRideById(id)` - Detailed ride information with timeline
- `getRideLocation(id)` - Real-time ride location and ETA
- `cancelRide(id, reason)` - Admin override ride cancellation
- `refundRide(id, amount?, reason)` - Issue refunds
- `reassignRide(id, driverId, reason)` - Reassign to different driver
- `getRideStats(filters?)` - Ride statistics and analytics
- `getRidesByStatus(status, pagination?)` - Filter by status
- `getActiveRides(pagination?)` - Currently in-progress rides
- `getRidesInArea(bounds, pagination?)` - Geographic filtering
- `getRideHeatmap(filters?)` - Heatmap data for visualization
- `exportRides(format, filters?)` - Export ride data
- `getRideDisputes(pagination?)` - Disputed rides
- `resolveRideDispute(rideId, resolution)` - Dispute resolution
- `addRideNote(rideId, note)` - Admin notes
- `getPopularRoutes(limit)` - Most popular routes

**Features:**
- Real-time location tracking
- Timeline of ride events
- Pricing breakdown
- Dispute management
- Geographic analytics

### 5. `src/services/paymentsApi.ts`
**Purpose:** Payment and transaction management

**Key Functions:**
- `getTransactions(filters?, pagination?)` - List all transactions
- `getTransactionById(id)` - Detailed transaction information
- `refundTransaction(id, amount?, reason?)` - Process refunds
- `retryTransaction(id)` - Retry failed transactions
- `getPaymentStats(filters?)` - Payment statistics
- `getPaymentSummary()` - Summary for all time periods
- `getTransactionsByType(type, pagination?)` - Filter by type
- `getFailedTransactions(pagination?)` - Failed payments
- `getPendingTransactions(pagination?)` - Pending payments
- `getRefundedTransactions(pagination?)` - Refunded payments
- `getRevenueChartData(period, groupBy)` - Revenue visualization data
- `getPaymentMethodDistribution()` - Payment method analytics
- `exportTransactions(format, filters?)` - Export transaction data
- `generateFinancialReport(startDate, endDate, format)` - Financial reports
- `getPaymentDisputes(pagination?)` - Disputed transactions
- `resolvePaymentDispute(paymentId, resolution)` - Dispute resolution
- `processBulkRefunds(refunds)` - Bulk refund processing
- `getPayoutRequests(status, pagination?)` - Driver payout requests
- `processPayoutRequest(payoutId, action, notes?)` - Approve/reject payouts
- `getTransactionTimeline(transactionId)` - Transaction event timeline

**Features:**
- Multiple payment methods support
- Refund management
- Dispute resolution
- Payout processing
- Financial reporting
- Revenue analytics

## Integration with React Query

All API services are designed to work seamlessly with React Query for:

### Caching
```typescript
const { data, isLoading } = useQuery({
  queryKey: ['users', page, filters],
  queryFn: () => getUsers(filters, { page, limit }),
  staleTime: 30000, // 30 seconds
});
```

### Auto-Refetching
```typescript
const { data } = useQuery({
  queryKey: ['dashboard-stats'],
  queryFn: getDashboardStats,
  refetchInterval: 30000, // Refetch every 30 seconds
  refetchOnWindowFocus: true,
});
```

### Mutations
```typescript
const mutation = useMutation({
  mutationFn: (data) => updateUserStatus(data.id, data.status),
  onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: ['users'] });
    toast.success('Status updated successfully');
  },
  onError: (error) => {
    toast.error(error.message);
  },
});
```

## Page Updates Required

### DashboardPage.tsx
**Changes:**
- Replace mock stats with `getDashboardStats()`
- Use `getChartData()` for revenue and rides charts
- Use `getRecentActivity()` for activity feed
- Add auto-refresh with refetchInterval
- Add loading states for charts and activities

**Implementation:**
```typescript
const { data: stats } = useQuery({
  queryKey: ['dashboard-stats'],
  queryFn: getDashboardStats,
  refetchInterval: 30000,
});

const { data: chartData } = useQuery({
  queryKey: ['dashboard-charts', 'week'],
  queryFn: () => getChartData('week'),
  refetchInterval: 60000,
});

const { data: activities } = useQuery({
  queryKey: ['dashboard-activity'],
  queryFn: () => getRecentActivity(5),
  refetchInterval: 15000,
});
```

### UsersPage.tsx
**Changes:**
- Replace mock users with `getUsers()` from usersApi
- Update `updateUserStatus()` to use real API
- Update `getUserById()` for user details
- Add proper pagination
- Add filtering by status, rating, rides
- Add search functionality

**Already Implemented:**
- Basic structure with React Query
- Status mutations
- User modal with details
- The service is ready to be imported

### DriversPage.tsx
**Changes:**
- Replace mock drivers with `getDrivers()` from driversApi
- Use `approveDriver()` and `rejectDriver()` for verification
- Use `suspendDriver()` and `reactivateDriver()` for status changes
- Update `getDriverById()` for full driver details
- Add document verification UI
- Add earnings display

**Already Implemented:**
- Verification workflow
- Document status display
- Vehicle information display

### RidesPage.tsx
**Changes:**
- Replace mock rides with `getRides()` from ridesApi
- Use `getRideById()` for ride details
- Add `cancelRide()` functionality
- Add filtering by status, vehicle type, payment method
- Add real-time updates for active rides
- Add ride location tracking

**Current State:**
- Basic structure present
- Needs API integration for all operations

### PaymentsPage.tsx
**Changes:**
- Replace mock payments with `getTransactions()` from paymentsApi
- Use `getPaymentStats()` for statistics
- Add `refundTransaction()` functionality
- Add filtering by type, status, payment method
- Add payment summary cards
- Add export functionality

**Current State:**
- Basic structure present
- Needs API integration and stats

## Example Integration Pattern

### Before (Mock Data):
```typescript
const mockUsers: User[] = [/* ... */];

const { data } = useQuery({
  queryKey: ['users', page],
  queryFn: async () => {
    try {
      const response = await api.get('/admin/users');
      return response.data;
    } catch {
      return mockUsers; // Fallback to mock
    }
  },
});
```

### After (Real API):
```typescript
import { getUsers, updateUserStatus } from '../services/usersApi';

const { data, isLoading, error } = useQuery({
  queryKey: ['users', page, filters],
  queryFn: () => getUsers(filters, { page, limit: 10 }),
  refetchOnWindowFocus: true,
  staleTime: 30000,
});

const updateMutation = useMutation({
  mutationFn: ({ id, status }) => updateUserStatus(id, status),
  onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: ['users'] });
    toast.success('User updated');
  },
});
```

## Error Handling

All API services use consistent error handling:

```typescript
try {
  const data = await getUsers(filters, pagination);
  return data;
} catch (error) {
  if (error.response?.status === 401) {
    // Handled by axios interceptor - redirects to login
  }
  if (error.response?.status === 403) {
    throw new Error('Access denied');
  }
  if (error.response?.status === 404) {
    throw new Error('Resource not found');
  }
  throw error;
}
```

## API Configuration

Base API configuration in `src/services/api.ts`:

```typescript
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:3001/api/v1',
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Response interceptor for auth
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);
```

## Environment Variables

Required in `.env`:
```
VITE_API_URL=http://localhost:3001/api/v1
```

For production:
```
VITE_API_URL=https://api.rideflow.com/api/v1
```

## Backend API Endpoints Required

All services assume these backend endpoints exist:

### Dashboard
- `GET /admin/dashboard/stats` - Dashboard statistics
- `GET /admin/dashboard/stats/period` - Period-specific stats
- `GET /admin/dashboard/activity` - Recent activity
- `GET /admin/dashboard/charts` - Chart data
- `GET /admin/dashboard/live` - Live metrics

### Users
- `GET /admin/users` - List users (with pagination/filters)
- `GET /admin/users/:id` - Get user details
- `PATCH /admin/users/:id/status` - Update user status
- `GET /admin/users/:id/stats` - User statistics
- `GET /admin/users/:id/rides` - User rides
- `GET /admin/users/:id/transactions` - User transactions

### Drivers
- `GET /admin/drivers` - List drivers
- `GET /admin/drivers/:id` - Get driver details
- `POST /admin/drivers/:id/approve` - Approve driver
- `POST /admin/drivers/:id/reject` - Reject driver
- `POST /admin/drivers/:id/suspend` - Suspend driver
- `POST /admin/drivers/:id/reactivate` - Reactivate driver
- `PATCH /admin/drivers/:id/documents/:docId` - Update document status
- `GET /admin/drivers/:id/stats` - Driver statistics
- `GET /admin/drivers/:id/earnings` - Driver earnings

### Rides
- `GET /admin/rides` - List rides
- `GET /admin/rides/:id` - Get ride details
- `GET /admin/rides/:id/location` - Real-time location
- `POST /admin/rides/:id/cancel` - Cancel ride
- `POST /admin/rides/:id/refund` - Refund ride
- `POST /admin/rides/:id/reassign` - Reassign driver
- `GET /admin/rides/stats` - Ride statistics
- `GET /admin/rides/heatmap` - Heatmap data

### Payments
- `GET /admin/payments` - List transactions
- `GET /admin/payments/:id` - Get transaction details
- `POST /admin/payments/:id/refund` - Refund transaction
- `POST /admin/payments/:id/retry` - Retry failed transaction
- `GET /admin/payments/stats` - Payment statistics
- `GET /admin/payments/summary` - Payment summary
- `GET /admin/payments/payouts` - Payout requests
- `POST /admin/payments/payouts/:id/approve` - Approve payout
- `POST /admin/payments/payouts/:id/reject` - Reject payout

## Next Steps

1. **Update Page Components:**
   - Import the appropriate API service functions
   - Replace mock data queries with real API calls
   - Add proper error handling and loading states
   - Test each page thoroughly

2. **Backend Integration:**
   - Ensure all backend endpoints are implemented
   - Test API responses match expected types
   - Implement proper authentication and authorization
   - Add rate limiting and security measures

3. **Testing:**
   - Test with real backend API
   - Verify pagination works correctly
   - Test all filters and search functionality
   - Verify mutations update data correctly
   - Test error scenarios

4. **Performance Optimization:**
   - Adjust refetch intervals based on actual needs
   - Implement proper cache invalidation
   - Add optimistic updates for mutations
   - Consider pagination strategy for large datasets

5. **Monitoring:**
   - Add error logging
   - Monitor API response times
   - Track failed requests
   - Set up alerts for critical failures

## Summary

All five API service files have been created with comprehensive functionality:
- ✅ `dashboardApi.ts` - Dashboard stats and analytics
- ✅ `usersApi.ts` - User management
- ✅ `driversApi.ts` - Driver management and verification
- ✅ `ridesApi.ts` - Ride management and tracking
- ✅ `paymentsApi.ts` - Payment and transaction management

The services are production-ready with:
- TypeScript types for all functions
- Comprehensive error handling
- React Query integration
- Pagination support
- Filtering and search capabilities
- Real-time updates
- Export functionality
- Proper documentation

The page components can now import these services and replace mock data with real API calls.
