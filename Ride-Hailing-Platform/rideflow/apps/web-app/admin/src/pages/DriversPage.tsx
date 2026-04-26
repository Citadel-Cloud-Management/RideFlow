import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { format as _format } from 'date-fns';
import {
  EyeIcon,
  CheckCircleIcon,
  XCircleIcon,
  DocumentTextIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { DataTable } from '../components/DataTable';
import { adminService } from '../services/adminService';
import type { Driver } from '../types';
import toast from 'react-hot-toast';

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
  const [selectedDriver, setSelectedDriver] = useState<Driver | null>(null);
  const [showDriverModal, setShowDriverModal] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [showRejectModal, setShowRejectModal] = useState(false);
  const pageSize = 10;
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['drivers', page, searchQuery],
    queryFn: async () => {
      try {
        const response = await adminService.getDrivers({
          page,
          limit: pageSize,
          search: searchQuery,
        });
        return response as unknown as { data: Driver[]; total: number; page: number; limit: number; totalPages: number };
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

  // Approve driver mutation
  const approveMutation = useMutation({
    mutationFn: (driverId: string) => adminService.approveDriver(driverId),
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
      adminService.rejectDriver(driverId, reason),
    onSuccess: () => {
      toast.success('Driver rejected');
      queryClient.invalidateQueries({ queryKey: ['drivers'] });
      setShowRejectModal(false);
      setRejectReason('');
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.message || 'Failed to reject driver');
    },
  });

  // Status update mutation
  const statusMutation = useMutation({
    mutationFn: ({ driverId, status }: { driverId: string; status: 'active' | 'suspended' }) =>
      adminService.updateDriverStatus(driverId, status),
    onSuccess: () => {
      toast.success('Driver status updated');
      queryClient.invalidateQueries({ queryKey: ['drivers'] });
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.message || 'Failed to update status');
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

  const handleViewDriver = async (driver: Driver) => {
    try {
      const fullDriver = await adminService.getDriver(driver.id);
      setSelectedDriver(fullDriver as unknown as Driver);
    } catch {
      setSelectedDriver(driver);
    }
    setShowDriverModal(true);
  };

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
      <button
        onClick={() => handleViewDriver(driver)}
        className="p-1 text-gray-400 hover:text-primary-600"
        title="View"
      >
        <EyeIcon className="h-5 w-5" />
      </button>
      {driver.status === 'pending' && (
        <>
          <button
            onClick={() => handleApprove(driver)}
            className="p-1 text-gray-400 hover:text-green-600"
            title="Approve"
            disabled={approveMutation.isPending}
          >
            <CheckCircleIcon className="h-5 w-5" />
          </button>
          <button
            onClick={() => handleReject(driver)}
            className="p-1 text-gray-400 hover:text-red-600"
            title="Reject"
            disabled={rejectMutation.isPending}
          >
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

      {/* Driver Details Modal */}
      {showDriverModal && selectedDriver && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center p-6 border-b border-gray-100">
              <h2 className="text-xl font-semibold text-gray-900">Driver Details</h2>
              <button
                onClick={() => setShowDriverModal(false)}
                className="p-2 rounded-full hover:bg-gray-100"
              >
                <XMarkIcon className="w-5 h-5 text-gray-500" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              {/* Driver Info */}
              <div className="flex items-center gap-4">
                <div className="relative">
                  <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center">
                    <span className="text-2xl font-bold text-green-600">
                      {selectedDriver.firstName.charAt(0)}{selectedDriver.lastName.charAt(0)}
                    </span>
                  </div>
                  {selectedDriver.isOnline && (
                    <span className="absolute bottom-0 right-0 w-4 h-4 bg-green-500 border-2 border-white rounded-full" />
                  )}
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-gray-900">
                    {selectedDriver.firstName} {selectedDriver.lastName}
                  </h3>
                  <p className="text-gray-500">{selectedDriver.email}</p>
                  <div className="flex items-center gap-2 mt-1">
                    {getStatusBadge(selectedDriver.status)}
                    {selectedDriver.isOnline && (
                      <span className="text-xs text-green-600">Online</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Stats */}
              <div className="grid grid-cols-3 gap-4">
                <div className="p-4 bg-gray-50 rounded-lg text-center">
                  <p className="text-2xl font-bold text-gray-900">{selectedDriver.totalRides}</p>
                  <p className="text-sm text-gray-500">Total Rides</p>
                </div>
                <div className="p-4 bg-gray-50 rounded-lg text-center">
                  <p className="text-2xl font-bold text-gray-900">₦{selectedDriver.totalEarnings.toLocaleString()}</p>
                  <p className="text-sm text-gray-500">Total Earnings</p>
                </div>
                <div className="p-4 bg-gray-50 rounded-lg text-center">
                  <div className="flex items-center justify-center gap-1">
                    <span className="text-yellow-500">★</span>
                    <span className="text-2xl font-bold text-gray-900">{selectedDriver.rating}</span>
                  </div>
                  <p className="text-sm text-gray-500">Rating</p>
                </div>
              </div>

              {/* Vehicle Info */}
              <div className="p-4 bg-gray-50 rounded-lg">
                <h4 className="font-semibold text-gray-900 mb-2">Vehicle Information</h4>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <p><span className="text-gray-500">Make:</span> {selectedDriver.vehicle?.make}</p>
                  <p><span className="text-gray-500">Model:</span> {selectedDriver.vehicle?.model}</p>
                  <p><span className="text-gray-500">Year:</span> {selectedDriver.vehicle?.year}</p>
                  <p><span className="text-gray-500">Color:</span> {selectedDriver.vehicle?.color}</p>
                  <p><span className="text-gray-500">Plate:</span> {selectedDriver.vehicle?.licensePlate}</p>
                  <p><span className="text-gray-500">Type:</span> {selectedDriver.vehicle?.vehicleType || ''}</p>
                </div>
              </div>

              {/* Documents Status */}
              <div className="p-4 bg-gray-50 rounded-lg">
                <h4 className="font-semibold text-gray-900 mb-2">Documents</h4>
                <div className="flex items-center gap-2">
                  {getDocStatusBadge(selectedDriver.documentsStatus)}
                  <span className="text-sm capitalize">{selectedDriver.documentsStatus}</span>
                </div>
              </div>

              {/* Actions */}
              <div className="flex gap-3 pt-4 border-t border-gray-100">
                {selectedDriver.status === 'pending' && (
                  <>
                    <button
                      onClick={() => {
                        handleApprove(selectedDriver);
                        setShowDriverModal(false);
                      }}
                      className="flex-1 py-2 px-4 bg-green-600 text-white rounded-lg hover:bg-green-700"
                    >
                      Approve Driver
                    </button>
                    <button
                      onClick={() => {
                        setShowDriverModal(false);
                        handleReject(selectedDriver);
                      }}
                      className="flex-1 py-2 px-4 bg-red-100 text-red-700 rounded-lg hover:bg-red-200"
                    >
                      Reject Driver
                    </button>
                  </>
                )}
                {selectedDriver.status === 'active' && (
                  <button
                    onClick={() => {
                      statusMutation.mutate({ driverId: selectedDriver.id, status: 'suspended' });
                      setShowDriverModal(false);
                    }}
                    className="flex-1 py-2 px-4 bg-yellow-100 text-yellow-700 rounded-lg hover:bg-yellow-200"
                  >
                    Suspend Driver
                  </button>
                )}
                {selectedDriver.status === 'suspended' && (
                  <button
                    onClick={() => {
                      statusMutation.mutate({ driverId: selectedDriver.id, status: 'active' });
                      setShowDriverModal(false);
                    }}
                    className="flex-1 py-2 px-4 bg-green-100 text-green-700 rounded-lg hover:bg-green-200"
                  >
                    Reactivate Driver
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Reject Modal */}
      {showRejectModal && selectedDriver && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-6">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">Reject Driver</h2>
            <p className="text-gray-600 mb-4">
              Please provide a reason for rejecting {selectedDriver.firstName} {selectedDriver.lastName}.
            </p>
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Enter rejection reason..."
              rows={3}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-transparent"
            />
            <div className="flex gap-3 mt-4">
              <button
                onClick={() => {
                  setShowRejectModal(false);
                  setRejectReason('');
                }}
                className="flex-1 py-2 px-4 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200"
              >
                Cancel
              </button>
              <button
                onClick={submitReject}
                disabled={rejectMutation.isPending}
                className="flex-1 py-2 px-4 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50"
              >
                {rejectMutation.isPending ? 'Rejecting...' : 'Reject Driver'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
