import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format, startOfWeek, endOfWeek, startOfMonth, endOfMonth, subDays } from 'date-fns';
import {
  BanknotesIcon,
  ArrowTrendingUpIcon,
  CalendarIcon,
  ArrowDownTrayIcon,
  ChartBarIcon,
} from '@heroicons/react/24/outline';
import { useAuthStore } from '../store/authStore';
import { api } from '../services/api';
import toast from 'react-hot-toast';

interface EarningsSummary {
  todayEarnings: number;
  weeklyEarnings: number;
  monthlyEarnings: number;
  totalEarnings: number;
  completedTrips: number;
  averagePerTrip: number;
  bonuses: number;
  tips: number;
}

interface Transaction {
  id: string;
  type: 'ride' | 'bonus' | 'tip' | 'withdrawal';
  amount: number;
  description: string;
  status: 'completed' | 'pending' | 'processing';
  createdAt: string;
}

interface DailyEarning {
  date: string;
  amount: number;
  trips: number;
}

type DateRange = 'today' | 'week' | 'month' | 'all';

// Mock data for development
const mockSummary: EarningsSummary = {
  todayEarnings: 15200,
  weeklyEarnings: 89500,
  monthlyEarnings: 342000,
  totalEarnings: 1250000,
  completedTrips: 245,
  averagePerTrip: 1396,
  bonuses: 25000,
  tips: 18500,
};

const mockTransactions: Transaction[] = Array.from({ length: 20 }, (_, i) => ({
  id: `txn-${i + 1}`,
  type: ['ride', 'ride', 'ride', 'bonus', 'tip'][i % 5] as Transaction['type'],
  amount: [2500, 3200, 1800, 5000, 500][i % 5],
  description: [
    'Trip to Ikeja',
    'Trip to Victoria Island',
    'Trip to Lekki',
    'Weekly completion bonus',
    'Tip from rider',
  ][i % 5],
  status: 'completed',
  createdAt: new Date(Date.now() - i * 2 * 60 * 60 * 1000).toISOString(),
}));

// Mock daily earnings data for chart
const mockDailyEarnings: DailyEarning[] = Array.from({ length: 7 }, (_, i) => ({
  date: format(subDays(new Date(), 6 - i), 'EEE'),
  amount: Math.floor(8000 + Math.random() * 15000),
  trips: Math.floor(5 + Math.random() * 15),
}));

