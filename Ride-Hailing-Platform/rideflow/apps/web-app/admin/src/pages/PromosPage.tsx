import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import {
  PencilIcon,
  TrashIcon,
  PlusIcon,
} from '@heroicons/react/24/outline';
import { DataTable } from '../components/DataTable';
import { api } from '../services/api';
import type { Promo, PaginatedResponse } from '../types';

// Mock data for development
const mockPromos: Promo[] = [
  {
    id: 'promo-1',
    code: 'WELCOME50',
    description: '50% off your first ride',
    discountType: 'percentage',
    discountValue: 50,
    maxDiscount: 500,
    validFrom: new Date().toISOString(),
    validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    usageLimit: 1000,
    usedCount: 456,
    isActive: true,
    createdAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: 'promo-2',
    code: 'RIDE200',
    description: '₦200 off rides over ₦1,000',
    discountType: 'fixed',
    discountValue: 200,
    minOrderAmount: 1000,
    validFrom: new Date().toISOString(),
    validUntil: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
    usedCount: 234,
    isActive: true,
    createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: 'promo-3',
    code: 'WEEKEND30',
    description: '30% off weekend rides',
    discountType: 'percentage',
    discountValue: 30,
    maxDiscount: 300,
    validFrom: new Date().toISOString(),
    validUntil: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    usageLimit: 500,
    usedCount: 89,
    isActive: true,
    createdAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: 'promo-4',
    code: 'EXPIRED10',
    description: '10% off all rides',
    discountType: 'percentage',
    discountValue: 10,
    validFrom: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
    validUntil: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
    usedCount: 1200,
    isActive: false,
    createdAt: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString(),
  },
];

export function PromosPage() {
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');
  const pageSize = 10;

  const { data, isLoading } = useQuery({
    queryKey: ['promos', page, searchQuery],
    queryFn: async () => {
      try {
        const response = await api.get<PaginatedResponse<Promo>>('/admin/promos', {
          params: { page, limit: pageSize, search: searchQuery },
        });
        return response.data;
      } catch {
        const filtered = mockPromos.filter(
          (p) =>
            p.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
            p.description.toLowerCase().includes(searchQuery.toLowerCase())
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

  const isExpired = (promo: Promo) => new Date(promo.validUntil) < new Date();

  const columns = [
    {
      key: 'code',
      header: 'Code',
      render: (promo: Promo) => (
        <span className="font-mono font-semibold text-gray-900">{promo.code}</span>
      ),
    },
    {
      key: 'description',
      header: 'Description',
      render: (promo: Promo) => (
        <span className="text-gray-600 max-w-xs truncate">{promo.description}</span>
      ),
    },
    {
      key: 'discount',
      header: 'Discount',
      render: (promo: Promo) => (
        <span className="font-semibold text-green-600">
          {promo.discountType === 'percentage'
            ? `${promo.discountValue}%`
            : `₦${promo.discountValue}`}
        </span>
      ),
    },
    {
      key: 'usage',
      header: 'Usage',
      render: (promo: Promo) => (
        <div className="text-sm">
          <span className="text-gray-900">{promo.usedCount}</span>
          {promo.usageLimit && (
            <span className="text-gray-500"> / {promo.usageLimit}</span>
          )}
        </div>
      ),
    },
    {
      key: 'validity',
      header: 'Valid Until',
      render: (promo: Promo) => (
        <span className={`text-sm ${isExpired(promo) ? 'text-red-500' : 'text-gray-600'}`}>
          {format(new Date(promo.validUntil), 'MMM d, yyyy')}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (promo: Promo) => {
        const expired = isExpired(promo);
        return (
          <span
            className={`px-2 py-1 rounded-full text-xs font-medium ${
              expired
                ? 'bg-red-100 text-red-700'
                : promo.isActive
                ? 'bg-green-100 text-green-700'
                : 'bg-gray-100 text-gray-700'
            }`}
          >
            {expired ? 'Expired' : promo.isActive ? 'Active' : 'Inactive'}
          </span>
        );
      },
    },
  ];

  const actions = (_promo: Promo) => (
    <div className="flex items-center gap-2">
      <button className="p-1 text-gray-400 hover:text-primary-600" title="Edit">
        <PencilIcon className="h-5 w-5" />
      </button>
      <button className="p-1 text-gray-400 hover:text-red-600" title="Delete">
        <TrashIcon className="h-5 w-5" />
      </button>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Promo Codes</h1>
          <p className="text-gray-500 mt-1">Manage discount codes and promotions</p>
        </div>
        <button className="btn-primary flex items-center gap-2">
          <PlusIcon className="h-5 w-5" />
          Create Promo
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="card p-4">
          <p className="text-sm text-gray-500">Total Promos</p>
          <p className="text-2xl font-bold text-gray-900">{mockPromos.length}</p>
        </div>
        <div className="card p-4">
          <p className="text-sm text-gray-500">Active Promos</p>
          <p className="text-2xl font-bold text-green-600">
            {mockPromos.filter((p) => p.isActive && !isExpired(p)).length}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-sm text-gray-500">Total Redemptions</p>
          <p className="text-2xl font-bold text-blue-600">
            {mockPromos.reduce((sum, p) => sum + p.usedCount, 0)}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-sm text-gray-500">Expired</p>
          <p className="text-2xl font-bold text-red-600">
            {mockPromos.filter((p) => isExpired(p)).length}
          </p>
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
        searchPlaceholder="Search promo codes..."
        isLoading={isLoading}
        emptyMessage="No promo codes found"
        actions={actions}
      />
    </div>
  );
}
