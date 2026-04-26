# Frontend Patterns

> React/Vite/Tailwind patterns for RideFlow web applications.

## Component Composition

### Compound Components

```tsx
// src/components/DataTable/DataTable.tsx
import { createContext, useContext, type ReactNode } from 'react';

interface DataTableContextValue<T> {
  data: T[];
  isLoading: boolean;
  sortBy: string;
  sortOrder: 'asc' | 'desc';
  onSort: (field: string) => void;
}

const DataTableContext = createContext<DataTableContextValue<any> | null>(null);

function useDataTableContext() {
  const ctx = useContext(DataTableContext);
  if (!ctx) throw new Error('DataTable compound components must be used within DataTable');
  return ctx;
}

function Root<T>({ children, data, isLoading, sortBy, sortOrder, onSort }: {
  children: ReactNode;
  data: T[];
  isLoading: boolean;
  sortBy: string;
  sortOrder: 'asc' | 'desc';
  onSort: (field: string) => void;
}) {
  return (
    <DataTableContext.Provider value={{ data, isLoading, sortBy, sortOrder, onSort }}>
      <div className="w-full overflow-x-auto rounded-lg border border-gray-200">
        <table className="min-w-full divide-y divide-gray-200">
          {children}
        </table>
      </div>
    </DataTableContext.Provider>
  );
}

function Header({ children }: { children: ReactNode }) {
  return (
    <thead className="bg-gray-50">
      <tr>{children}</tr>
    </thead>
  );
}

function HeaderCell({ field, children }: { field: string; children: ReactNode }) {
  const { sortBy, sortOrder, onSort } = useDataTableContext();
  const isActive = sortBy === field;

  return (
    <th
      className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
      onClick={() => onSort(field)}
    >
      <div className="flex items-center gap-1">
        {children}
        {isActive && <span>{sortOrder === 'asc' ? '\u2191' : '\u2193'}</span>}
      </div>
    </th>
  );
}

function Body<T>({ renderRow }: { renderRow: (item: T, index: number) => ReactNode }) {
  const { data, isLoading } = useDataTableContext();

  if (isLoading) {
    return (
      <tbody>
        {Array.from({ length: 5 }).map((_, i) => (
          <tr key={i} className="animate-pulse">
            <td colSpan={100} className="px-4 py-3">
              <div className="h-4 bg-gray-200 rounded w-full" />
            </td>
          </tr>
        ))}
      </tbody>
    );
  }

  return (
    <tbody className="bg-white divide-y divide-gray-200">
      {data.map((item, index) => renderRow(item, index))}
    </tbody>
  );
}

function Empty({ children }: { children: ReactNode }) {
  const { data, isLoading } = useDataTableContext();
  if (isLoading || data.length > 0) return null;

  return (
    <tbody>
      <tr>
        <td colSpan={100} className="px-4 py-12 text-center text-gray-500">
          {children}
        </td>
      </tr>
    </tbody>
  );
}

export const DataTable = { Root, Header, HeaderCell, Body, Empty };
```

## Zustand Store Patterns

### Slice Pattern for Large Stores

```typescript
// src/stores/slices/rideSlice.ts
import { StateCreator } from 'zustand';

export interface RideSlice {
  activeRide: Ride | null;
  rideHistory: Ride[];
  setActiveRide: (ride: Ride | null) => void;
  addToHistory: (ride: Ride) => void;
}

export const createRideSlice: StateCreator<RideSlice> = (set) => ({
  activeRide: null,
  rideHistory: [],
  setActiveRide: (ride) => set({ activeRide: ride }),
  addToHistory: (ride) =>
    set((state) => ({ rideHistory: [ride, ...state.rideHistory] })),
});

// src/stores/appStore.ts
import { create } from 'zustand';
import { createRideSlice, RideSlice } from './slices/rideSlice';
import { createAuthSlice, AuthSlice } from './slices/authSlice';

type AppStore = RideSlice & AuthSlice;

export const useAppStore = create<AppStore>()((...args) => ({
  ...createRideSlice(...args),
  ...createAuthSlice(...args),
}));
```

## TanStack Query Patterns

### Query with Error Boundary

```tsx
// src/components/RideList.tsx
import { useSuspenseQuery } from '@tanstack/react-query';
import { ErrorBoundary } from 'react-error-boundary';
import { Suspense } from 'react';

function RideListContent() {
  const { data } = useSuspenseQuery({
    queryKey: ['rides'],
    queryFn: fetchRides,
  });

  return (
    <ul>
      {data.data.map((ride) => (
        <li key={ride.id}>{ride.id} - {ride.status}</li>
      ))}
    </ul>
  );
}

export function RideList() {
  return (
    <ErrorBoundary fallback={<div className="p-4 text-red-600">Failed to load rides</div>}>
      <Suspense fallback={<RideListSkeleton />}>
        <RideListContent />
      </Suspense>
    </ErrorBoundary>
  );
}
```

### Optimistic Updates

