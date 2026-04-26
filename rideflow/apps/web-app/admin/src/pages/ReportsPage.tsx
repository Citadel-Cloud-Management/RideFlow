import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
} from 'chart.js';
import { Line, Bar, Doughnut } from 'react-chartjs-2';
import { ArrowDownTrayIcon } from '@heroicons/react/24/outline';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Title,
  Tooltip,
  Legend
);

const revenueData = {
  labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  datasets: [
    {
      label: 'Revenue',
      data: [2.5, 3.2, 2.8, 4.1, 4.5, 5.2, 5.8, 6.1, 5.5, 6.8, 7.2, 8.5],
      borderColor: '#1C64F2',
      backgroundColor: 'rgba(28, 100, 242, 0.1)',
      fill: true,
      tension: 0.4,
    },
  ],
};

const ridesData = {
  labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  datasets: [
    {
      label: 'Completed Rides',
      data: [4200, 5100, 4800, 6200, 7100, 8200, 9500, 10200, 9800, 11500, 12800, 14200],
      backgroundColor: '#34C759',
    },
    {
      label: 'Cancelled Rides',
      data: [320, 380, 350, 420, 480, 550, 620, 680, 650, 720, 800, 850],
      backgroundColor: '#FF3B30',
    },
  ],
};

const vehicleTypeData = {
  labels: ['Economy', 'Comfort', 'Premium'],
  datasets: [
    {
      data: [55, 35, 10],
      backgroundColor: ['#3B82F6', '#10B981', '#8B5CF6'],
      borderWidth: 0,
    },
  ],
};

const paymentMethodData = {
  labels: ['Card', 'Cash', 'Wallet', 'Bank Transfer'],
  datasets: [
    {
      data: [45, 30, 20, 5],
      backgroundColor: ['#F59E0B', '#10B981', '#3B82F6', '#8B5CF6'],
      borderWidth: 0,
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

const doughnutOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      position: 'bottom' as const,
    },
  },
  cutout: '60%',
};

export function ReportsPage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Reports</h1>
          <p className="text-gray-500 mt-1">Analytics and insights</p>
        </div>
        <div className="flex gap-2">
          <select className="input w-40">
            <option>Last 30 Days</option>
            <option>Last 90 Days</option>
            <option>Last Year</option>
            <option>All Time</option>
          </select>
          <button className="btn-primary flex items-center gap-2">
            <ArrowDownTrayIcon className="h-5 w-5" />
            Export
          </button>
        </div>
      </div>

      {/* Key Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="card p-4">
          <p className="text-sm text-gray-500">Total Revenue (YTD)</p>
          <p className="text-2xl font-bold text-gray-900">₦62.2M</p>
          <p className="text-sm text-green-600 mt-1">+24.5% vs last year</p>
        </div>
        <div className="card p-4">
          <p className="text-sm text-gray-500">Total Rides (YTD)</p>
          <p className="text-2xl font-bold text-gray-900">103,800</p>
          <p className="text-sm text-green-600 mt-1">+18.2% vs last year</p>
        </div>
        <div className="card p-4">
          <p className="text-sm text-gray-500">Average Fare</p>
          <p className="text-2xl font-bold text-gray-900">₦1,850</p>
          <p className="text-sm text-green-600 mt-1">+5.3% vs last year</p>
        </div>
        <div className="card p-4">
          <p className="text-sm text-gray-500">Cancellation Rate</p>
          <p className="text-2xl font-bold text-gray-900">6.2%</p>
          <p className="text-sm text-red-600 mt-1">+0.8% vs last year</p>
        </div>
      </div>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Monthly Revenue (₦M)</h3>
          <div className="h-64">
            <Line data={revenueData} options={chartOptions} />
          </div>
        </div>

        <div className="card p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Rides Overview</h3>
          <div className="h-64">
            <Bar data={ridesData} options={chartOptions} />
          </div>
        </div>
      </div>

      {/* Charts Row 2 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Rides by Vehicle Type</h3>
          <div className="h-64">
            <Doughnut data={vehicleTypeData} options={doughnutOptions} />
          </div>
        </div>

        <div className="card p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Payment Methods</h3>
          <div className="h-64">
            <Doughnut data={paymentMethodData} options={doughnutOptions} />
          </div>
        </div>
      </div>

      {/* Top Performing */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card">
          <div className="p-4 border-b border-gray-100">
            <h3 className="font-semibold text-gray-900">Top Performing Drivers</h3>
          </div>
          <div className="divide-y divide-gray-100">
            {[
              { name: 'James Williams', rides: 245, earnings: 185000, rating: 4.95 },
              { name: 'Michael Jones', rides: 232, earnings: 175000, rating: 4.92 },
              { name: 'David Garcia', rides: 218, earnings: 162000, rating: 4.88 },
              { name: 'Robert Miller', rides: 205, earnings: 155000, rating: 4.85 },
              { name: 'William Davis', rides: 198, earnings: 148000, rating: 4.82 },
            ].map((driver, index) => (
              <div key={index} className="flex items-center justify-between p-4">
                <div className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded-full bg-primary-100 flex items-center justify-center text-primary-600 font-semibold text-sm">
                    {index + 1}
                  </span>
                  <div>
                    <p className="font-medium text-gray-900">{driver.name}</p>
                    <p className="text-sm text-gray-500">{driver.rides} rides</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-semibold text-gray-900">₦{driver.earnings.toLocaleString()}</p>
                  <div className="flex items-center justify-end gap-1 text-sm">
                    <span className="text-yellow-500">★</span>
                    <span className="text-gray-500">{driver.rating}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="p-4 border-b border-gray-100">
            <h3 className="font-semibold text-gray-900">Top Routes</h3>
          </div>
          <div className="divide-y divide-gray-100">
            {[
              { from: 'Ikeja', to: 'Victoria Island', rides: 1250, avgFare: 2800 },
              { from: 'Lekki', to: 'Airport', rides: 980, avgFare: 4500 },
              { from: 'Surulere', to: 'Ikeja', rides: 850, avgFare: 1800 },
              { from: 'Yaba', to: 'Marina', rides: 720, avgFare: 2200 },
              { from: 'Ajah', to: 'Victoria Island', rides: 680, avgFare: 3200 },
            ].map((route, index) => (
              <div key={index} className="flex items-center justify-between p-4">
                <div className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded-full bg-green-100 flex items-center justify-center text-green-600 font-semibold text-sm">
                    {index + 1}
                  </span>
                  <div>
                    <p className="font-medium text-gray-900">
                      {route.from} → {route.to}
                    </p>
                    <p className="text-sm text-gray-500">{route.rides} rides</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-semibold text-gray-900">Avg ₦{route.avgFare.toLocaleString()}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
