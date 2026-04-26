# Example API Integration

This file shows example code for integrating the API services into existing pages.

## Example 1: UsersPage.tsx Update

```typescript
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { EyeIcon, NoSymbolIcon, CheckCircleIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { DataTable } from '../components/DataTable';
import { getUsers, getUserById, updateUserStatus } from '../services/usersApi';
import type { User } from '../types';
import toast from 'react-hot-toast';

export function UsersPage() {
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended' | 'banned'>('all');
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [showUserModal, setShowUserModal] = useState(false);
  const pageSize = 10;
  const queryClient = useQueryClient();

  // Fetch users with real API
  const { data, isLoading, error } = useQuery({
    queryKey: ['users', page, searchQuery, statusFilter],
    queryFn: () => getUsers(
      {
        search: searchQuery,
        status: statusFilter === 'all' ? undefined : statusFilter,
      },
      { page, limit: pageSize }
    ),
    refetchOnWindowFocus: true,
    staleTime: 30000,
  });

  // Status update mutation
  const statusMutation = useMutation({
    mutationFn: ({ userId, status, reason }: {
      userId: string;
      status: 'active' | 'suspended' | 'banned';
      reason?: string;
    }) => updateUserStatus(userId, status, reason),
    onSuccess: () => {
      toast.success('User status updated successfully');
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.message || 'Failed to update user status');
    },
  });

  const handleStatusChange = (user: User, newStatus: 'active' | 'suspended' | 'banned') => {
    const action = newStatus === 'active' ? 'activate' : newStatus;
    if (window.confirm(`Are you sure you want to ${action} this user?`)) {
      statusMutation.mutate({
        userId: user.id,
        status: newStatus,
        reason: `Admin ${action}d user from dashboard`
      });
    }
  };

  const handleViewUser = async (user: User) => {
    try {
      const fullUser = await getUserById(user.id);
      setSelectedUser(fullUser as any);
      setShowUserModal(true);
    } catch (error) {
      toast.error('Failed to load user details');
    }
  };

  // Rest of the component remains the same...
  // Just replace the mock data usage with 'data' from the query
}
```

## Example 2: DriversPage.tsx Update

```typescript
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { EyeIcon, CheckCircleIcon, XCircleIcon } from '@heroicons/react/24/outline';
import { DataTable } from '../components/DataTable';
import {
  getDrivers,
  getDriverById,
  approveDriver,
  rejectDriver,
  suspendDriver,
  reactivateDriver,
} from '../services/driversApi';
import type { Driver } from '../types';
import toast from 'react-hot-toast';

export function DriversPage() {
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'pending' | 'suspended'>('all');
  const [selectedDriver, setSelectedDriver] = useState<Driver | null>(null);
  const [showDriverModal, setShowDriverModal] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [showRejectModal, setShowRejectModal] = useState(false);
  const pageSize = 10;
  const queryClient = useQueryClient();

  // Fetch drivers with real API
  const { data, isLoading } = useQuery({
    queryKey: ['drivers', page, searchQuery, statusFilter],
    queryFn: () => getDrivers(
      {
        search: searchQuery,
        status: statusFilter === 'all' ? undefined : statusFilter,
      },
      { page, limit: pageSize }
    ),
    refetchOnWindowFocus: true,
    staleTime: 30000,
  });

  // Approve driver mutation
  const approveMutation = useMutation({
    mutationFn: (driverId: string) => approveDriver(driverId, 'Driver verified and approved by admin'),
    onSuccess: () => {
      toast.success('Driver approved successfully');
      queryClient.invalidateQueries({ queryKey: ['drivers'] });
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.message || 'Failed to approve driver');
    },
  });

  // Reject driver mutation
  const rejectMutation = useMutation({
    mutationFn: ({ driverId, reason }: { driverId: string; reason: string }) =>
      rejectDriver(driverId, reason),
    onSuccess: () => {
      toast.success('Driver application rejected');
      queryClient.invalidateQueries({ queryKey: ['drivers'] });
      setShowRejectModal(false);
      setRejectReason('');
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.message || 'Failed to reject driver');
    },
  });

  // Suspend driver mutation
  const suspendMutation = useMutation({
    mutationFn: ({ driverId, reason }: { driverId: string; reason: string }) =>
      suspendDriver(driverId, reason),
    onSuccess: () => {
      toast.success('Driver suspended');
      queryClient.invalidateQueries({ queryKey: ['drivers'] });
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.message || 'Failed to suspend driver');
    },
  });

  // Reactivate driver mutation
  const reactivateMutation = useMutation({
    mutationFn: (driverId: string) => reactivateDriver(driverId, 'Suspension lifted by admin'),
    onSuccess: () => {
      toast.success('Driver reactivated');
      queryClient.invalidateQueries({ queryKey: ['drivers'] });
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.message || 'Failed to reactivate driver');
    },
  });

  const handleApprove = (driver: Driver) => {
    if (window.confirm('Are you sure you want to approve this driver?')) {
      approveMutation.mutate(driver.id);
    }
  };

  const handleReject = (driver: Driver) => {
    setSelectedDriver(driver);
    setShowRejectModal(true);
  };

  const submitReject = () => {
    if (!selectedDriver || !rejectReason.trim()) {
      toast.error('Please provide a reason for rejection');
      return;
    }
    rejectMutation.mutate({ driverId: selectedDriver.id, reason: rejectReason });
  };

  const handleSuspend = (driver: Driver) => {
    const reason = prompt('Enter reason for suspension:');
    if (reason) {
      suspendMutation.mutate({ driverId: driver.id, reason });
    }
  };

  const handleReactivate = (driver: Driver) => {
    if (window.confirm('Are you sure you want to reactivate this driver?')) {
      reactivateMutation.mutate(driver.id);
    }
  };

  // Rest of the component...
}
```

