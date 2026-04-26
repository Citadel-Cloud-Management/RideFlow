import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import {
  EyeIcon,
  CheckCircleIcon,
  XCircleIcon,
  DocumentTextIcon,
} from '@heroicons/react/24/outline';
import { DataTable } from '../components/DataTable';
import { api } from '../services/api';
import type { Driver, PaginatedResponse } from '../types';

// Mock data for development
const mockDrivers: Driver[] = Array.from({ length: 50 }, (_, i) => ({
  id: `driver-${i + 1}`,
  firstName: ['James', 'Michael', 'David', 'Robert', 'William'][i % 5],
  lastName: ['Williams', 'Jones', 'Garcia', 'Miller', 'Davis'][i % 5],
  email: `driver${i + 1}@example.com`,
  phone: `+234${Math.floor(7000000000 + Math.random() * 2999999999)}`,
  rating: Number((4.2 + Math.random() * 0.8).toFixed(2)),
  totalRides: Math.floor(Math.random() * 500),
  totalEarnings: Math.floor(Math.random() * 500000),
  status: ['active', 'active', 'pending', 'suspended', 'rejected'][i % 5] as Driver['status'],
  isOnline: Math.random() > 0.5,
  documentsStatus: ['approved', 'approved', 'pending', 'rejected', 'incomplete'][i % 5] as Driver['documentsStatus'],
  vehicle: {
    make: ['Toyota', 'Honda', 'Hyundai', 'Kia', 'Nissan'][i % 5],
    model: ['Camry', 'Civic', 'Elantra', 'Optima', 'Altima'][i % 5],
    year: 2018 + Math.floor(Math.random() * 6),
    color: ['Black', 'White', 'Silver', 'Blue', 'Red'][i % 5],
    licensePlate: `ABC-${100 + i}-XY`,
    vehicleType: ['economy', 'comfort', 'premium'][i % 3],
  },
  createdAt: new Date(Date.now() - Math.random() * 365 * 24 * 60 * 60 * 1000).toISOString(),
}));

export function DriversPage() {
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');
  const pageSize = 10;

  const { data, isLoading } = useQuery({
    queryKey: ['drivers', page, searchQuery],
    queryFn: async () => {
      try {
        const response = await api.get<PaginatedResponse<Driver>>('/admin/drivers', {
          params: { page, limit: pageSize, search: searchQuery },
        });
        return response.data;
      } catch {
        const filtered = mockDrivers.filter(
          (d) =>
            d.firstName.toLowerCase().includes(searchQuery.toLowerCase()) ||
            d.lastName.toLowerCase().includes(searchQuery.toLowerCase()) ||
            d.email.toLowerCase().includes(searchQuery.toLowerCase())
        );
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

  const getStatusBadge = (status: Driver['status']) => {
    const styles = {
      active: 'bg-green-100 text-green-700',
      pending: 'bg-yellow-100 text-yellow-700',
      suspended: 'bg-orange-100 text-orange-700',
      rejected: 'bg-red-100 text-red-700',
    };
    return (
      <span className={`px-2 py-1 rounded-full text-xs font-medium ${styles[status]}`}>
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </span>
    );
  };

  const getDocStatusBadge = (status: Driver['documentsStatus']) => {
    const config = {
      approved: { color: 'text-green-600', icon: CheckCircleIcon },
      pending: { color: 'text-yellow-600', icon: DocumentTextIcon },
      rejected: { color: 'text-red-600', icon: XCircleIcon },
      incomplete: { color: 'text-gray-400', icon: DocumentTextIcon },
    };
    const { color, icon: Icon } = config[status];
    return <Icon className={`h-5 w-5 ${color}`} />;
  };

  const columns = [
    {
      key: 'driver',
      header: 'Driver',
      render: (driver: Driver) => (
        <div className="flex items-center gap-3">
          <div className="relative">
            <div className="w-10 h-10 rounded-full bg-green-100 flex items-center justify-center">
              <span className="text-green-600 font-medium">
                {driver.firstName.charAt(0)}
                {driver.lastName.charAt(0)}
              </span>
            </div>
            {driver.isOnline && (
              <span className="absolute bottom-0 right-0 w-3 h-3 bg-green-500 border-2 border-white rounded-full"></span>
            )}
          </div>
          <div>
            <p className="font-medium text-gray-900">
              {driver.firstName} {driver.lastName}
            </p>
            <p className="text-sm text-gray-500">{driver.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'vehicle',
      header: 'Vehicle',
      render: (driver: Driver) => (
        <div>
          <p className="text-gray-900">
            {driver.vehicle?.year} {driver.vehicle?.make} {driver.vehicle?.model}
          </p>
          <p className="text-sm text-gray-500">{driver.vehicle?.licensePlate}</p>
        </div>
      ),
    },
    {
      key: 'rating',
      header: 'Rating',
      render: (driver: Driver) => (
        <div className="flex items-center gap-1">
          <span className="text-yellow-500">★</span>
          <span className="text-gray-900">{driver.rating}</span>
        </div>
      ),
    },
    {
      key: 'rides',
      header: 'Rides',
      render: (driver: Driver) => <span className="text-gray-600">{driver.totalRides}</span>,
    },
    {
      key: 'earnings',
      header: 'Earnings',
      render: (driver: Driver) => (
        <span className="text-gray-900 font-medium">
          ₦{driver.totalEarnings.toLocaleString()}
        </span>
      ),
    },
    {
      key: 'docs',
      header: 'Docs',
      render: (driver: Driver) => getDocStatusBadge(driver.documentsStatus),
    },
    {
      key: 'status',
      header: 'Status',
      render: (driver: Driver) => getStatusBadge(driver.status),
    },
  ];

  const actions = (driver: Driver) => (
    <div className="flex items-center gap-2">
      <button className="p-1 text-gray-400 hover:text-primary-600" title="View">
        <EyeIcon className="h-5 w-5" />
      </button>
      {driver.status === 'pending' && (
        <>
          <button className="p-1 text-gray-400 hover:text-green-600" title="Approve">
            <CheckCircleIcon className="h-5 w-5" />
          </button>
          <button className="p-1 text-gray-400 hover:text-red-600" title="Reject">
            <XCircleIcon className="h-5 w-5" />
          </button>
        </>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Drivers</h1>
          <p className="text-gray-500 mt-1">Manage all registered drivers</p>
        </div>
        <div className="flex gap-2">
          <button className="btn-secondary">Export Data</button>
          <button className="btn-primary">Add Driver</button>
        </div>
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="card p-4">
          <p className="text-sm text-gray-500">Total Drivers</p>
          <p className="text-2xl font-bold text-gray-900">{data?.total || 0}</p>
        </div>
        <div className="card p-4">
          <p className="text-sm text-gray-500">Online Now</p>
          <p className="text-2xl font-bold text-green-600">
            {data?.data?.filter((d) => d.isOnline).length || 0}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-sm text-gray-500">Pending Verification</p>
          <p className="text-2xl font-bold text-yellow-600">
            {mockDrivers.filter((d) => d.status === 'pending').length}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-sm text-gray-500">Avg. Rating</p>
          <p className="text-2xl font-bold text-gray-900">4.75</p>
        </div>
      </div>

      <DataTable
        data={data?.data || []}
        columns={columns}
        totalItems={data?.total || 0}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        onSearch={setSearchQuery}
        searchPlaceholder="Search drivers..."
        isLoading={isLoading}
        emptyMessage="No drivers found"
        actions={actions}
      />
    </div>
  );
}
