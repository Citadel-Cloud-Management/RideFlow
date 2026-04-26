# Quick Start Guide - API Integration

This is a quick reference for integrating the new API services into your pages.

## Step 1: Import the API Service

```typescript
// For UsersPage.tsx
import { getUsers, getUserById, updateUserStatus } from '../services/usersApi';

// For DriversPage.tsx
import { getDrivers, approveDriver, rejectDriver, suspendDriver } from '../services/driversApi';

// For RidesPage.tsx
import { getRides, getRideById, cancelRide, refundRide } from '../services/ridesApi';

// For PaymentsPage.tsx
import { getTransactions, getPaymentStats, refundTransaction } from '../services/paymentsApi';

// For DashboardPage.tsx
import { getDashboardStats, getChartData, getRecentActivity } from '../services/dashboardApi';
```

## Step 2: Replace Mock Data Query

### Before:
```typescript
const { data } = useQuery({
  queryKey: ['users'],
  queryFn: async () => {
    try {
      const response = await api.get('/admin/users');
      return response.data;
    } catch {
      return mockUsers; // Fallback
    }
  },
});
```

### After:
```typescript
const { data, isLoading, error } = useQuery({
  queryKey: ['users', page, filters],
  queryFn: () => getUsers(filters, { page, limit: 10 }),
  refetchOnWindowFocus: true,
  staleTime: 30000,
});
```

## Step 3: Add Mutations for Updates

```typescript
import { useMutation, useQueryClient } from '@tanstack/react-query';

const queryClient = useQueryClient();

const updateMutation = useMutation({
  mutationFn: ({ id, status }) => updateUserStatus(id, status),
  onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: ['users'] });
    toast.success('Updated successfully');
  },
  onError: (error) => {
    toast.error(error.message);
  },
});

// Use it:
const handleUpdate = (userId, newStatus) => {
  updateMutation.mutate({ id: userId, status: newStatus });
};
```

## Common Patterns

### Loading State
```typescript
if (isLoading) {
  return <div className="loading-spinner">Loading...</div>;
}
```

### Error State
```typescript
if (error) {
  return <div className="error">Error: {error.message}</div>;
}
```

### Empty State
```typescript
if (!data || data.data.length === 0) {
  return <div className="empty">No data found</div>;
}
```

## Available Filters

### Users
```typescript
{
  status: 'active' | 'suspended' | 'banned' | 'all',
  minRating: number,
  minRides: number,
  search: string,
  sortBy: 'createdAt' | 'totalRides' | 'rating',
  sortOrder: 'asc' | 'desc',
}
```

### Drivers
```typescript
{
  status: 'active' | 'suspended' | 'pending' | 'rejected' | 'all',
  documentsStatus: 'approved' | 'pending' | 'rejected' | 'incomplete' | 'all',
  isOnline: boolean,
  minRating: number,
  search: string,
}
```

### Rides
```typescript
{
  status: 'pending' | 'accepted' | 'in_progress' | 'completed' | 'cancelled' | 'all',
  vehicleType: string,
  paymentMethod: string,
  minFare: number,
  maxFare: number,
  startDate: string,
  endDate: string,
  search: string,
}
```

### Payments
```typescript
{
  type: 'ride' | 'withdrawal' | 'refund' | 'subscription' | 'all',
  status: 'pending' | 'completed' | 'failed' | 'refunded' | 'all',
  paymentMethod: string,
  minAmount: number,
  maxAmount: number,
  startDate: string,
  endDate: string,
  search: string,
}
```

## Pagination

```typescript
const [page, setPage] = useState(1);
const pageSize = 10;

const { data } = useQuery({
  queryKey: ['users', page],
  queryFn: () => getUsers({}, { page, limit: pageSize }),
});

// Access pagination data
const totalItems = data?.total || 0;
const totalPages = data?.totalPages || 0;
const currentPage = data?.page || 1;
```

## Real-time Updates

```typescript
const { data } = useQuery({
  queryKey: ['dashboard-stats'],
  queryFn: getDashboardStats,
  refetchInterval: 30000, // Refetch every 30 seconds
  staleTime: 20000,
});
```

## Export Data

```typescript
const handleExport = async () => {
  try {
    const blob = await exportUsers('csv', filters);
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'users.csv';
    a.click();
  } catch (error) {
    toast.error('Export failed');
  }
};
```

## Complete Example - UsersPage