## Example 3: RidesPage.tsx Update

```typescript
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { EyeIcon, MapPinIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { DataTable } from '../components/DataTable';
import { getRides, getRideById, cancelRide, refundRide } from '../services/ridesApi';
import type { Ride } from '../types';
import toast from 'react-hot-toast';

export function RidesPage() {
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<Ride['status'] | 'all'>('all');
  const [selectedRide, setSelectedRide] = useState<any>(null);
  const [showRideModal, setShowRideModal] = useState(false);
  const pageSize = 10;
  const queryClient = useQueryClient();

  // Fetch rides with real API
  const { data, isLoading } = useQuery({
    queryKey: ['rides', page, searchQuery, statusFilter],
    queryFn: () => getRides(
      {
        search: searchQuery,
        status: statusFilter === 'all' ? undefined : statusFilter,
      },
      { page, limit: pageSize }
    ),
    refetchInterval: 30000, // Auto-refresh for active rides
    refetchOnWindowFocus: true,
  });

  // Cancel ride mutation
  const cancelMutation = useMutation({
    mutationFn: ({ rideId, reason }: { rideId: string; reason: string }) =>
      cancelRide(rideId, reason),
    onSuccess: () => {
      toast.success('Ride cancelled successfully');
      queryClient.invalidateQueries({ queryKey: ['rides'] });
      setShowRideModal(false);
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.message || 'Failed to cancel ride');
    },
  });

  // Refund mutation
  const refundMutation = useMutation({
    mutationFn: ({ rideId, amount, reason }: {
      rideId: string;
      amount?: number;
      reason: string;
    }) => refundRide(rideId, amount, reason),
    onSuccess: () => {
      toast.success('Refund processed successfully');
      queryClient.invalidateQueries({ queryKey: ['rides'] });
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.message || 'Failed to process refund');
    },
  });

  const handleViewRide = async (ride: Ride) => {
    try {
      const fullRide = await getRideById(ride.id);
      setSelectedRide(fullRide);
      setShowRideModal(true);
    } catch (error) {
      toast.error('Failed to load ride details');
    }
  };

  const handleCancelRide = (ride: Ride) => {
    const reason = prompt('Enter reason for cancellation:');
    if (reason) {
      cancelMutation.mutate({ rideId: ride.id, reason });
    }
  };

  const handleRefund = (ride: Ride) => {
    if (window.confirm('Issue full refund for this ride?')) {
      refundMutation.mutate({
        rideId: ride.id,
        reason: 'Admin initiated refund'
      });
    }
  };

  // Rest of the component...
}
```

## Example 4: PaymentsPage.tsx Update