```typescript
// src/hooks/useUpdateRideStatus.ts
import { useMutation, useQueryClient } from '@tanstack/react-query';

export function useUpdateRideStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ rideId, status }: { rideId: string; status: string }) =>
      api.put(`/api/v1/rides/${rideId}/status`, { status }),

    onMutate: async ({ rideId, status }) => {
      await queryClient.cancelQueries({ queryKey: ['rides', rideId] });

      const previous = queryClient.getQueryData(['rides', rideId]);

      queryClient.setQueryData(['rides', rideId], (old: any) => ({
        ...old,
        data: { ...old.data, status },
      }));

      return { previous };
    },

    onError: (_err, _vars, context) => {
      queryClient.setQueryData(['rides', context?.previous], context?.previous);
    },

    onSettled: (_data, _err, { rideId }) => {
      queryClient.invalidateQueries({ queryKey: ['rides', rideId] });
    },
  });
}
```

### Query Key Factory

```typescript
// src/lib/queryKeys.ts
export const queryKeys = {
  rides: {
    all: ['rides'] as const,
    lists: () => [...queryKeys.rides.all, 'list'] as const,
    list: (filters: RideFilters) => [...queryKeys.rides.lists(), filters] as const,
    details: () => [...queryKeys.rides.all, 'detail'] as const,
    detail: (id: string) => [...queryKeys.rides.details(), id] as const,
    tracking: (id: string) => [...queryKeys.rides.detail(id), 'tracking'] as const,
  },
  users: {
    all: ['users'] as const,
    me: () => [...queryKeys.users.all, 'me'] as const,
    detail: (id: string) => [...queryKeys.users.all, 'detail', id] as const,
  },
  drivers: {
    all: ['drivers'] as const,
    nearby: (lat: number, lng: number) => [...queryKeys.drivers.all, 'nearby', lat, lng] as const,
  },
} as const;
```

## Form Handling with Zod

```tsx
// src/components/forms/RideRequestForm.tsx
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

const rideRequestSchema = z.object({
  pickupAddress: z.string().min(1, 'Pickup address is required'),
  dropoffAddress: z.string().min(1, 'Dropoff address is required'),
  vehicleType: z.enum(['economy', 'comfort', 'premium', 'xl']),
  scheduledAt: z.string().datetime().optional(),
  notes: z.string().max(500).optional(),
});

type RideRequestFormData = z.infer<typeof rideRequestSchema>;

export function RideRequestForm({ onSubmit }: { onSubmit: (data: RideRequestFormData) => void }) {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
  } = useForm<RideRequestFormData>({
    resolver: zodResolver(rideRequestSchema),
    defaultValues: {
      vehicleType: 'economy',
    },
  });

  const onFormSubmit = async (data: RideRequestFormData) => {
    await onSubmit(data);
    reset();
  };

  return (
    <form onSubmit={handleSubmit(onFormSubmit)} className="space-y-4">
      <div>
        <label htmlFor="pickup" className="block text-sm font-medium text-gray-700">
          Pickup Location
        </label>
        <input
          id="pickup"
          {...register('pickupAddress')}
          className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500"
          placeholder="Enter pickup address"
        />
        {errors.pickupAddress && (
          <p className="mt-1 text-sm text-red-600">{errors.pickupAddress.message}</p>
        )}
      </div>

      <div>
        <label htmlFor="dropoff" className="block text-sm font-medium text-gray-700">
          Dropoff Location
        </label>
        <input
          id="dropoff"
          {...register('dropoffAddress')}
          className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500"
          placeholder="Enter dropoff address"
        />
        {errors.dropoffAddress && (
          <p className="mt-1 text-sm text-red-600">{errors.dropoffAddress.message}</p>
        )}
      </div>

      <div>
        <label htmlFor="vehicle" className="block text-sm font-medium text-gray-700">
          Vehicle Type
        </label>
        <select
          id="vehicle"
          {...register('vehicleType')}
          className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500"
        >
          <option value="economy">Economy</option>
          <option value="comfort">Comfort</option>
          <option value="premium">Premium</option>
          <option value="xl">XL</option>
        </select>
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        className="w-full rounded-md bg-blue-600 px-4 py-2 text-white font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {isSubmitting ? 'Requesting...' : 'Request Ride'}
      </button>
    </form>
  );
}
```

## Tailwind Patterns

### cn Utility for Conditional Classes

```typescript
// src/lib/utils.ts
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
```

### Responsive Layout Pattern

```tsx
// Mobile-first responsive grid
<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 p-4">
  {items.map((item) => (
    <Card key={item.id} item={item} />
  ))}
</div>
```

### Status Badge Component

```tsx
const statusStyles: Record<string, string> = {
  REQUESTED: 'bg-yellow-100 text-yellow-800',
  ACCEPTED: 'bg-blue-100 text-blue-800',
  IN_PROGRESS: 'bg-indigo-100 text-indigo-800',
  COMPLETED: 'bg-green-100 text-green-800',
  CANCELLED: 'bg-red-100 text-red-800',
};

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={cn(
      'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
      statusStyles[status] ?? 'bg-gray-100 text-gray-800',
    )}>
      {status.replace('_', ' ')}
    </span>
  );
}
```

## Vite Configuration

```typescript
// vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 3000,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://localhost:4000',
        ws: true,
      },
    },
  },
  build: {
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom'],
          query: ['@tanstack/react-query'],
          router: ['react-router-dom'],
        },
      },
    },
  },
});
```