export default function EarningsPage() {
  const { driver } = useAuthStore();
  const [dateRange, setDateRange] = useState<DateRange>('week');
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);

  const { data: summary, isLoading: summaryLoading } = useQuery({
    queryKey: ['earnings-summary', dateRange],
    queryFn: async () => {
      try {
        const response = await api.get('/drivers/earnings/summary', {
          params: { range: dateRange },
        });
        return response.data.data as EarningsSummary;
      } catch {
        return mockSummary;
      }
    },
  });

  const { data: transactions, isLoading: transactionsLoading } = useQuery({
    queryKey: ['earnings-transactions', dateRange],
    queryFn: async () => {
      try {
        const response = await api.get('/drivers/earnings/transactions', {
          params: { range: dateRange },
        });
        return response.data.data as Transaction[];
      } catch {
        return mockTransactions;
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

  const getDateRangeLabel = () => {
    const today = new Date();
    switch (dateRange) {
      case 'today':
        return format(today, 'MMMM d, yyyy');
      case 'week':
        return `${format(startOfWeek(today), 'MMM d')} - ${format(endOfWeek(today), 'MMM d, yyyy')}`;
      case 'month':
        return `${format(startOfMonth(today), 'MMM d')} - ${format(endOfMonth(today), 'MMM d, yyyy')}`;
      default:
        return 'All Time';
    }
  };

  const getTypeBadge = (type: Transaction['type']) => {
    const styles = {
      ride: 'bg-blue-100 text-blue-700',
      bonus: 'bg-green-100 text-green-700',
      tip: 'bg-purple-100 text-purple-700',
      withdrawal: 'bg-orange-100 text-orange-700',
    };
    return (
      <span className={`px-2 py-1 rounded-full text-xs font-medium capitalize ${styles[type]}`}>
        {type}
      </span>
    );
  };

  if (summaryLoading) {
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
          <h1 className="text-2xl font-bold text-gray-900">Earnings</h1>
          <p className="text-gray-500 mt-1">Track your income and transactions</p>
        </div>
        <button
          onClick={() => setShowWithdrawModal(true)}
          className="inline-flex items-center px-4 py-2 bg-green-600 text-white font-medium rounded-lg hover:bg-green-700 transition-colors"
        >
          <ArrowDownTrayIcon className="h-5 w-5 mr-2" />
          Withdraw
        </button>
      </div>

      {/* Date Range Selector */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2">
        {(['today', 'week', 'month', 'all'] as DateRange[]).map((range) => (
          <button
            key={range}
            onClick={() => setDateRange(range)}
            className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
              dateRange === range
                ? 'bg-green-600 text-white'
                : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
            }`}
          >
            {range === 'today' && 'Today'}
            {range === 'week' && 'This Week'}
            {range === 'month' && 'This Month'}
            {range === 'all' && 'All Time'}
          </button>
        ))}
      </div>

      {/* Date Range Display */}
      <div className="flex items-center gap-2 text-sm text-gray-500">
        <CalendarIcon className="h-4 w-4" />
        <span>{getDateRangeLabel()}</span>
      </div>

      {/* Earnings Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-lg shadow p-4">
          <div className="flex items-center gap-2 mb-2">
            <div className="p-2 bg-green-100 rounded-lg">
              <BanknotesIcon className="h-5 w-5 text-green-600" />
            </div>
          </div>
          <p className="text-sm text-gray-500">
            {dateRange === 'today' ? "Today's" : dateRange === 'week' ? 'Weekly' : dateRange === 'month' ? 'Monthly' : 'Total'} Earnings
          </p>
          <p className="text-2xl font-bold text-gray-900">
            {formatCurrency(
              dateRange === 'today'
                ? summary?.todayEarnings || 0
                : dateRange === 'week'
                ? summary?.weeklyEarnings || 0
                : dateRange === 'month'
                ? summary?.monthlyEarnings || 0
                : summary?.totalEarnings || 0
            )}
          </p>
        </div>

        <div className="bg-white rounded-lg shadow p-4">
          <div className="flex items-center gap-2 mb-2">
            <div className="p-2 bg-blue-100 rounded-lg">
              <ArrowTrendingUpIcon className="h-5 w-5 text-blue-600" />
            </div>
          </div>
          <p className="text-sm text-gray-500">Completed Trips</p>
          <p className="text-2xl font-bold text-gray-900">{summary?.completedTrips || 0}</p>
        </div>

        <div className="bg-white rounded-lg shadow p-4">
          <p className="text-sm text-gray-500">Average per Trip</p>
          <p className="text-2xl font-bold text-gray-900">{formatCurrency(summary?.averagePerTrip || 0)}</p>
        </div>

        <div className="bg-white rounded-lg shadow p-4">
          <p className="text-sm text-gray-500">Bonuses & Tips</p>
          <p className="text-2xl font-bold text-gray-900">
            {formatCurrency((summary?.bonuses || 0) + (summary?.tips || 0))}
          </p>
        </div>
      </div>

      {/* Weekly Earnings Chart */}
      <div className="bg-white rounded-lg shadow p-6">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            <ChartBarIcon className="h-5 w-5 text-gray-500" />
            <h2 className="text-lg font-semibold text-gray-900">Weekly Earnings</h2>
          </div>
          <p className="text-sm text-gray-500">Last 7 days</p>
        </div>
        <EarningsChart data={mockDailyEarnings} />
      </div>

      {/* Breakdown */}
      <div className="bg-white rounded-lg shadow p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Earnings Breakdown</h2>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-gray-600">Trip Earnings</span>
            <span className="font-semibold text-gray-900">
              {formatCurrency((summary?.totalEarnings || 0) - (summary?.bonuses || 0) - (summary?.tips || 0))}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-gray-600">Bonuses</span>
            <span className="font-semibold text-green-600">+{formatCurrency(summary?.bonuses || 0)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-gray-600">Tips</span>
            <span className="font-semibold text-purple-600">+{formatCurrency(summary?.tips || 0)}</span>
          </div>
          <hr className="border-gray-200" />
          <div className="flex items-center justify-between">
            <span className="font-semibold text-gray-900">Total</span>
            <span className="font-bold text-xl text-gray-900">{formatCurrency(summary?.totalEarnings || 0)}</span>
          </div>
        </div>
      </div>

      {/* Recent Transactions */}
      <div className="bg-white rounded-lg shadow">
        <div className="p-6 border-b border-gray-200">
          <h2 className="text-lg font-semibold text-gray-900">Recent Transactions</h2>
        </div>
        {transactionsLoading ? (
          <div className="p-6 flex justify-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-green-600"></div>
          </div>
        ) : transactions && transactions.length > 0 ? (
          <div className="divide-y divide-gray-100">
            {transactions.map((transaction) => (
              <div key={transaction.id} className="flex items-center justify-between p-4 hover:bg-gray-50">
                <div className="flex items-center gap-4">
                  <div
                    className={`w-10 h-10 rounded-full flex items-center justify-center ${
                      transaction.type === 'ride'
                        ? 'bg-blue-100'
                        : transaction.type === 'bonus'
                        ? 'bg-green-100'
                        : transaction.type === 'tip'
                        ? 'bg-purple-100'
                        : 'bg-orange-100'
                    }`}
                  >
                    <BanknotesIcon
                      className={`h-5 w-5 ${
                        transaction.type === 'ride'
                          ? 'text-blue-600'
                          : transaction.type === 'bonus'
                          ? 'text-green-600'
                          : transaction.type === 'tip'
                          ? 'text-purple-600'
                          : 'text-orange-600'
                      }`}
                    />
                  </div>
                  <div>
                    <p className="font-medium text-gray-900">{transaction.description}</p>
                    <p className="text-sm text-gray-500">
                      {format(new Date(transaction.createdAt), 'MMM d, yyyy h:mm a')}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className={`font-semibold ${transaction.type === 'withdrawal' ? 'text-red-600' : 'text-green-600'}`}>
                    {transaction.type === 'withdrawal' ? '-' : '+'}
                    {formatCurrency(transaction.amount)}
                  </p>
                  {getTypeBadge(transaction.type)}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-6 text-center text-gray-500">
            <BanknotesIcon className="mx-auto h-12 w-12 text-gray-400" />
            <p className="mt-2">No transactions yet</p>
          </div>
        )}
      </div>

      {/* Withdraw Modal */}
      {showWithdrawModal && (
        <WithdrawModal onClose={() => setShowWithdrawModal(false)} balance={summary?.totalEarnings || 0} />
      )}
    </div>
  );
}

// Earnings Chart Component (Simple CSS-based bar chart)
interface EarningsChartProps {
  data: DailyEarning[];
}

function EarningsChart({ data }: EarningsChartProps) {
  const maxAmount = Math.max(...data.map((d) => d.amount));

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency: 'NGN',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  };

  return (
    <div className="space-y-4">
      {/* Chart bars */}
      <div className="flex items-end justify-between gap-2 h-48">
        {data.map((day, index) => {
          const height = (day.amount / maxAmount) * 100;
          return (
            <div key={index} className="flex-1 flex flex-col items-center gap-2">
              <div className="relative w-full flex justify-center group">
                {/* Tooltip */}
                <div className="absolute -top-16 left-1/2 transform -translate-x-1/2 bg-gray-800 text-white text-xs rounded-lg px-2 py-1 opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap z-10">
                  <p className="font-semibold">{formatCurrency(day.amount)}</p>
                  <p className="text-gray-300">{day.trips} trips</p>
                </div>
                {/* Bar */}
                <div
                  className="w-full max-w-12 bg-gradient-to-t from-green-600 to-green-400 rounded-t-lg transition-all duration-300 hover:from-green-700 hover:to-green-500 cursor-pointer"
                  style={{ height: `${height}%`, minHeight: '8px' }}
                />
              </div>
              <span className="text-xs text-gray-500 font-medium">{day.date}</span>
            </div>
          );
        })}
      </div>

      {/* Summary row */}
      <div className="flex items-center justify-between text-sm border-t pt-4">
        <div>
          <span className="text-gray-500">Total: </span>
          <span className="font-semibold text-gray-900">
            {formatCurrency(data.reduce((sum, d) => sum + d.amount, 0))}
          </span>
        </div>
        <div>
          <span className="text-gray-500">Trips: </span>
          <span className="font-semibold text-gray-900">
            {data.reduce((sum, d) => sum + d.trips, 0)}
          </span>
        </div>
        <div>
          <span className="text-gray-500">Avg/day: </span>
          <span className="font-semibold text-gray-900">
            {formatCurrency(data.reduce((sum, d) => sum + d.amount, 0) / data.length)}
          </span>
        </div>
      </div>
    </div>
  );
}

interface WithdrawModalProps {
  onClose: () => void;
  balance: number;
}

function WithdrawModal({ onClose, balance }: WithdrawModalProps) {
  const [amount, setAmount] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency: 'NGN',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  };

  const handleWithdraw = async () => {
    const withdrawAmount = parseFloat(amount);
    if (isNaN(withdrawAmount) || withdrawAmount <= 0) {
      toast.error('Please enter a valid amount');
      return;
    }

    if (withdrawAmount > balance) {
      toast.error('Insufficient balance');
      return;
    }

    if (withdrawAmount < 1000) {
      toast.error('Minimum withdrawal amount is N1,000');
      return;
    }

    setIsLoading(true);
    try {
      await api.post('/drivers/earnings/withdraw', { amount: withdrawAmount });
      toast.success('Withdrawal request submitted successfully');
      onClose();
    } catch (error: any) {
      const message = error.response?.data?.message || 'Withdrawal failed. Please try again.';
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  };

  const quickAmounts = [5000, 10000, 20000, 50000];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-md mx-4 animate-fade-in">
        <div className="p-6 border-b border-gray-200">
          <h2 className="text-lg font-semibold text-gray-900">Withdraw Earnings</h2>
        </div>
        <div className="p-6 space-y-4">
          <div>
            <p className="text-sm text-gray-500">Available Balance</p>
            <p className="text-2xl font-bold text-gray-900">{formatCurrency(balance)}</p>
          </div>

          {/* Quick amount buttons */}
          <div>
            <p className="text-sm text-gray-500 mb-2">Quick Select</p>
            <div className="grid grid-cols-4 gap-2">
              {quickAmounts.map((quickAmount) => (
                <button
                  key={quickAmount}
                  onClick={() => setAmount(quickAmount.toString())}
                  disabled={quickAmount > balance}
                  className={`px-2 py-2 text-sm font-medium rounded-lg transition-colors ${
                    amount === quickAmount.toString()
                      ? 'bg-green-600 text-white'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200 disabled:opacity-50 disabled:cursor-not-allowed'
                  }`}
                >
                  {formatCurrency(quickAmount).replace('NGN', 'N')}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Amount to Withdraw
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">N</span>
              <input
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Enter amount"
                className="w-full pl-8 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
              />
            </div>
            <p className="text-xs text-gray-400 mt-1">Minimum withdrawal: N1,000</p>
          </div>

          <div className="bg-gray-50 rounded-lg p-4">
            <p className="text-sm text-gray-600">
              Withdrawals are processed within 24 hours and sent to your registered bank account.
            </p>
          </div>
        </div>
        <div className="p-6 border-t border-gray-200 flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 font-medium rounded-lg hover:bg-gray-50 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleWithdraw}
            disabled={isLoading || !amount}
            className="flex-1 px-4 py-2 bg-green-600 text-white font-medium rounded-lg hover:bg-green-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLoading ? 'Processing...' : 'Withdraw'}
          </button>
        </div>
      </div>
    </div>
  );
}