```typescript
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { EyeIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import { DataTable } from '../components/DataTable';
import {
  getTransactions,
  getPaymentStats,
  refundTransaction,
  retryTransaction
} from '../services/paymentsApi';
import type { Payment } from '../types';
import toast from 'react-hot-toast';

export function PaymentsPage() {
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<Payment['type'] | 'all'>('all');
  const pageSize = 10;
  const queryClient = useQueryClient();

  // Fetch transactions with real API
  const { data, isLoading } = useQuery({
    queryKey: ['payments', page, searchQuery, typeFilter],
    queryFn: () => getTransactions(
      {
        search: searchQuery,
        type: typeFilter === 'all' ? undefined : typeFilter,
      },
      { page, limit: pageSize }
    ),
    refetchOnWindowFocus: true,
  });

  // Fetch payment statistics
  const { data: stats } = useQuery({
    queryKey: ['payment-stats'],
    queryFn: () => getPaymentStats(),
    staleTime: 60000,
  });

  // Refund mutation
  const refundMutation = useMutation({
    mutationFn: ({ transactionId, amount, reason }: {
      transactionId: string;
      amount?: number;
      reason?: string;
    }) => refundTransaction(transactionId, amount, reason),
    onSuccess: () => {
      toast.success('Refund processed successfully');
      queryClient.invalidateQueries({ queryKey: ['payments'] });
      queryClient.invalidateQueries({ queryKey: ['payment-stats'] });
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.message || 'Failed to process refund');
    },
  });

  // Retry mutation
  const retryMutation = useMutation({
    mutationFn: (transactionId: string) => retryTransaction(transactionId),
    onSuccess: () => {
      toast.success('Transaction retry initiated');
      queryClient.invalidateQueries({ queryKey: ['payments'] });
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.message || 'Failed to retry transaction');
    },
  });

  const handleRefund = (payment: Payment) => {
    if (window.confirm('Issue full refund for this transaction?')) {
      refundMutation.mutate({
        transactionId: payment.id,
        reason: 'Admin initiated refund'
      });
    }
  };

  const handleRetry = (payment: Payment) => {
    if (window.confirm('Retry this failed transaction?')) {
      retryMutation.mutate(payment.id);
    }
  };

  // Calculate totals from stats
  const totals = stats ? {
    revenue: stats.byType.ride?.amount || 0,
    refunds: stats.totalRefunds,
    payouts: stats.byType.withdrawal?.amount || 0,
    netRevenue: stats.netRevenue,
  } : {
    revenue: 0,
    refunds: 0,
    payouts: 0,
    netRevenue: 0,
  };

  // Rest of the component...
}
```

## Common Patterns

### 1. Loading States
```typescript
if (isLoading) {
  return (
    <div className="flex items-center justify-center h-64">
      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
    </div>
  );
}
```

### 2. Error Handling
```typescript
if (error) {
  return (
    <div className="card p-6 text-center">
      <p className="text-red-600">Failed to load data</p>
      <button onClick={() => refetch()} className="btn-primary mt-4">
        Retry
      </button>
    </div>
  );
}
```

### 3. Optimistic Updates
```typescript
const mutation = useMutation({
  mutationFn: updateUserStatus,
  onMutate: async (newData) => {
    // Cancel outgoing refetches
    await queryClient.cancelQueries({ queryKey: ['users'] });

    // Snapshot previous value
    const previousUsers = queryClient.getQueryData(['users']);

    // Optimistically update
    queryClient.setQueryData(['users'], (old: any) => {
      return {
        ...old,
        data: old.data.map((user: User) =>
          user.id === newData.id ? { ...user, status: newData.status } : user
        ),
      };
    });

    return { previousUsers };
  },
  onError: (err, newData, context) => {
    // Rollback on error
    queryClient.setQueryData(['users'], context?.previousUsers);
  },
  onSettled: () => {
    // Always refetch after error or success
    queryClient.invalidateQueries({ queryKey: ['users'] });
  },
});
```

### 4. Debounced Search
```typescript
import { useDebouncedValue } from '@/hooks/useDebouncedValue';

const [searchInput, setSearchInput] = useState('');
const debouncedSearch = useDebouncedValue(searchInput, 500);

const { data } = useQuery({
  queryKey: ['users', debouncedSearch],
  queryFn: () => getUsers({ search: debouncedSearch }),
});
```

### 5. Infinite Scroll
```typescript
import { useInfiniteQuery } from '@tanstack/react-query';

const {
  data,
  fetchNextPage,
  hasNextPage,
  isFetchingNextPage,
} = useInfiniteQuery({
  queryKey: ['users', filters],
  queryFn: ({ pageParam = 1 }) => getUsers(filters, { page: pageParam, limit: 20 }),
  getNextPageParam: (lastPage) => {
    return lastPage.page < lastPage.totalPages ? lastPage.page + 1 : undefined;
  },
});
```

## Benefits of This Integration

1. **Type Safety:** Full TypeScript support with proper types
2. **Caching:** Automatic caching with React Query
3. **Real-time Updates:** Auto-refetch intervals for live data
4. **Error Handling:** Consistent error handling across all endpoints
5. **Loading States:** Built-in loading states
6. **Optimistic Updates:** Better UX with immediate feedback
7. **Retry Logic:** Automatic retry on failures
8. **Pagination:** Built-in pagination support
9. **Filtering:** Comprehensive filtering options
10. **Mutations:** Easy state updates with automatic cache invalidation

## Testing

Test each integration:

```typescript
// Example test
describe('UsersPage', () => {
  it('fetches users from API', async () => {
    const { result } = renderHook(() =>
      useQuery({
        queryKey: ['users'],
        queryFn: () => getUsers(),
      })
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeDefined();
  });

  it('updates user status', async () => {
    const { result } = renderHook(() =>
      useMutation({
        mutationFn: ({ id, status }) => updateUserStatus(id, status),
      })
    );

    result.current.mutate({ id: 'user-1', status: 'suspended' });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });
});
```
