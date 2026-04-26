import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { EyeIcon, MapPinIcon } from '@heroicons/react/24/outline';
import { DataTable } from '../components/DataTable';
import { api } from '../services/api';
import type { Ride, PaginatedResponse } from '../types';

// Mock data for development
const mockRides: Ride[] = Array.from({ length: 50 }, (_, i) => ({
  id: `ride-${i + 1}`,
  status: ['completed', 'completed', 'completed', 'cancelled', 'in_progress'][i % 5] as Ride['status'],
  pickup: {
    address: ['123 Main St, Ikeja', '456 Marina Rd, VI', '789 Lekki Phase 1', '321 Surulere', '654 Yaba'][i % 5],
    lat: 6.5244 + Math.random() * 0.1,
    lng: 3.3792 + Math.random() * 0.1,
  },
  dropoff: {
    address: ['Airport Terminal 1', 'Shoprite Ikeja', 'Computer Village', 'Oshodi Station', 'UNILAG Gate'][i % 5],
    lat: 6.5244 + Math.random() * 0.1,
    lng: 3.3792 + Math.random() * 0.1,
  },
  fare: Math.floor(1000 + Math.random() * 5000),
  distance: Number((2 + Math.random() * 20).toFixed(1)),
  duration: Math.floor(10 + Math.random() * 50),
  vehicleType: ['economy', 'comfort', 'premium'][i % 3],
  paymentMethod: ['card', 'cash', 'wallet'][i % 3],
  createdAt: new Date(Date.now() - Math.random() * 7 * 24 * 60 * 60 * 1000).toISOString(),
  completedAt: new Date(Date.now() - Math.random() * 7 * 24 * 60 * 60 * 1000).toISOString(),
}));

export function RidesPage() {
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const pageSize = 10;

  const { data, isLoading } = useQuery({
    queryKey: ['rides', page, searchQuery, statusFilter],
    queryFn: async () => {
      try {
        const response = await api.get<PaginatedResponse<Ride>>('/admin/rides', {
          params: { page, limit: pageSize, search: searchQuery, status: statusFilter },
        });
        return response.data;
      } catch {
        let filtered = mockRides;
        if (statusFilter !== 'all') {
          filtered = filtered.filter((r) => r.status === statusFilter);
        }
        if (searchQuery) {
          filtered = filtered.filter(
            (r) =>
              r.pickup.address.toLowerCase().includes(searchQuery.toLowerCase()) ||
              r.dropoff.address.toLowerCase().includes(searchQuery.toLowerCase())
          );
        }
        const start = (page - 1) * pageSize;
        return {
          data: filtered.slice(start, start + pageSize),
          total: filtered.length,
          page,
          limit: pageSize,
          totalPages: Math.ceil(filtered.length / pageSize),
        };
      }
    },
  });

  const getStatusBadge = (status: Ride['status']) => {
    const styles = {
      pending: 'bg-gray-100 text-gray-700',
      accepted: 'bg-blue-100 text-blue-700',
      arriving: 'bg-blue-100 text-blue-700',
      arrived: 'bg-indigo-100 text-indigo-700',
      in_progress: 'bg-yellow-100 text-yellow-700',
      completed: 'bg-green-100 text-green-700',
      cancelled: 'bg-red-100 text-red-700',
    };
    const labels: Record<string, string> = {
      pending: 'Pending',
      accepted: 'Accepted',
      arriving: 'Arriving',
      arrived: 'Arrived',
      in_progress: 'In Progress',
      completed: 'Completed',
      cancelled: 'Cancelled',
    };
    return (
      <span className={`px-2 py-1 rounded-full text-xs font-medium ${styles[status]}`}>
        {labels[status]}
      </span>
    );
  };

  const columns = [
    {
      key: 'id',
      header: 'Ride ID',
      render: (ride: Ride) => (
        <span className="font-mono text-sm text-gray-600">#{ride.id.slice(-8)}</span>
      ),
    },
    {
      key: 'route',
      header: 'Route',
      render: (ride: Ride) => (
        <div className="max-w-xs">
          <div className="flex items-start gap-2">
            <div className="mt-1">
              <div className="w-2 h-2 rounded-full bg-green-500"></div>
              <div className="w-0.5 h-4 bg-gray-300 ml-0.75 my-0.5"></div>
              <div className="w-2 h-2 rounded-full bg-red-500"></div>
            </div>
            <div>
              <p className="text-sm text-gray-900 truncate">{ride.pickup.address}</p>
              <p className="text-sm text-gray-500 truncate mt-1">{ride.dropoff.address}</p>
            </div>
          </div>
        </div>
      ),
    },
    {
      key: 'fare',
      header: 'Fare',
      render: (ride: Ride) => (
        <span className="font-semibold text-gray-900">₦{ride.fare.toLocaleString()}</span>
      ),
    },
    {
      key: 'distance',
      header: 'Distance',
      render: (ride: Ride) => <span className="text-gray-600">{ride.distance} km</span>,
    },
    {
      key: 'vehicleType',
      header: 'Type',
      render: (ride: Ride) => (
        <span className="capitalize text-gray-600">{ride.vehicleType}</span>
      ),
    },
    {
      key: 'payment',
      header: 'Payment',
      render: (ride: Ride) => (
        <span className="capitalize text-gray-600">{ride.paymentMethod}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (ride: Ride) => getStatusBadge(ride.status),
    },
    {
      key: 'createdAt',
      header: 'Date',
      render: (ride: Ride) => (
        <span className="text-gray-500 text-sm">
          {format(new Date(ride.createdAt), 'MMM d, HH:mm')}
        </span>
      ),
    },
  ];

  const actions = (_ride: Ride) => (
    <div className="flex items-center gap-2">
      <button className="p-1 text-gray-400 hover:text-primary-600" title="View Details">
        <EyeIcon className="h-5 w-5" />
      </button>
      <button className="p-1 text-gray-400 hover:text-primary-600" title="View on Map">
        <MapPinIcon className="h-5 w-5" />
      </button>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Rides</h1>
          <p className="text-gray-500 mt-1">View and manage all ride transactions</p>
        </div>
        <button className="btn-primary">Export Data</button>
      </div>

      {/* Filters */}
      <div className="flex gap-2">
        {['all', 'in_progress', 'completed', 'cancelled'].map((status) => (
          <button
            key={status}
            onClick={() => setStatusFilter(status)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              statusFilter === status
                ? 'bg-primary-600 text-white'
                : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
            }`}
          >
            {status === 'all' ? 'All' : status.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
          </button>
        ))}
      </div>

      <DataTable
        data={data?.data || []}
        columns={columns}
        totalItems={data?.total || 0}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        onSearch={setSearchQuery}
        searchPlaceholder="Search by location..."
        isLoading={isLoading}
        emptyMessage="No rides found"
        actions={actions}
      />
    </div>
  );
}
