import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { driverService, CompletedRide } from '../services/driverService';
import toast from 'react-hot-toast';

export default function DashboardPage() {
  const navigate = useNavigate();
  const { driver, toggleOnlineStatus } = useAuthStore();
  const [isToggling, setIsToggling] = useState(false);

  // Fetch earnings summary
  const { data: earnings } = useQuery({
    queryKey: ['earnings-summary'],
    queryFn: () => driverService.getEarningsSummary(),
    refetchInterval: 60000,
  });

  // Fetch recent rides
  const { data: recentRides } = useQuery({
    queryKey: ['recent-rides'],
    queryFn: () => driverService.getRideHistory({ limit: 5 }),
  });

  // Fetch today's earnings
  const { data: todayEarnings } = useQuery({
    queryKey: ['today-earnings'],
    queryFn: () => driverService.getTodayEarnings(),
    refetchInterval: 30000,
  });

  // Fetch active ride
  const { data: activeRide } = useQuery({
    queryKey: ['active-ride'],
    queryFn: () => driverService.getActiveRide(),
    refetchInterval: 5000,
  });

  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency: 'NGN',
      minimumFractionDigits: 0,
    }).format(amount);

  const handleToggleOnline = async () => {
    setIsToggling(true);
    try {
      if (driver?.isOnline) {
        await driverService.goOffline();
      } else {
        await driverService.goOnline();
      }
      await toggleOnlineStatus(!driver?.isOnline);
      toast.success(driver?.isOnline ? 'You are now offline' : 'You are now online');
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Failed to update status');
    } finally {
      setIsToggling(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
        <p className="text-sm text-gray-500 mt-1">
          Welcome back, {driver?.firstName}!
        </p>
      </div>

      {/* Online/Offline Toggle */}
      <div className="bg-white rounded-lg shadow p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">
              {driver?.isOnline ? 'You are Online' : 'You are Offline'}
            </h2>
            <p className="text-sm text-gray-500 mt-1">
              {driver?.isOnline
                ? 'You can receive ride requests'
                : 'Go online to start receiving requests'}
            </p>
          </div>
          <button
            onClick={handleToggleOnline}
            disabled={isToggling}
            className={`relative inline-flex h-12 w-24 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2 ${
              driver?.isOnline ? 'bg-green-600' : 'bg-gray-200'
            } ${isToggling ? 'opacity-50' : ''}`}
          >
            <span
              className={`pointer-events-none inline-block h-11 w-11 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                driver?.isOnline ? 'translate-x-12' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Verification Alert */}
      {driver?.verificationStatus === 'pending' && (
        <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-6">
          <div className="flex">
            <div className="flex-shrink-0">
              <svg
                className="h-6 w-6 text-yellow-400"
                fill="currentColor"
                viewBox="0 0 20 20"
              >
                <path
                  fillRule="evenodd"
                  d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z"
                  clipRule="evenodd"
                />
              </svg>
            </div>
            <div className="ml-4">
              <h3 className="text-lg font-medium text-yellow-800">
                Verification Pending
              </h3>
              <p className="mt-1 text-sm text-yellow-700">
                Your documents are being verified. This usually takes 24-48 hours.
              </p>
              <button
                onClick={() => navigate('/documents')}
                className="mt-3 text-sm font-medium text-yellow-800 hover:text-yellow-900"
              >
                View Documents →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active Ride Card */}
      {activeRide && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-6">
          <div className="flex items-start justify-between">
            <div className="flex-1">
              <div className="flex items-center">
                <h3 className="text-lg font-semibold text-blue-900">Active Ride</h3>
                <span className="ml-3 px-3 py-1 text-xs font-medium rounded-full bg-blue-200 text-blue-800">
                  {activeRide.status.replace('_', ' ').toUpperCase()}
                </span>
              </div>
              <div className="mt-4 space-y-2">
                <div className="flex items-start">
                  <div className="flex-shrink-0">
                    <div className="h-2 w-2 rounded-full bg-green-500 mt-2"></div>
                  </div>
                  <div className="ml-3">
                    <p className="text-sm font-medium text-gray-900">Pickup</p>
                    <p className="text-sm text-gray-600">{activeRide.pickupAddress}</p>
                  </div>
                </div>
                <div className="flex items-start">
                  <div className="flex-shrink-0">
                    <div className="h-2 w-2 rounded-full bg-red-500 mt-2"></div>
                  </div>
                  <div className="ml-3">
                    <p className="text-sm font-medium text-gray-900">Drop-off</p>
                    <p className="text-sm text-gray-600">{activeRide.dropoffAddress}</p>
                  </div>
                </div>
                <div className="pt-2 border-t border-blue-200">
                  <p className="text-sm text-gray-600">
                    Passenger: <span className="font-medium">{activeRide.riderName}</span>
                  </p>
                  <p className="text-sm text-gray-600">
                    Fare: <span className="font-medium">{formatCurrency(activeRide.estimatedFare)}</span>
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Today's Stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {/* Today's Earnings */}
        <div
          className="bg-gradient-to-br from-green-500 to-green-600 rounded-lg shadow p-6 cursor-pointer hover:shadow-lg transition-shadow"
          onClick={() => navigate('/earnings')}
        >
          <div className="flex items-center justify-between">
            <div className="flex-1">
              <p className="text-sm text-white/80">Today's Earnings</p>
              <p className="text-3xl font-bold text-white mt-2">
                {formatCurrency(todayEarnings?.total || earnings?.today || 0)}
              </p>
              <p className="text-sm text-white/70 mt-1">
                {todayEarnings?.rides || 0} rides
              </p>
            </div>
            <svg
              className="h-10 w-10 text-white/20"
              fill="currentColor"
              viewBox="0 0 20 20"
            >
              <path d="M8.433 7.418c.155-.103.346-.196.567-.267v1.698a2.305 2.305 0 01-.567-.267C8.07 8.34 8 8.114 8 8c0-.114.07-.34.433-.582zM11 12.849v-1.698c.22.071.412.164.567.267.364.243.433.468.433.582 0 .114-.07.34-.433.582a2.305 2.305 0 01-.567.267z" />
              <path
                fillRule="evenodd"
                d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-13a1 1 0 10-2 0v.092a4.535 4.535 0 00-1.676.662C6.602 6.234 6 7.009 6 8c0 .99.602 1.765 1.324 2.246.48.32 1.054.545 1.676.662v1.941c-.391-.127-.68-.317-.843-.504a1 1 0 10-1.51 1.31c.562.649 1.413 1.076 2.353 1.253V15a1 1 0 102 0v-.092a4.535 4.535 0 001.676-.662C13.398 13.766 14 12.991 14 12c0-.99-.602-1.765-1.324-2.246A4.535 4.535 0 0011 9.092V7.151c.391.127.68.317.843.504a1 1 0 101.511-1.31c-.563-.649-1.413-1.076-2.354-1.253V5z"
                clipRule="evenodd"
              />
            </svg>
          </div>
        </div>

        {/* Rating */}
        <div className="bg-white rounded-lg shadow p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500">Your Rating</p>
              <div className="flex items-center mt-2">
                <span className="text-3xl font-bold text-gray-900">
                  {earnings?.avgRating?.toFixed(1) || driver?.rating?.toFixed(1) || '5.0'}
                </span>
                <svg
                  className="ml-2 h-6 w-6 text-yellow-400"
                  fill="currentColor"
                  viewBox="0 0 20 20"
                >
                  <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                </svg>
              </div>
              <p className="text-sm text-gray-500 mt-1">
                {earnings?.totalRides || driver?.totalRides || 0} total rides
              </p>
            </div>
          </div>
        </div>

        {/* Acceptance Rate */}
        <div className="bg-white rounded-lg shadow p-6">
          <p className="text-sm text-gray-500">Acceptance Rate</p>
          <p className="text-3xl font-bold text-gray-900 mt-2">
            {earnings?.acceptanceRate?.toFixed(0) || 100}%
          </p>
          <p className="text-sm text-gray-500 mt-1">
            {(earnings?.acceptanceRate || 100) >= 85 ? 'Keep it up!' : 'Keep above 85%'}
          </p>
        </div>

        {/* Online Hours */}
        <div className="bg-white rounded-lg shadow p-6">
          <p className="text-sm text-gray-500">Online Today</p>
          <p className="text-3xl font-bold text-gray-900 mt-2">
            {earnings?.onlineHours?.toFixed(1) || '0.0'}h
          </p>
          <p className="text-sm text-gray-500 mt-1">Active time</p>
        </div>
      </div>

      {/* Recent Activity */}
      <div className="bg-white rounded-lg shadow">
        <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center">
          <h2 className="text-lg font-semibold text-gray-900">Recent Activity</h2>
          <button
            onClick={() => navigate('/rides')}
            className="text-sm text-blue-600 hover:text-blue-800"
          >
            View All
          </button>
        </div>
        {recentRides?.rides && recentRides.rides.length > 0 ? (
          <div className="divide-y divide-gray-100">
            {recentRides.rides.map((ride: CompletedRide) => (
              <div key={ride.id} className="px-6 py-4 hover:bg-gray-50 transition-colors">
                <div className="flex justify-between items-start">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">
                      {ride.riderName}
                    </p>
                    <p className="text-xs text-gray-500 truncate mt-1">
                      {ride.pickupAddress} → {ride.dropoffAddress}
                    </p>
                    <p className="text-xs text-gray-400 mt-1">
                      {new Date(ride.completedAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="ml-4 text-right">
                    <p className="text-sm font-semibold text-gray-900">
                      {formatCurrency(ride.fare + (ride.tip || 0))}
                    </p>
                    {ride.rating && (
                      <div className="flex items-center justify-end mt-1">
                        <span className="text-yellow-500 text-xs">★</span>
                        <span className="text-xs text-gray-500 ml-1">{ride.rating}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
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
                d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            <p className="mt-2 text-gray-500">No rides yet. Go online to start earning!</p>
          </div>
        )}
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <button
          onClick={() => navigate('/earnings')}
          className="bg-white rounded-lg shadow p-6 text-center hover:bg-gray-50 transition-colors"
        >
          <svg
            className="mx-auto h-8 w-8 text-green-600"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
          <p className="mt-2 text-sm font-medium text-gray-900">Earnings</p>
        </button>
        <button
          onClick={() => navigate('/rides')}
          className="bg-white rounded-lg shadow p-6 text-center hover:bg-gray-50 transition-colors"
        >
          <svg
            className="mx-auto h-8 w-8 text-blue-600"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
            />
          </svg>
          <p className="mt-2 text-sm font-medium text-gray-900">Ride History</p>
        </button>
        <button
          onClick={() => navigate('/documents')}
          className="bg-white rounded-lg shadow p-6 text-center hover:bg-gray-50 transition-colors"
        >
          <svg
            className="mx-auto h-8 w-8 text-purple-600"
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
          <p className="mt-2 text-sm font-medium text-gray-900">Documents</p>
        </button>
        <button
          onClick={() => navigate('/vehicle')}
          className="bg-white rounded-lg shadow p-6 text-center hover:bg-gray-50 transition-colors"
        >
          <svg
            className="mx-auto h-8 w-8 text-orange-600"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M8 7v8a2 2 0 002 2h6M8 7V5a2 2 0 012-2h4.586a1 1 0 01.707.293l4.414 4.414a1 1 0 01.293.707V15a2 2 0 01-2 2h-2M8 7H6a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2v-2"
            />
          </svg>
          <p className="mt-2 text-sm font-medium text-gray-900">Vehicle</p>
        </button>
      </div>
    </div>
  );
}
