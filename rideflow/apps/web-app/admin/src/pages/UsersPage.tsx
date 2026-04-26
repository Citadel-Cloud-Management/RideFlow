import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import {
  EyeIcon,
  NoSymbolIcon,
  CheckCircleIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { DataTable } from '../components/DataTable';
import { adminService } from '../services/adminService';
import type { User, PaginatedResponse } from '../types';
import toast from 'react-hot-toast';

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
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [showUserModal, setShowUserModal] = useState(false);
  const pageSize = 10;
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['users', page, searchQuery],
    queryFn: async () => {
      try {
        const response = await adminService.getUsers({
          page,
          limit: pageSize,
          search: searchQuery,
        });
        return response;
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

  // Status update mutation
  const statusMutation = useMutation({
    mutationFn: ({ userId, status }: { userId: string; status: 'active' | 'suspended' | 'banned' }) =>
      adminService.updateUserStatus(userId, status),
    onSuccess: () => {
      toast.success('User status updated successfully');
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.message || 'Failed to update user status');
    },
  });

  const handleStatusChange = (user: User, newStatus: 'active' | 'suspended' | 'banned') => {
    if (window.confirm(`Are you sure you want to ${newStatus === 'active' ? 'activate' : newStatus} this user?`)) {
      statusMutation.mutate({ userId: user.id, status: newStatus });
    }
  };

  const handleViewUser = async (user: User) => {
    try {
      const fullUser = await adminService.getUser(user.id);
      setSelectedUser(fullUser);
      setShowUserModal(true);
    } catch {
      setSelectedUser(user);
      setShowUserModal(true);
    }
  };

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
      <button
        onClick={() => handleViewUser(user)}
        className="p-1 text-gray-400 hover:text-primary-600"
        title="View"
      >
        <EyeIcon className="h-5 w-5" />
      </button>
      {user.status === 'active' ? (
        <button
          onClick={() => handleStatusChange(user, 'suspended')}
          className="p-1 text-gray-400 hover:text-red-600"
          title="Suspend"
          disabled={statusMutation.isPending}
        >
          <NoSymbolIcon className="h-5 w-5" />
        </button>
      ) : (
        <button
          onClick={() => handleStatusChange(user, 'active')}
          className="p-1 text-gray-400 hover:text-green-600"
          title="Activate"
          disabled={statusMutation.isPending}
        >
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

      {/* User Details Modal */}
      {showUserModal && selectedUser && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-xl max-w-lg w-full max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center p-6 border-b border-gray-100">
              <h2 className="text-xl font-semibold text-gray-900">User Details</h2>
              <button
                onClick={() => setShowUserModal(false)}
                className="p-2 rounded-full hover:bg-gray-100"
              >
                <XMarkIcon className="w-5 h-5 text-gray-500" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              {/* User Info */}
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-full bg-primary-100 flex items-center justify-center">
                  <span className="text-2xl font-bold text-primary-600">
                    {selectedUser.firstName.charAt(0)}{selectedUser.lastName.charAt(0)}
                  </span>
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-gray-900">
                    {selectedUser.firstName} {selectedUser.lastName}
                  </h3>
                  <p className="text-gray-500">{selectedUser.email}</p>
                  {getStatusBadge(selectedUser.status)}
                </div>
              </div>

              {/* Details Grid */}
              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 bg-gray-50 rounded-lg">
                  <p className="text-sm text-gray-500">Phone</p>
                  <p className="font-medium text-gray-900">{selectedUser.phone}</p>
                </div>
                <div className="p-4 bg-gray-50 rounded-lg">
                  <p className="text-sm text-gray-500">Rating</p>
                  <div className="flex items-center gap-1">
                    <span className="text-yellow-500">★</span>
                    <span className="font-medium text-gray-900">{selectedUser.rating}</span>
                  </div>
                </div>
                <div className="p-4 bg-gray-50 rounded-lg">
                  <p className="text-sm text-gray-500">Total Rides</p>
                  <p className="font-medium text-gray-900">{selectedUser.totalRides}</p>
                </div>
                <div className="p-4 bg-gray-50 rounded-lg">
                  <p className="text-sm text-gray-500">Joined</p>
                  <p className="font-medium text-gray-900">
                    {format(new Date(selectedUser.createdAt), 'MMM d, yyyy')}
                  </p>
                </div>
              </div>

              {/* Actions */}
              <div className="flex gap-3 pt-4 border-t border-gray-100">
                {selectedUser.status === 'active' ? (
                  <>
                    <button
                      onClick={() => {
                        handleStatusChange(selectedUser, 'suspended');
                        setShowUserModal(false);
                      }}
                      className="flex-1 py-2 px-4 bg-yellow-100 text-yellow-700 rounded-lg hover:bg-yellow-200"
                    >
                      Suspend User
                    </button>
                    <button
                      onClick={() => {
                        handleStatusChange(selectedUser, 'banned');
                        setShowUserModal(false);
                      }}
                      className="flex-1 py-2 px-4 bg-red-100 text-red-700 rounded-lg hover:bg-red-200"
                    >
                      Ban User
                    </button>
                  </>
                ) : (
                  <button
                    onClick={() => {
                      handleStatusChange(selectedUser, 'active');
                      setShowUserModal(false);
                    }}
                    className="flex-1 py-2 px-4 bg-green-100 text-green-700 rounded-lg hover:bg-green-200"
                  >
                    Activate User
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