```typescript
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getUsers, updateUserStatus } from '../services/usersApi';
import toast from 'react-hot-toast';

export function UsersPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const queryClient = useQueryClient();

  // Fetch users
  const { data, isLoading } = useQuery({
    queryKey: ['users', page, search, statusFilter],
    queryFn: () => getUsers(
      {
        search,
        status: statusFilter === 'all' ? undefined : statusFilter
      },
      { page, limit: 10 }
    ),
    refetchOnWindowFocus: true,
  });

  // Update status mutation
  const statusMutation = useMutation({
    mutationFn: ({ userId, status }) => updateUserStatus(userId, status),
    onSuccess: () => {
      toast.success('Status updated');
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (error) => {
      toast.error('Failed to update status');
    },
  });

  if (isLoading) return <div>Loading...</div>;

  return (
    <div>
      <h1>Users</h1>

      {/* Search */}
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search users..."
      />

      {/* Filter */}
      <select
        value={statusFilter}
        onChange={(e) => setStatusFilter(e.target.value)}
      >
        <option value="all">All</option>
        <option value="active">Active</option>
        <option value="suspended">Suspended</option>
        <option value="banned">Banned</option>
      </select>

      {/* Data */}
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Email</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {data?.data.map((user) => (
            <tr key={user.id}>
              <td>{user.firstName} {user.lastName}</td>
              <td>{user.email}</td>
              <td>{user.status}</td>
              <td>
                {user.status === 'active' ? (
                  <button
                    onClick={() =>
                      statusMutation.mutate({
                        userId: user.id,
                        status: 'suspended',
                      })
                    }
                  >
                    Suspend
                  </button>
                ) : (
                  <button
                    onClick={() =>
                      statusMutation.mutate({
                        userId: user.id,
                        status: 'active',
                      })
                    }
                  >
                    Activate
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Pagination */}
      <div>
        <button
          disabled={page === 1}
          onClick={() => setPage(page - 1)}
        >
          Previous
        </button>
        <span>Page {page} of {data?.totalPages || 1}</span>
        <button
          disabled={page === data?.totalPages}
          onClick={() => setPage(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}
```

## Testing Your Integration

1. **Check the query is fetching:**
   - Open React Query Devtools
   - See if query is in loading state then success
   - Check the data structure

2. **Test mutations:**
   - Trigger a mutation (e.g., update status)
   - Check if success toast appears
   - Verify data refreshes automatically

3. **Test error handling:**
   - Temporarily break the API endpoint
   - Verify error state shows properly
   - Check error toast appears

4. **Test pagination:**
   - Navigate between pages
   - Verify correct data loads
   - Check page numbers update

5. **Test filters:**
   - Apply different filters
   - Verify results update
   - Check URL params if using them

## Common Issues

### Issue: Data not updating after mutation
```typescript
// Solution: Invalidate queries
onSuccess: () => {
  queryClient.invalidateQueries({ queryKey: ['users'] });
}
```

### Issue: Too many API calls
```typescript
// Solution: Increase staleTime
const { data } = useQuery({
  queryKey: ['users'],
  queryFn: getUsers,
  staleTime: 60000, // 1 minute
});
```

### Issue: Loading state flashing
```typescript
// Solution: Add placeholderData
const { data } = useQuery({
  queryKey: ['users'],
  queryFn: getUsers,
  placeholderData: previousData => previousData,
});
```

## Reference Links

- Full API Documentation: `API_INTEGRATION_GUIDE.md`
- Integration Examples: `EXAMPLE_INTEGRATION.md`
- Implementation Summary: `IMPLEMENTATION_SUMMARY.md`
- React Query Docs: https://tanstack.com/query/latest

## Support

If you encounter issues:
1. Check the API service file for correct function signature
2. Verify the backend endpoint is implemented
3. Check network tab for API errors
4. Use React Query Devtools for debugging
5. Review the example integration files

## Checklist

- [ ] Import the correct API service
- [ ] Replace mock data query with API call
- [ ] Add proper loading state
- [ ] Add error handling
- [ ] Add mutations for updates
- [ ] Invalidate queries after mutations
- [ ] Test with real backend API
- [ ] Add proper TypeScript types
- [ ] Test pagination
- [ ] Test filters and search
- [ ] Test error scenarios
- [ ] Add loading indicators
- [ ] Add success/error toasts

## Quick Commands

```bash
# Install dependencies (if needed)
npm install @tanstack/react-query react-hot-toast

# Run development server
npm run dev

# Run tests
npm run test

# Build for production
npm run build
```

Happy coding!
