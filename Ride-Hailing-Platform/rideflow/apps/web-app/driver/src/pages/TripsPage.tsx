import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import {
  MapPinIcon,
  ClockIcon,
  CurrencyDollarIcon,
  StarIcon,
  FunnelIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ArrowDownTrayIcon,
  MagnifyingGlassIcon,
} from '@heroicons/react/24/outline';
import { useAuthStore } from '../store/authStore';
import { api } from '../services/api';
import toast from 'react-hot-toast';

interface Trip {
  id: string;
  status: 'completed' | 'cancelled' | 'in_progress';
  pickup: {
    address: string;
    lat: number;
    lng: number;
  };
  dropoff: {
    address: string;
    lat: number;
    lng: number;
  };
  fare: number;
  distance: number;
  duration: number;
  riderName: string;
  riderRating: number;
  driverEarnings: number;
  tip?: number;
  rating?: number;
  feedback?: string;
  createdAt: string;
  completedAt?: string;
}

type TripFilter = 'all' | 'completed' | 'cancelled';
type SortOrder = 'newest' | 'oldest' | 'highest_earning' | 'lowest_earning';

// Mock data for development
const mockTrips: Trip[] = Array.from({ length: 30 }, (_, i) => ({
  id: `trip-${i + 1}`,
  status: i % 10 === 0 ? 'cancelled' : 'completed',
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
  fare: Math.floor(1500 + Math.random() * 5000),
  distance: Number((2 + Math.random() * 20).toFixed(1)),
  duration: Math.floor(15 + Math.random() * 45),
  riderName: ['John D.', 'Sarah M.', 'Mike O.', 'Ada C.', 'Chidi N.'][i % 5],
  riderRating: Number((4 + Math.random()).toFixed(1)),
  driverEarnings: Math.floor(1200 + Math.random() * 4000),
  tip: i % 3 === 0 ? Math.floor(200 + Math.random() * 500) : undefined,
  rating: i % 10 === 0 ? undefined : Number((4 + Math.random()).toFixed(1)),
  feedback: i % 5 === 0 ? 'Great driver, very professional!' : undefined,
  createdAt: new Date(Date.now() - i * 4 * 60 * 60 * 1000).toISOString(),
  completedAt: i % 10 === 0 ? undefined : new Date(Date.now() - i * 4 * 60 * 60 * 1000 + 30 * 60 * 1000).toISOString(),
}));

