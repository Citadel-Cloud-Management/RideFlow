import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { rideService, Ride } from '../services/rideService';
import toast from 'react-hot-toast';

export default function RideHistoryPage() {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const pageSize = 10;

  const { data, isLoading, error } = useQuery({
    queryKey: ['ride-history', page, statusFilter],
    queryFn: () => rideService.getRideHistory({
      page,
      limit: pageSize,
      status: statusFilter as any || undefined,
    }),
  });

  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency: 'NGN',
      minimumFractionDigits: 0,
    }).format(amount);

  const getStatusBadge = (status: string) => {
    const styles: Record<string, string> = {
      completed: 'bg-green-100 text-green-700',
      cancelled: 'bg-red-100 text-red-700',
      in_progress: 'bg-blue-100 text-blue-700',
      pending: 'bg-yellow-100 text-yellow-700',
    };
    return (
      <span className={`px-2 py-1 rounded-full text-xs font-medium ${styles[status] || 'bg-gray-100 text-gray-700'}`}>
        {status.replace('_', ' ').charAt(0).toUpperCase() + status.slice(1).replace('_', ' ')}
      </span>
    );
  };

  if (error) {
    toast.error('Failed to load ride history');
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white shadow-sm">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center py-4">
            <button
              onClick={() => navigate('/')}
              className="mr-4 p-2 rounded-full hover:bg-gray-100"
            >
              <svg className="w-6 h-6 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <h1 className="text-xl font-semibold text-gray-900">Ride History</h1>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Filters */}
        <div className="mb-6 flex gap-2">
          {['', 'completed', 'cancelled', 'in_progress'].map((status) => (
            <button
              key={status}
              onClick={() => { setStatusFilter(status); setPage(1); }}
              className={`px-4 py-2 rounded-full text-sm font-medium transition-colors ${
                statusFilter === status
                  ? 'bg-blue-600 text-white'
                  : 'bg-white text-gray-700 border border-gray-300 hover:bg-gray-50'
              }`}
            >
              {status === '' ? 'All' : status.replace('_', ' ').charAt(0).toUpperCase() + status.slice(1).replace('_', ' ')}
            </button>
          ))}
        </div>

        {/* Loading State */}
        {isLoading && (
          <div className="flex justify-center py-12">
            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600"></div>
          </div>
        )}

        {/* Rides List */}
        {!isLoading && data?.rides && (
          <>
            {data.rides.length === 0 ? (
              <div className="text-center py-12">
                <svg className="mx-auto h-12 w-12 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                </svg>
                <h3 className="mt-2 text-sm font-medium text-gray-900">No rides found</h3>
                <p className="mt-1 text-sm text-gray-500">Your ride history will appear here.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {data.rides.map((ride: Ride) => (
                  <div
                    key={ride.id}
                    className="bg-white rounded-lg shadow p-4 hover:shadow-md transition-shadow cursor-pointer"
                    onClick={() => navigate(`/ride/${ride.id}`)}
                  >
                    <div className="flex justify-between items-start mb-3">
                      <div>
                        <p className="text-sm text-gray-500">
                          {format(new Date(ride.createdAt), 'MMM d, yyyy • h:mm a')}
                        </p>
                      </div>
                      {getStatusBadge(ride.status)}
                    </div>

                    {/* Route */}
                    <div className="space-y-2 mb-3">
                      <div className="flex items-start gap-3">
                        <div className="w-3 h-3 mt-1 bg-green-500 rounded-full flex-shrink-0" />
                        <p className="text-sm text-gray-900 line-clamp-1">{ride.pickupAddress}</p>
                      </div>
                      <div className="flex items-start gap-3">
                        <div className="w-3 h-3 mt-1 bg-red-500 rounded-full flex-shrink-0" />
                        <p className="text-sm text-gray-900 line-clamp-1">{ride.dropoffAddress}</p>
                      </div>
                    </div>

                    {/* Ride Details */}
                    <div className="flex justify-between items-center pt-3 border-t border-gray-100">
                      <div className="flex items-center gap-4 text-sm text-gray-500">
                        <span>{ride.estimatedDistance?.toFixed(1) || '—'} km</span>
                        <span>{ride.estimatedDuration || '—'} min</span>
                        <span className="capitalize">{ride.vehicleType}</span>
                      </div>
                      <p className="font-semibold text-gray-900">
                        {formatCurrency(ride.actualFare || ride.estimatedFare)}
                      </p>
                    </div>

                    {/* Driver Info (if completed) */}
                    {ride.driver && ride.status === 'completed' && (
                      <div className="flex items-center gap-3 mt-3 pt-3 border-t border-gray-100">
                        <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center">
                          <span className="text-blue-600 font-medium">
                            {ride.driver.firstName?.charAt(0)}{ride.driver.lastName?.charAt(0)}
                          </span>
                        </div>
                        <div className="flex-1">
                          <p className="text-sm font-medium text-gray-900">
                            {ride.driver.firstName} {ride.driver.lastName?.charAt(0)}.
                          </p>
                          <div className="flex items-center gap-1 text-sm text-gray-500">
                            <span className="text-yellow-500">★</span>
                            <span>{ride.driver.rating?.toFixed(1)}</span>
                            <span className="mx-1">•</span>
                            <span>{ride.driver.vehicle?.make} {ride.driver.vehicle?.model}</span>
                          </div>
                        </div>
                        {ride.rating && (
                          <div className="text-sm text-gray-500">
                            Your rating: <span className="text-yellow-500">★</span> {ride.rating}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Pagination */}
            {data.totalPages > 1 && (
              <div className="flex justify-center items-center gap-2 mt-6">
                <button
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="px-4 py-2 rounded-md border border-gray-300 text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Previous
                </button>
                <span className="px-4 py-2 text-sm text-gray-600">
                  Page {page} of {data.totalPages}
                </span>
                <button
                  onClick={() => setPage(p => Math.min(data.totalPages, p + 1))}
                  disabled={page === data.totalPages}
                  className="px-4 py-2 rounded-md border border-gray-300 text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
