import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import {
  EyeIcon,
  NoSymbolIcon,
  CheckCircleIcon,
} from '@heroicons/react/24/outline';
import { DataTable } from '../components/DataTable';
import { api } from '../services/api';
import type { User, PaginatedResponse } from '../types';

// Mock data for development
const mockUsers: User[] = Array.from({ length: 50 }, (_, i) => ({
  id: `user-${i + 1}`,
  firstName: ['John', 'Jane', 'Mike', 'Sarah', 'Tom'][i % 5],
  lastName: ['Doe', 'Smith', 'Johnson', 'Wilson', 'Brown'][i % 5],
  email: `user${i + 1}@example.com`,
  phone: `+234${Math.floor(7000000000 + Math.random() * 2999999999)}`,
  rating: Number((4 + Math.random()).toFixed(2)),
  totalRides: Math.floor(Math.random() * 100),
  status: ['active', 'active', 'active', 'suspended', 'banned'][i % 5] as User['status'],
  createdAt: new Date(Date.now() - Math.random() * 365 * 24 * 60 * 60 * 1000).toISOString(),
}));

export function UsersPage() {
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');
  const pageSize = 10;

  const { data, isLoading } = useQuery({
    queryKey: ['users', page, searchQuery],
    queryFn: async () => {
      try {
        const response = await api.get<PaginatedResponse<User>>('/admin/users', {
          params: { page, limit: pageSize, search: searchQuery },
        });
        return response.data;
      } catch {
        // Return mock data
        const filtered = mockUsers.filter(
          (u) =>
            u.firstName.toLowerCase().includes(searchQuery.toLowerCase()) ||
            u.lastName.toLowerCase().includes(searchQuery.toLowerCase()) ||
            u.email.toLowerCase().includes(searchQuery.toLowerCase())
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

  const getStatusBadge = (status: User['status']) => {
    const styles = {
      active: 'bg-green-100 text-green-700',
      suspended: 'bg-yellow-100 text-yellow-700',
      banned: 'bg-red-100 text-red-700',
    };
    return (
      <span className={`px-2 py-1 rounded-full text-xs font-medium ${styles[status]}`}>
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </span>
    );
  };

  const columns = [
    {
      key: 'user',
      header: 'User',
      render: (user: User) => (
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-primary-100 flex items-center justify-center">
            <span className="text-primary-600 font-medium">
              {user.firstName.charAt(0)}
              {user.lastName.charAt(0)}
            </span>
          </div>
          <div>
            <p className="font-medium text-gray-900">
              {user.firstName} {user.lastName}
            </p>
            <p className="text-sm text-gray-500">{user.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'phone',
      header: 'Phone',
      render: (user: User) => <span className="text-gray-600">{user.phone}</span>,
    },
    {
      key: 'rating',
      header: 'Rating',
      render: (user: User) => (
        <div className="flex items-center gap-1">
          <span className="text-yellow-500">★</span>
          <span className="text-gray-900">{user.rating}</span>
        </div>
      ),
    },
    {
      key: 'totalRides',
      header: 'Rides',
      render: (user: User) => <span className="text-gray-600">{user.totalRides}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (user: User) => getStatusBadge(user.status),
    },
    {
      key: 'createdAt',
      header: 'Joined',
      render: (user: User) => (
        <span className="text-gray-500">{format(new Date(user.createdAt), 'MMM d, yyyy')}</span>
      ),
    },
  ];

  const actions = (user: User) => (
    <div className="flex items-center gap-2">
      <button className="p-1 text-gray-400 hover:text-primary-600" title="View">
        <EyeIcon className="h-5 w-5" />
      </button>
      {user.status === 'active' ? (
        <button className="p-1 text-gray-400 hover:text-red-600" title="Suspend">
          <NoSymbolIcon className="h-5 w-5" />
        </button>
      ) : (
        <button className="p-1 text-gray-400 hover:text-green-600" title="Activate">
          <CheckCircleIcon className="h-5 w-5" />
        </button>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Users</h1>
          <p className="text-gray-500 mt-1">Manage all registered riders</p>
        </div>
        <button className="btn-primary">Export Data</button>
      </div>

      <DataTable
        data={data?.data || []}
        columns={columns}
        totalItems={data?.total || 0}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        onSearch={setSearchQuery}
        searchPlaceholder="Search users..."
        isLoading={isLoading}
        emptyMessage="No users found"
        actions={actions}
      />
    </div>
  );
}