export default function TripsPage() {
  const { driver } = useAuthStore();
  const [filter, setFilter] = useState<TripFilter>('all');
  const [sortOrder, setSortOrder] = useState<SortOrder>('newest');
  const [expandedTrip, setExpandedTrip] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');
  const [isExporting, setIsExporting] = useState(false);
  const pageSize = 10;

  const { data, isLoading } = useQuery({
    queryKey: ['driver-trips', filter, sortOrder, page],
    queryFn: async () => {
      try {
        const response = await api.get('/drivers/trips', {
          params: { filter, sort: sortOrder, page, limit: pageSize },
        });
        return response.data.data as { trips: Trip[]; total: number };
      } catch {
        let filtered = [...mockTrips];

        // Apply filter
        if (filter !== 'all') {
          filtered = filtered.filter((t) => t.status === filter);
        }

        // Apply sort
        if (sortOrder === 'newest') {
          filtered.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        } else if (sortOrder === 'oldest') {
          filtered.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        } else if (sortOrder === 'highest_earning') {
          filtered.sort((a, b) => b.driverEarnings - a.driverEarnings);
        } else if (sortOrder === 'lowest_earning') {
          filtered.sort((a, b) => a.driverEarnings - b.driverEarnings);
        }

        const start = (page - 1) * pageSize;
        return {
          trips: filtered.slice(start, start + pageSize),
          total: filtered.length,
        };
      }
    },
  });

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency: 'NGN',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  };

  const getStatusBadge = (status: Trip['status']) => {
    const styles = {
      completed: 'bg-green-100 text-green-700',
      cancelled: 'bg-red-100 text-red-700',
      in_progress: 'bg-yellow-100 text-yellow-700',
    };
    const labels = {
      completed: 'Completed',
      cancelled: 'Cancelled',
      in_progress: 'In Progress',
    };
    return (
      <span className={`px-2 py-1 rounded-full text-xs font-medium ${styles[status]}`}>
        {labels[status]}
      </span>
    );
  };

  const totalPages = Math.ceil((data?.total || 0) / pageSize);

  // Filter trips by search query
  const filteredTrips = data?.trips?.filter((trip) => {
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    return (
      trip.pickup.address.toLowerCase().includes(query) ||
      trip.dropoff.address.toLowerCase().includes(query) ||
      trip.riderName.toLowerCase().includes(query) ||
      trip.id.toLowerCase().includes(query)
    );
  });

  // Export trips to CSV
  const handleExport = async () => {
    setIsExporting(true);
    try {
      // Try API export first
      try {
        const response = await api.get('/drivers/trips/export', {
          params: { filter, format: 'csv' },
          responseType: 'blob',
        });
        const url = window.URL.createObjectURL(new Blob([response.data]));
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', `trips-${format(new Date(), 'yyyy-MM-dd')}.csv`);
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(url);
        toast.success('Trips exported successfully');
      } catch {
        // Fallback: Generate CSV from current data
        const trips = mockTrips;
        const headers = ['ID', 'Date', 'Status', 'Pickup', 'Dropoff', 'Rider', 'Fare', 'Earnings', 'Tip', 'Rating'];
        const rows = trips.map((trip) => [
          trip.id,
          format(new Date(trip.createdAt), 'yyyy-MM-dd HH:mm'),
          trip.status,
          `"${trip.pickup.address}"`,
          `"${trip.dropoff.address}"`,
          trip.riderName,
          trip.fare,
          trip.driverEarnings,
          trip.tip || 0,
          trip.rating || 'N/A',
        ]);

        const csvContent = [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', `trips-${format(new Date(), 'yyyy-MM-dd')}.csv`);
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(url);
        toast.success('Trips exported successfully');
      }
    } catch (error) {
      toast.error('Failed to export trips');
    } finally {
      setIsExporting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Trip History</h1>
          <p className="text-gray-500 mt-1">View all your past trips and earnings</p>
        </div>
        <button
          onClick={handleExport}
          disabled={isExporting}
          className="inline-flex items-center px-4 py-2 bg-white border border-gray-200 text-gray-700 font-medium rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50"
        >
          <ArrowDownTrayIcon className="h-5 w-5 mr-2" />
          {isExporting ? 'Exporting...' : 'Export CSV'}
        </button>
      </div>

      {/* Search */}
      <div className="relative">
        <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
        <input
          type="text"
          placeholder="Search trips by location, rider name, or trip ID..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
        />
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-4">
        <div className="flex items-center gap-2">
          <FunnelIcon className="h-5 w-5 text-gray-400" />
          <div className="flex gap-2">
            {(['all', 'completed', 'cancelled'] as TripFilter[]).map((f) => (
              <button
                key={f}
                onClick={() => {
                  setFilter(f);
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors capitalize ${
                  filter === f
                    ? 'bg-green-600 text-white'
                    : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2 sm:ml-auto">
          <span className="text-sm text-gray-500">Sort by:</span>
          <select
            value={sortOrder}
            onChange={(e) => {
              setSortOrder(e.target.value as SortOrder);
              setPage(1);
            }}
            className="px-3 py-1.5 border border-gray-200 rounded-lg text-sm bg-white focus:ring-2 focus:ring-green-500 focus:border-transparent"
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            <option value="highest_earning">Highest Earning</option>
            <option value="lowest_earning">Lowest Earning</option>
          </select>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-lg shadow p-4">
          <p className="text-sm text-gray-500">Total Trips</p>
          <p className="text-2xl font-bold text-gray-900">{data?.total || 0}</p>
        </div>
        <div className="bg-white rounded-lg shadow p-4">
          <p className="text-sm text-gray-500">Completed</p>
          <p className="text-2xl font-bold text-green-600">
            {mockTrips.filter((t) => t.status === 'completed').length}
          </p>
        </div>
        <div className="bg-white rounded-lg shadow p-4">
          <p className="text-sm text-gray-500">Cancelled</p>
          <p className="text-2xl font-bold text-red-600">
            {mockTrips.filter((t) => t.status === 'cancelled').length}
          </p>
        </div>
        <div className="bg-white rounded-lg shadow p-4">
          <p className="text-sm text-gray-500">Completion Rate</p>
          <p className="text-2xl font-bold text-gray-900">
            {Math.round(
              (mockTrips.filter((t) => t.status === 'completed').length / mockTrips.length) * 100
            )}
            %
          </p>
        </div>
      </div>

      {/* Trip List */}
      <div className="bg-white rounded-lg shadow divide-y divide-gray-100">
        {filteredTrips && filteredTrips.length > 0 ? (
          filteredTrips.map((trip) => (
            <div key={trip.id} className="p-4">
              <div
                className="flex items-start justify-between cursor-pointer"
                onClick={() => setExpandedTrip(expandedTrip === trip.id ? null : trip.id)}
              >
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    {getStatusBadge(trip.status)}
                    <span className="text-sm text-gray-500">
                      {format(new Date(trip.createdAt), 'MMM d, yyyy h:mm a')}
                    </span>
                    {trip.rating && (
                      <span className="inline-flex items-center gap-1 text-sm">
                        <StarIcon className="h-4 w-4 text-yellow-400 fill-yellow-400" />
                        {trip.rating}
                      </span>
                    )}
                  </div>
                  <div className="flex items-start gap-3">
                    <div className="mt-1">
                      <div className="w-2 h-2 rounded-full bg-green-500"></div>
                      <div className="w-0.5 h-8 bg-gray-300 ml-0.75 my-1"></div>
                      <div className="w-2 h-2 rounded-full bg-red-500"></div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-gray-900 truncate">{trip.pickup.address}</p>
                      <p className="text-sm text-gray-500 truncate mt-2">{trip.dropoff.address}</p>
                    </div>
                  </div>
                </div>
                <div className="text-right ml-4">
                  <p className="text-lg font-semibold text-gray-900">
                    {formatCurrency(trip.driverEarnings)}
                  </p>
                  {trip.tip && (
                    <p className="text-sm text-green-600">+{formatCurrency(trip.tip)} tip</p>
                  )}
                  <button className="mt-2 text-gray-400 hover:text-gray-600">
                    {expandedTrip === trip.id ? (
                      <ChevronUpIcon className="h-5 w-5" />
                    ) : (
                      <ChevronDownIcon className="h-5 w-5" />
                    )}
                  </button>
                </div>
              </div>

              {/* Expanded Details */}
              {expandedTrip === trip.id && (
                <div className="mt-4 pt-4 border-t border-gray-100">
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="flex items-center gap-2">
                      <MapPinIcon className="h-5 w-5 text-gray-400" />
                      <div>
                        <p className="text-xs text-gray-500">Distance</p>
                        <p className="text-sm font-medium">{trip.distance} km</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <ClockIcon className="h-5 w-5 text-gray-400" />
                      <div>
                        <p className="text-xs text-gray-500">Duration</p>
                        <p className="text-sm font-medium">{trip.duration} mins</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <CurrencyDollarIcon className="h-5 w-5 text-gray-400" />
                      <div>
                        <p className="text-xs text-gray-500">Total Fare</p>
                        <p className="text-sm font-medium">{formatCurrency(trip.fare)}</p>
                      </div>
                    </div>
                    <div>
                      <p className="text-xs text-gray-500">Rider</p>
                      <p className="text-sm font-medium">{trip.riderName}</p>
                    </div>
                  </div>
                  {trip.feedback && (
                    <div className="mt-4 p-3 bg-gray-50 rounded-lg">
                      <p className="text-xs text-gray-500 mb-1">Rider Feedback</p>
                      <p className="text-sm text-gray-700">{trip.feedback}</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))
        ) : (
          <div className="p-12 text-center">
            <MapPinIcon className="mx-auto h-12 w-12 text-gray-400" />
            <p className="mt-4 text-gray-500">No trips found</p>
            <p className="text-sm text-gray-400">Start driving to see your trip history here</p>
          </div>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between bg-white rounded-lg shadow px-4 py-3">
          <p className="text-sm text-gray-500">
            Showing {(page - 1) * pageSize + 1} to {Math.min(page * pageSize, data?.total || 0)} of{' '}
            {data?.total || 0} trips
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => setPage(page - 1)}
              disabled={page === 1}
              className="px-3 py-1 border border-gray-200 rounded-lg text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
            >
              Previous
            </button>
            <div className="flex items-center gap-1">
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                let pageNum: number;
                if (totalPages <= 5) {
                  pageNum = i + 1;
                } else if (page <= 3) {
                  pageNum = i + 1;
                } else if (page >= totalPages - 2) {
                  pageNum = totalPages - 4 + i;
                } else {
                  pageNum = page - 2 + i;
                }
                return (
                  <button
                    key={pageNum}
                    onClick={() => setPage(pageNum)}
                    className={`px-3 py-1 rounded-lg text-sm font-medium ${
                      page === pageNum
                        ? 'bg-green-600 text-white'
                        : 'hover:bg-gray-50 text-gray-600'
                    }`}
                  >
                    {pageNum}
                  </button>
                );
              })}
            </div>
            <button
              onClick={() => setPage(page + 1)}
              disabled={page === totalPages}
              className="px-3 py-1 border border-gray-200 rounded-lg text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
