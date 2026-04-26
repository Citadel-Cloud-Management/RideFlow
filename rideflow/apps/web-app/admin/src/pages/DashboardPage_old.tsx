import { useQuery } from '@tanstack/react-query';
import {
  UsersIcon,
  TruckIcon,
  MapIcon,
  CurrencyDollarIcon,
  ArrowTrendingUpIcon,
  ClockIcon,
} from '@heroicons/react/24/outline';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import { Line, Bar } from 'react-chartjs-2';
import { StatCard } from '../components/StatCard';
import { api } from '../services/api';
import type { DashboardStats } from '../types';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

// Mock data for development
const mockStats: DashboardStats = {
  totalUsers: 15420,
  totalDrivers: 3250,
  totalRides: 85640,
  totalRevenue: 45250000,
  activeRides: 127,
  onlineDrivers: 892,
  todayRides: 2450,
  todayRevenue: 1580000,
  userGrowth: 12.5,
  rideGrowth: 8.3,
  revenueGrowth: 15.2,
};

const revenueChartData = {
  labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  datasets: [
    {
      label: 'Revenue',
      data: [1200000, 1450000, 1100000, 1650000, 1800000, 2200000, 1580000],
      borderColor: '#1C64F2',
      backgroundColor: 'rgba(28, 100, 242, 0.1)',
      fill: true,
      tension: 0.4,
    },
  ],
};

const ridesChartData = {
  labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  datasets: [
    {
      label: 'Completed',
      data: [320, 380, 290, 420, 480, 620, 450],
      backgroundColor: '#34C759',
    },
    {
      label: 'Cancelled',
      data: [25, 32, 22, 35, 40, 55, 38],
      backgroundColor: '#FF3B30',
    },
  ],
};

const chartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      display: false,
    },
  },
  scales: {
    y: {
      beginAtZero: true,
      grid: {
        color: '#f0f0f0',
      },
    },
    x: {
      grid: {
        display: false,
      },
    },
  },
};

export function DashboardPage() {
  const { data: stats, isLoading } = useQuery({
    queryKey: ['dashboard-stats'],
    queryFn: async () => {
      try {
        const response = await api.get('/admin/dashboard/stats');
        return response.data as DashboardStats;
      } catch {
        return mockStats;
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

  const formatNumber = (num: number) => {
    if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
    if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
    return num.toString();
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Quick Stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Total Users"
          value={formatNumber(stats?.totalUsers || 0)}
          change={stats?.userGrowth}
          icon={UsersIcon}
          iconBgColor="bg-blue-100"
          iconColor="text-blue-600"
        />
        <StatCard
          title="Total Drivers"
          value={formatNumber(stats?.totalDrivers || 0)}
          icon={TruckIcon}
          iconBgColor="bg-green-100"
          iconColor="text-green-600"
        />
        <StatCard
          title="Total Rides"
          value={formatNumber(stats?.totalRides || 0)}
          change={stats?.rideGrowth}
          icon={MapIcon}
          iconBgColor="bg-purple-100"
          iconColor="text-purple-600"
        />
        <StatCard
          title="Total Revenue"
          value={formatCurrency(stats?.totalRevenue || 0)}
          change={stats?.revenueGrowth}
          icon={CurrencyDollarIcon}
          iconBgColor="bg-yellow-100"
          iconColor="text-yellow-600"
        />
      </div>

      {/* Real-time Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="card p-6">
          <div className="flex items-center gap-3">
            <div className="w-3 h-3 bg-green-500 rounded-full animate-pulse"></div>
            <span className="text-sm text-gray-500">Live</span>
          </div>
          <div className="mt-4">
            <p className="text-3xl font-bold text-gray-900">{stats?.activeRides}</p>
            <p className="text-sm text-gray-500 mt-1">Active Rides</p>
          </div>
        </div>
        <div className="card p-6">
          <div className="flex items-center gap-3">
            <TruckIcon className="h-5 w-5 text-green-600" />
            <span className="text-sm text-gray-500">Online</span>
          </div>
          <div className="mt-4">
            <p className="text-3xl font-bold text-gray-900">{stats?.onlineDrivers}</p>
            <p className="text-sm text-gray-500 mt-1">Drivers Available</p>
          </div>
        </div>
        <div className="card p-6">
          <div className="flex items-center gap-3">
            <ClockIcon className="h-5 w-5 text-blue-600" />
            <span className="text-sm text-gray-500">Today</span>
          </div>
          <div className="mt-4">
            <p className="text-3xl font-bold text-gray-900">{formatNumber(stats?.todayRides || 0)}</p>
            <p className="text-sm text-gray-500 mt-1">Rides Completed</p>
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card p-6">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-lg font-semibold text-gray-900">Weekly Revenue</h3>
            <div className="flex items-center gap-2 text-sm text-green-600">
              <ArrowTrendingUpIcon className="h-4 w-4" />
              <span>+15.2%</span>
            </div>
          </div>
          <div className="h-64">
            <Line data={revenueChartData} options={chartOptions} />
          </div>
        </div>

        <div className="card p-6">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-lg font-semibold text-gray-900">Rides Overview</h3>
            <div className="flex items-center gap-4 text-sm">
              <span className="flex items-center gap-1">
                <span className="w-3 h-3 bg-green-500 rounded"></span>
                Completed
              </span>
              <span className="flex items-center gap-1">
                <span className="w-3 h-3 bg-red-500 rounded"></span>
                Cancelled
              </span>
            </div>
          </div>
          <div className="h-64">
            <Bar data={ridesChartData} options={chartOptions} />
          </div>
        </div>
      </div>

      {/* Recent Activity */}
      <div className="card">
        <div className="p-6 border-b border-gray-100">
          <h3 className="text-lg font-semibold text-gray-900">Recent Activity</h3>
        </div>
        <div className="divide-y divide-gray-100">
          {[
            { action: 'New driver registered', user: 'John Doe', time: '2 minutes ago', type: 'driver' },
            { action: 'Ride completed', user: 'Jane Smith', time: '5 minutes ago', type: 'ride' },
            { action: 'New user signed up', user: 'Mike Johnson', time: '10 minutes ago', type: 'user' },
            { action: 'Payment received', user: 'Sarah Wilson', time: '15 minutes ago', type: 'payment' },
            { action: 'Driver verified', user: 'Tom Brown', time: '20 minutes ago', type: 'driver' },
          ].map((activity, index) => (
            <div key={index} className="flex items-center gap-4 p-4 hover:bg-gray-50">
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center ${
                  activity.type === 'driver'
                    ? 'bg-green-100 text-green-600'
                    : activity.type === 'ride'
                    ? 'bg-blue-100 text-blue-600'
                    : activity.type === 'payment'
                    ? 'bg-yellow-100 text-yellow-600'
                    : 'bg-purple-100 text-purple-600'
                }`}
              >
                {activity.type === 'driver' && <TruckIcon className="h-5 w-5" />}
                {activity.type === 'ride' && <MapIcon className="h-5 w-5" />}
                {activity.type === 'user' && <UsersIcon className="h-5 w-5" />}
                {activity.type === 'payment' && <CurrencyDollarIcon className="h-5 w-5" />}
              </div>
              <div className="flex-1">
                <p className="text-sm font-medium text-gray-900">{activity.action}</p>
                <p className="text-sm text-gray-500">{activity.user}</p>
              </div>
              <span className="text-xs text-gray-400">{activity.time}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
