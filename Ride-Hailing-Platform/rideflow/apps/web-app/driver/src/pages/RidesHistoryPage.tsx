import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { format, subDays } from 'date-fns';
import { driverService, CompletedRide } from '../services/driverService';

export default function RidesHistoryPage() {
  const navigate = useNavigate();
  const [selectedRide, setSelectedRide] = useState<CompletedRide | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [dateFilter, setDateFilter] = useState<'week' | 'month' | 'all'>('week');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 20;

  const getDateRange = () => {
    const now = new Date();
    switch (dateFilter) {
      case 'week':
        return {
          startDate: format(subDays(now, 7), 'yyyy-MM-dd'),
          endDate: format(now, 'yyyy-MM-dd'),
        };
      case 'month':
        return {
          startDate: format(subDays(now, 30), 'yyyy-MM-dd'),
          endDate: format(now, 'yyyy-MM-dd'),
        };
      default:
        return {};
    }
  };

  const { data: ridesData, isLoading } = useQuery({
    queryKey: ['rides-history', dateFilter, currentPage],
    queryFn: () =>
      driverService.getRideHistory({
        page: currentPage,
        limit: pageSize,
        ...getDateRange(),
      }),
  });

  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency: 'NGN',
      minimumFractionDigits: 0,
    }).format(amount);

  const formatDuration = (minutes: number) => {
    const hours = Math.floor(minutes / 60);
    const mins = Math.round(minutes % 60);
    if (hours > 0) {
      return `${hours}h ${mins}m`;
    }
    return `${mins}m`;
  };

  const formatDistance = (meters: number) => {
    const km = meters / 1000;
    return `${km.toFixed(1)} km`;
  };

  const handleViewDetails = (ride: CompletedRide) => {
    setSelectedRide(ride);
    setShowModal(true);
  };

  const totalEarnings = ridesData?.rides?.reduce((sum, ride) => sum + ride.fare + (ride.tip || 0), 0) || 0;
  const totalTips = ridesData?.rides?.reduce((sum, ride) => sum + (ride.tip || 0), 0) || 0;

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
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

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Summary Stats */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
          <div className="bg-white rounded-lg shadow p-6">
            <p className="text-sm text-gray-500">Total Rides</p>
            <p className="text-2xl font-bold text-gray-900 mt-1">
              {ridesData?.total || 0}
            </p>
          </div>
          <div className="bg-white rounded-lg shadow p-6">
            <p className="text-sm text-gray-500">Total Earnings</p>
            <p className="text-2xl font-bold text-green-600 mt-1">
              {formatCurrency(totalEarnings)}
            </p>
          </div>
          <div className="bg-white rounded-lg shadow p-6">
            <p className="text-sm text-gray-500">Total Tips</p>
            <p className="text-2xl font-bold text-blue-600 mt-1">
              {formatCurrency(totalTips)}
            </p>
          </div>
        </div>

        {/* Filters */}
        <div className="bg-white rounded-lg shadow p-4 mb-6">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex-1">
              <label className="text-sm font-medium text-gray-700 mr-3">Filter by:</label>
              <div className="inline-flex gap-2">
                <button
                  onClick={() => {
                    setDateFilter('week');
                    setCurrentPage(1);
                  }}
                  className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                    dateFilter === 'week'
                      ? 'bg-green-600 text-white'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  Last 7 days
                </button>
                <button
                  onClick={() => {
                    setDateFilter('month');
                    setCurrentPage(1);
                  }}
                  className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                    dateFilter === 'month'
                      ? 'bg-green-600 text-white'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  Last 30 days
                </button>
                <button
                  onClick={() => {
                    setDateFilter('all');
                    setCurrentPage(1);
                  }}
                  className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                    dateFilter === 'all'
                      ? 'bg-green-600 text-white'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  All time
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Rides List */}
        <div className="bg-white rounded-lg shadow">
          {isLoading ? (
            <div className="flex justify-center py-12">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-green-600"></div>
            </div>
          ) : ridesData?.rides && ridesData.rides.length > 0 ? (
            <>
              <div className="divide-y divide-gray-100">
                {ridesData.rides.map((ride: CompletedRide) => (
                  <div
                    key={ride.id}
                    className="px-6 py-4 hover:bg-gray-50 cursor-pointer transition-colors"
                    onClick={() => handleViewDetails(ride)}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between mb-2">
                          <p className="text-sm font-medium text-gray-900">
                            {ride.riderName}
                          </p>
                          <span className="text-xs text-gray-500">
                            {format(new Date(ride.completedAt), 'MMM d, yyyy')}
                          </span>
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-start">
                            <div className="flex-shrink-0 mt-1">
                              <div className="h-2 w-2 rounded-full bg-green-500"></div>
                            </div>
                            <p className="ml-2 text-sm text-gray-600 truncate">
                              {ride.pickupAddress}
                            </p>
                          </div>
                          <div className="flex items-start">
                            <div className="flex-shrink-0 mt-1">
                              <div className="h-2 w-2 rounded-full bg-red-500"></div>
                            </div>
                            <p className="ml-2 text-sm text-gray-600 truncate">
                              {ride.dropoffAddress}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-4 mt-3 text-xs text-gray-500">
                          <span>{formatDistance(ride.distance)}</span>
                          <span>•</span>
                          <span>{formatDuration(ride.duration)}</span>
                          {ride.rating && (
                            <>
                              <span>•</span>
                              <span className="flex items-center">
                                <span className="text-yellow-500">★</span>
                                <span className="ml-1">{ride.rating.toFixed(1)}</span>
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="ml-6 text-right">
                        <p className="text-lg font-bold text-gray-900">
                          {formatCurrency(ride.fare + (ride.tip || 0))}
                        </p>
                        {ride.tip > 0 && (
                          <p className="text-xs text-green-600 mt-1">
                            +{formatCurrency(ride.tip)} tip
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Pagination */}
              {ridesData.totalPages > 1 && (
                <div className="px-6 py-4 border-t border-gray-200">
                  <div className="flex items-center justify-between">
                    <button
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      disabled={currentPage === 1}
                      className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Previous
                    </button>
                    <span className="text-sm text-gray-700">
                      Page {currentPage} of {ridesData.totalPages}
                    </span>
                    <button
                      onClick={() => setCurrentPage((p) => Math.min(ridesData.totalPages, p + 1))}
                      disabled={currentPage === ridesData.totalPages}
                      className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="px-6 py-12 text-center">
              <svg
                className="mx-auto h-12 w-12 text-gray-400"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                />
              </svg>
              <p className="mt-2 text-gray-500">No rides found for this period</p>
            </div>
          )}
        </div>
      </main>

      {/* Ride Details Modal */}
      {showModal && selectedRide && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex justify-between items-center">
              <h2 className="text-xl font-semibold text-gray-900">Ride Details</h2>
              <button
                onClick={() => setShowModal(false)}
                className="p-2 rounded-full hover:bg-gray-100"
              >
                <svg className="w-5 h-5 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="px-6 py-4 space-y-6">
              {/* Passenger Info */}
              <div>
                <h3 className="text-sm font-medium text-gray-500 mb-2">Passenger</h3>
                <p className="text-lg font-semibold text-gray-900">{selectedRide.riderName}</p>
              </div>

              {/* Route */}
              <div>
                <h3 className="text-sm font-medium text-gray-500 mb-3">Route</h3>
                <div className="space-y-3">
                  <div className="flex items-start">
                    <div className="flex-shrink-0">
                      <div className="h-3 w-3 rounded-full bg-green-500 mt-1"></div>
                    </div>
                    <div className="ml-3">
                      <p className="text-sm font-medium text-gray-900">Pickup</p>
                      <p className="text-sm text-gray-600">{selectedRide.pickupAddress}</p>
                    </div>
                  </div>
                  <div className="ml-1.5 border-l-2 border-gray-300 h-4"></div>
                  <div className="flex items-start">
                    <div className="flex-shrink-0">
                      <div className="h-3 w-3 rounded-full bg-red-500 mt-1"></div>
                    </div>
                    <div className="ml-3">
                      <p className="text-sm font-medium text-gray-900">Drop-off</p>
                      <p className="text-sm text-gray-600">{selectedRide.dropoffAddress}</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Trip Details */}
              <div>
                <h3 className="text-sm font-medium text-gray-500 mb-3">Trip Details</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs text-gray-500">Distance</p>
                    <p className="text-sm font-medium text-gray-900 mt-1">
                      {formatDistance(selectedRide.distance)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500">Duration</p>
                    <p className="text-sm font-medium text-gray-900 mt-1">
                      {formatDuration(selectedRide.duration)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500">Completed At</p>
                    <p className="text-sm font-medium text-gray-900 mt-1">
                      {format(new Date(selectedRide.completedAt), 'MMM d, yyyy h:mm a')}
                    </p>
                  </div>
                  {selectedRide.rating && (
                    <div>
                      <p className="text-xs text-gray-500">Rating</p>
                      <div className="flex items-center mt-1">
                        <span className="text-yellow-500">★</span>
                        <span className="text-sm font-medium text-gray-900 ml-1">
                          {selectedRide.rating.toFixed(1)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Review */}
              {selectedRide.review && (
                <div>
                  <h3 className="text-sm font-medium text-gray-500 mb-2">Review</h3>
                  <p className="text-sm text-gray-700 bg-gray-50 rounded-lg p-3">
                    "{selectedRide.review}"
                  </p>
                </div>
              )}

              {/* Earnings Breakdown */}
              <div>
                <h3 className="text-sm font-medium text-gray-500 mb-3">Earnings</h3>
                <div className="bg-gray-50 rounded-lg p-4 space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">Base Fare</span>
                    <span className="font-medium text-gray-900">
                      {formatCurrency(selectedRide.fare)}
                    </span>
                  </div>
                  {selectedRide.tip > 0 && (
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-600">Tip</span>
                      <span className="font-medium text-green-600">
                        {formatCurrency(selectedRide.tip)}
                      </span>
                    </div>
                  )}
                  <div className="border-t border-gray-300 pt-2 flex justify-between">
                    <span className="text-sm font-semibold text-gray-900">Total</span>
                    <span className="text-lg font-bold text-gray-900">
                      {formatCurrency(selectedRide.fare + (selectedRide.tip || 0))}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
