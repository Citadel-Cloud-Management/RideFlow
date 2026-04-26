import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { EyeIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import { DataTable } from '../components/DataTable';
import { api } from '../services/api';
import type { Payment, PaginatedResponse } from '../types';

// Mock data for development
const mockPayments: Payment[] = Array.from({ length: 50 }, (_, i) => ({
  id: `pay-${i + 1}`,
  type: ['ride', 'ride', 'withdrawal', 'refund', 'subscription'][i % 5] as Payment['type'],
  amount: Math.floor(500 + Math.random() * 10000),
  status: ['completed', 'completed', 'completed', 'pending', 'failed'][i % 5] as Payment['status'],
  paymentMethod: ['card', 'bank_transfer', 'wallet', 'card', 'card'][i % 5],
  userId: i % 2 === 0 ? `user-${i}` : undefined,
  driverId: i % 2 === 1 ? `driver-${i}` : undefined,
  rideId: i % 5 < 2 ? `ride-${i}` : undefined,
  createdAt: new Date(Date.now() - Math.random() * 30 * 24 * 60 * 60 * 1000).toISOString(),
}));

export function PaymentsPage() {
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const pageSize = 10;

  const { data, isLoading } = useQuery({
    queryKey: ['payments', page, searchQuery, typeFilter],
    queryFn: async () => {
      try {
        const response = await api.get<PaginatedResponse<Payment>>('/admin/payments', {
          params: { page, limit: pageSize, search: searchQuery, type: typeFilter },
        });
        return response.data;
      } catch {
        let filtered = mockPayments;
        if (typeFilter !== 'all') {
          filtered = filtered.filter((p) => p.type === typeFilter);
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

  const getTypeBadge = (type: Payment['type']) => {
    const styles = {
      ride: 'bg-blue-100 text-blue-700',
      withdrawal: 'bg-purple-100 text-purple-700',
      refund: 'bg-orange-100 text-orange-700',
      subscription: 'bg-green-100 text-green-700',
    };
    return (
      <span className={`px-2 py-1 rounded-full text-xs font-medium capitalize ${styles[type]}`}>
        {type}
      </span>
    );
  };

  const getStatusBadge = (status: Payment['status']) => {
    const styles = {
      completed: 'bg-green-100 text-green-700',
      pending: 'bg-yellow-100 text-yellow-700',
      failed: 'bg-red-100 text-red-700',
      refunded: 'bg-gray-100 text-gray-700',
    };
    return (
      <span className={`px-2 py-1 rounded-full text-xs font-medium capitalize ${styles[status]}`}>
        {status}
      </span>
    );
  };

  const columns = [
    {
      key: 'id',
      header: 'Transaction ID',
      render: (payment: Payment) => (
        <span className="font-mono text-sm text-gray-600">#{payment.id.slice(-8)}</span>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      render: (payment: Payment) => getTypeBadge(payment.type),
    },
    {
      key: 'amount',
      header: 'Amount',
      render: (payment: Payment) => (
        <span className={`font-semibold ${payment.type === 'withdrawal' || payment.type === 'refund' ? 'text-red-600' : 'text-green-600'}`}>
          {payment.type === 'withdrawal' || payment.type === 'refund' ? '-' : '+'}₦{payment.amount.toLocaleString()}
        </span>
      ),
    },
    {
      key: 'paymentMethod',
      header: 'Method',
      render: (payment: Payment) => (
        <span className="text-gray-600 capitalize">{payment.paymentMethod.replace('_', ' ')}</span>
      ),
    },
    {
      key: 'user',
      header: 'User/Driver',
      render: (payment: Payment) => (
        <span className="text-gray-600">
          {payment.userId ? `User #${payment.userId.slice(-4)}` : payment.driverId ? `Driver #${payment.driverId.slice(-4)}` : '-'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (payment: Payment) => getStatusBadge(payment.status),
    },
    {
      key: 'createdAt',
      header: 'Date',
      render: (payment: Payment) => (
        <span className="text-gray-500 text-sm">
          {format(new Date(payment.createdAt), 'MMM d, yyyy HH:mm')}
        </span>
      ),
    },
  ];

  const actions = (payment: Payment) => (
    <div className="flex items-center gap-2">
      <button className="p-1 text-gray-400 hover:text-primary-600" title="View">
        <EyeIcon className="h-5 w-5" />
      </button>
      {payment.status === 'failed' && (
        <button className="p-1 text-gray-400 hover:text-green-600" title="Retry">
          <ArrowPathIcon className="h-5 w-5" />
        </button>
      )}
    </div>
  );

  // Calculate totals
  const totals = mockPayments.reduce(
    (acc, p) => {
      if (p.status === 'completed') {
        if (p.type === 'ride' || p.type === 'subscription') {
          acc.revenue += p.amount;
        } else if (p.type === 'withdrawal') {
          acc.payouts += p.amount;
        } else if (p.type === 'refund') {
          acc.refunds += p.amount;
        }
      }
      return acc;
    },
    { revenue: 0, payouts: 0, refunds: 0 }
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Payments</h1>
          <p className="text-gray-500 mt-1">View all payment transactions</p>
        </div>
        <button className="btn-primary">Export Report</button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="card p-4">
          <p className="text-sm text-gray-500">Total Revenue</p>
          <p className="text-2xl font-bold text-green-600">₦{totals.revenue.toLocaleString()}</p>
        </div>
        <div className="card p-4">
          <p className="text-sm text-gray-500">Driver Payouts</p>
          <p className="text-2xl font-bold text-purple-600">₦{totals.payouts.toLocaleString()}</p>
        </div>
        <div className="card p-4">
          <p className="text-sm text-gray-500">Refunds</p>
          <p className="text-2xl font-bold text-orange-600">₦{totals.refunds.toLocaleString()}</p>
        </div>
        <div className="card p-4">
          <p className="text-sm text-gray-500">Net Revenue</p>
          <p className="text-2xl font-bold text-gray-900">
            ₦{(totals.revenue - totals.payouts - totals.refunds).toLocaleString()}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex gap-2">
        {['all', 'ride', 'withdrawal', 'refund', 'subscription'].map((type) => (
          <button
            key={type}
            onClick={() => setTypeFilter(type)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors capitalize ${
              typeFilter === type
                ? 'bg-primary-600 text-white'
                : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
            }`}
          >
            {type === 'all' ? 'All' : type}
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
        searchPlaceholder="Search transactions..."
        isLoading={isLoading}
        emptyMessage="No payments found"
        actions={actions}
      />
    </div>
  );
}
