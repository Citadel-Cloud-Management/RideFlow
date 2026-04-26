import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { driverService, EarningsSummary, CompletedRide } from '../services/driverService';
import toast from 'react-hot-toast';

export default function HomePage() {
  const navigate = useNavigate();
  const { driver, logout, toggleOnlineStatus } = useAuthStore();
  const [isToggling, setIsToggling] = useState(false);

  // Fetch earnings summary
  const { data: earnings } = useQuery({
    queryKey: ['earnings-summary'],
    queryFn: () => driverService.getEarningsSummary(),
    refetchInterval: 60000, // Refresh every minute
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
    refetchInterval: 30000, // Refresh every 30 seconds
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
    <div className="min-h-screen bg-gray-100">
      {/* Header */}
      <header className="bg-white shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center py-4">
            <div className="flex items-center">
              <h1 className="text-2xl font-bold text-gray-900">RideFlow</h1>
              <span className="ml-2 text-xs bg-green-100 text-green-800 px-2 py-1 rounded-full">
                Driver
              </span>
            </div>
            <div className="flex items-center space-x-4">
              <span className="text-gray-600">
                {driver?.firstName} {driver?.lastName}
              </span>
              <button
                onClick={logout}
                className="text-sm text-gray-500 hover:text-gray-700"
              >
                Sign out
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Online Toggle */}
        <div className="bg-white rounded-lg shadow p-6 mb-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-gray-900">
                {driver?.isOnline ? 'You are Online' : 'You are Offline'}
              </h2>
              <p className="text-sm text-gray-500">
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

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {/* Today's Earnings */}
          <div
            className="bg-white rounded-lg shadow p-6 cursor-pointer hover:shadow-md transition-shadow"
            onClick={() => navigate('/earnings')}
          >
            <h3 className="text-sm font-medium text-gray-500">Today's Earnings</h3>
            <p className="mt-2 text-3xl font-bold text-gray-900">
              {formatCurrency(todayEarnings?.total || earnings?.today || 0)}
            </p>
            <p className="mt-1 text-sm text-gray-500">
              {todayEarnings?.rides || 0} rides completed
            </p>
          </div>

          {/* Rating */}
          <div className="bg-white rounded-lg shadow p-6">
            <h3 className="text-sm font-medium text-gray-500">Your Rating</h3>
            <div className="mt-2 flex items-center">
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
            <p className="mt-1 text-sm text-gray-500">
              {earnings?.totalRides || driver?.totalRides || 0} total rides
            </p>
          </div>

          {/* Acceptance Rate */}
          <div className="bg-white rounded-lg shadow p-6">
            <h3 className="text-sm font-medium text-gray-500">Acceptance Rate</h3>
            <p className="mt-2 text-3xl font-bold text-gray-900">
              {earnings?.acceptanceRate?.toFixed(0) || 100}%
            </p>
            <p className="mt-1 text-sm text-gray-500">Keep it above 85%</p>
          </div>
        </div>

        {/* Verification Status */}
        {driver?.verificationStatus === 'pending' && (
          <div className="mt-6 bg-yellow-50 border border-yellow-200 rounded-lg p-6">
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
                  Your documents are being verified. You'll be able to go online once
                  verification is complete. This usually takes 24-48 hours.
                </p>
                <button className="mt-3 text-sm font-medium text-yellow-800 hover:text-yellow-900">
                  Upload Documents &rarr;
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Recent Rides */}
        <div className="mt-6 bg-white rounded-lg shadow">
          <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center">
            <h2 className="text-lg font-semibold text-gray-900">Recent Rides</h2>
            <button
              onClick={() => navigate('/history')}
              className="text-sm text-blue-600 hover:text-blue-800"
            >
              View All
            </button>
          </div>
          {recentRides?.rides && recentRides.rides.length > 0 ? (
            <div className="divide-y divide-gray-100">
              {recentRides.rides.map((ride: CompletedRide) => (
                <div key={ride.id} className="px-6 py-4 hover:bg-gray-50">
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
            <div className="p-6 text-center text-gray-500">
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
              <p className="mt-2">No rides yet. Go online to start earning!</p>
            </div>
          )}
        </div>

        {/* Quick Links */}
        <div className="mt-6 grid grid-cols-2 md:grid-cols-4 gap-4">
          <button
            onClick={() => navigate('/earnings')}
            className="bg-white rounded-lg shadow p-4 text-center hover:bg-gray-50"
          >
            <svg
              className="mx-auto h-8 w-8 text-gray-400"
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
            onClick={() => navigate('/documents')}
            className="bg-white rounded-lg shadow p-4 text-center hover:bg-gray-50"
          >
            <svg
              className="mx-auto h-8 w-8 text-gray-400"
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
            onClick={() => toast('Support coming soon')}
            className="bg-white rounded-lg shadow p-4 text-center hover:bg-gray-50"
          >
            <svg
              className="mx-auto h-8 w-8 text-gray-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M18.364 5.636l-3.536 3.536m0 5.656l3.536 3.536M9.172 9.172L5.636 5.636m3.536 9.192l-3.536 3.536M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-5 0a4 4 0 11-8 0 4 4 0 018 0z"
              />
            </svg>
            <p className="mt-2 text-sm font-medium text-gray-900">Support</p>
          </button>
          <button
            onClick={() => navigate('/settings')}
            className="bg-white rounded-lg shadow p-4 text-center hover:bg-gray-50"
          >
            <svg
              className="mx-auto h-8 w-8 text-gray-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
              />
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
              />
            </svg>
            <p className="mt-2 text-sm font-medium text-gray-900">Settings</p>
          </button>
        </div>
      </main>
    </div>
  );
}
