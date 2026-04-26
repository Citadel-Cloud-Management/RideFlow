import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  Dimensions,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import { api } from '../../services/api';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

interface EarningsData {
  totalEarnings: number;
  todayEarnings: number;
  weekEarnings: number;
  monthEarnings: number;
  pendingPayout: number;
  availableBalance: number;
  totalRides: number;
  todayRides: number;
  averageRating: number;
  acceptanceRate: number;
  completionRate: number;
  onlineHours: number;
  peakHoursBonus: number;
  tips: number;
}

interface DailyEarning {
  date: string;
  amount: number;
  rides: number;
}

interface Transaction {
  id: string;
  type: 'ride' | 'tip' | 'bonus' | 'withdrawal' | 'adjustment';
  amount: number;
  description: string;
  createdAt: string;
  status: 'completed' | 'pending' | 'failed';
}

type TimeFilter = 'today' | 'week' | 'month';

export function EarningsScreen({ navigation }: any) {
  const [earnings, setEarnings] = useState<EarningsData | null>(null);
  const [dailyEarnings, setDailyEarnings] = useState<DailyEarning[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [timeFilter, setTimeFilter] = useState<TimeFilter>('week');

  useEffect(() => {
    loadEarningsData();
  }, [timeFilter]);

  const loadEarningsData = async () => {
    try {
      setIsLoading(true);
      const [earningsRes, transactionsRes] = await Promise.all([
        api.get('/drivers/earnings', { params: { period: timeFilter } }),
        api.get('/drivers/transactions', { params: { limit: 10 } }),
      ]);

      setEarnings(earningsRes.data);
      setTransactions(transactionsRes.data?.transactions || []);
      setDailyEarnings(earningsRes.data?.dailyBreakdown || []);
    } catch (error) {
      console.error('Failed to load earnings:', error);
      // Mock data for development
      setEarnings({
        totalEarnings: 125750,
        todayEarnings: 8500,
        weekEarnings: 45200,
        monthEarnings: 125750,
        pendingPayout: 15000,
        availableBalance: 32500,
        totalRides: 156,
        todayRides: 12,
        averageRating: 4.85,
        acceptanceRate: 92,
        completionRate: 98,
        onlineHours: 45.5,
        peakHoursBonus: 5200,
        tips: 3500,
      });

      setDailyEarnings([
        { date: 'Mon', amount: 6500, rides: 8 },
        { date: 'Tue', amount: 7200, rides: 10 },
        { date: 'Wed', amount: 5800, rides: 7 },
        { date: 'Thu', amount: 8100, rides: 11 },
        { date: 'Fri', amount: 9500, rides: 14 },
        { date: 'Sat', amount: 4500, rides: 6 },
        { date: 'Sun', amount: 3600, rides: 5 },
      ]);

      setTransactions([
        {
          id: '1',
          type: 'ride',
          amount: 1500,
          description: 'Ride from Ikeja to VI',
          createdAt: new Date().toISOString(),
          status: 'completed',
        },
        {
          id: '2',
          type: 'tip',
          amount: 200,
          description: 'Tip from rider',
          createdAt: new Date(Date.now() - 3600000).toISOString(),
          status: 'completed',
        },
        {
          id: '3',
          type: 'bonus',
          amount: 500,
          description: 'Peak hours bonus',
          createdAt: new Date(Date.now() - 7200000).toISOString(),
          status: 'completed',
        },
        {
          id: '4',
          type: 'ride',
          amount: 2200,
          description: 'Ride from Lekki to Airport',
          createdAt: new Date(Date.now() - 10800000).toISOString(),
          status: 'completed',
        },
        {
          id: '5',
          type: 'withdrawal',
          amount: -25000,
          description: 'Bank transfer',
          createdAt: new Date(Date.now() - 86400000).toISOString(),
          status: 'completed',
        },
      ]);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  const handleRefresh = useCallback(() => {
    setIsRefreshing(true);
    loadEarningsData();
  }, [timeFilter]);

  const handleWithdraw = () => {
    navigation.navigate('Withdrawal', { balance: earnings?.availableBalance || 0 });
  };

  const formatCurrency = (amount: number) => {
    return `₦${Math.abs(amount).toLocaleString()}`;
  };

  const formatTime = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const hours = Math.floor(diff / (1000 * 60 * 60));

    if (hours < 1) return 'Just now';
    if (hours < 24) return `${hours}h ago`;
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  const getTransactionIcon = (type: string) => {
    switch (type) {
      case 'ride': return 'car-outline';
      case 'tip': return 'gift-outline';
      case 'bonus': return 'star-outline';
      case 'withdrawal': return 'arrow-down-outline';
      default: return 'ellipse-outline';
    }
  };

  const getTransactionColor = (type: string) => {
    switch (type) {
      case 'ride': return '#007AFF';
      case 'tip': return '#FF9500';
      case 'bonus': return '#34C759';
      case 'withdrawal': return '#FF3B30';
      default: return '#666';
    }
  };

  const maxDailyAmount = Math.max(...dailyEarnings.map(d => d.amount), 1);

  const renderEarningsChart = () => (
    <View style={styles.chartContainer}>
      <View style={styles.chartBars}>
        {dailyEarnings.map((day, index) => (
          <View key={index} style={styles.chartBarContainer}>
            <View style={styles.chartBarWrapper}>
              <View
                style={[
                  styles.chartBar,
                  {
                    height: `${(day.amount / maxDailyAmount) * 100}%`,
                    backgroundColor: index === dailyEarnings.length - 1 ? '#007AFF' : '#E0E0E0',
                  },
                ]}
              />
            </View>
            <Text style={[
              styles.chartLabel,
              index === dailyEarnings.length - 1 && styles.chartLabelActive,
            ]}>
              {day.date}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );

  if (isLoading && !earnings) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#007AFF" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Icon name="arrow-back" size={24} color="#333" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Earnings</Text>
        <TouchableOpacity onPress={() => navigation.navigate('EarningsHistory')}>
          <Icon name="calendar-outline" size={24} color="#007AFF" />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor="#007AFF"
          />
        }
      >
        {/* Balance Card */}
        <View style={styles.balanceCard}>
          <View style={styles.balanceRow}>
            <View>
              <Text style={styles.balanceLabel}>Available Balance</Text>
              <Text style={styles.balanceAmount}>
                {formatCurrency(earnings?.availableBalance || 0)}
              </Text>
            </View>
            <TouchableOpacity style={styles.withdrawButton} onPress={handleWithdraw}>
              <Icon name="wallet-outline" size={18} color="#FFF" />
              <Text style={styles.withdrawButtonText}>Withdraw</Text>
            </TouchableOpacity>
          </View>
          {(earnings?.pendingPayout || 0) > 0 && (
            <View style={styles.pendingRow}>
              <Icon name="time-outline" size={16} color="#FF9500" />
              <Text style={styles.pendingText}>
                {formatCurrency(earnings?.pendingPayout || 0)} pending
              </Text>
            </View>
          )}
        </View>

        {/* Time Filter */}
        <View style={styles.filterContainer}>
          {(['today', 'week', 'month'] as TimeFilter[]).map((filter) => (
            <TouchableOpacity
              key={filter}
              style={[styles.filterButton, timeFilter === filter && styles.filterButtonActive]}
              onPress={() => setTimeFilter(filter)}
            >
              <Text style={[
                styles.filterButtonText,
                timeFilter === filter && styles.filterButtonTextActive,
              ]}>
                {filter.charAt(0).toUpperCase() + filter.slice(1)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Earnings Summary */}
        <View style={styles.summaryCard}>
          <View style={styles.summaryHeader}>
            <Text style={styles.summaryTitle}>
              {timeFilter === 'today' ? "Today's" : timeFilter === 'week' ? 'This Week' : 'This Month'} Earnings
            </Text>
            <Text style={styles.summaryAmount}>
              {formatCurrency(
                timeFilter === 'today'
                  ? earnings?.todayEarnings || 0
                  : timeFilter === 'week'
                  ? earnings?.weekEarnings || 0
                  : earnings?.monthEarnings || 0
              )}
            </Text>
          </View>

          {/* Chart */}
          {timeFilter !== 'today' && renderEarningsChart()}

          {/* Stats Grid */}
          <View style={styles.statsGrid}>
            <View style={styles.statCard}>
              <Icon name="car-outline" size={24} color="#007AFF" />
              <Text style={styles.statValue}>
                {timeFilter === 'today' ? earnings?.todayRides : earnings?.totalRides}
              </Text>
              <Text style={styles.statLabel}>Rides</Text>
            </View>
            <View style={styles.statCard}>
              <Icon name="time-outline" size={24} color="#34C759" />
              <Text style={styles.statValue}>{earnings?.onlineHours?.toFixed(1)}h</Text>
              <Text style={styles.statLabel}>Online</Text>
            </View>
            <View style={styles.statCard}>
              <Icon name="star" size={24} color="#FFD700" />
              <Text style={styles.statValue}>{earnings?.averageRating?.toFixed(2)}</Text>
              <Text style={styles.statLabel}>Rating</Text>
            </View>
          </View>
        </View>

        {/* Performance Stats */}
        <View style={styles.performanceCard}>
          <Text style={styles.sectionTitle}>Performance</Text>

          <View style={styles.performanceRow}>
            <View style={styles.performanceItem}>
              <View style={styles.performanceHeader}>
                <Text style={styles.performanceLabel}>Acceptance Rate</Text>
                <Text style={styles.performanceValue}>{earnings?.acceptanceRate}%</Text>
              </View>
              <View style={styles.progressBar}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${earnings?.acceptanceRate || 0}%`, backgroundColor: '#34C759' },
                  ]}
                />
              </View>
            </View>
          </View>

          <View style={styles.performanceRow}>
            <View style={styles.performanceItem}>
              <View style={styles.performanceHeader}>
                <Text style={styles.performanceLabel}>Completion Rate</Text>
                <Text style={styles.performanceValue}>{earnings?.completionRate}%</Text>
              </View>
              <View style={styles.progressBar}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${earnings?.completionRate || 0}%`, backgroundColor: '#007AFF' },
                  ]}
                />
              </View>
            </View>
          </View>
        </View>

        {/* Bonus Breakdown */}
        <View style={styles.bonusCard}>
          <Text style={styles.sectionTitle}>Bonuses & Tips</Text>

          <View style={styles.bonusRow}>
            <View style={styles.bonusItem}>
              <View style={[styles.bonusIcon, { backgroundColor: '#FF950015' }]}>
                <Icon name="flash-outline" size={20} color="#FF9500" />
              </View>
              <View style={styles.bonusInfo}>
                <Text style={styles.bonusLabel}>Peak Hours Bonus</Text>
                <Text style={styles.bonusValue}>
                  {formatCurrency(earnings?.peakHoursBonus || 0)}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.bonusRow}>
            <View style={styles.bonusItem}>
              <View style={[styles.bonusIcon, { backgroundColor: '#34C75915' }]}>
                <Icon name="gift-outline" size={20} color="#34C759" />
              </View>
              <View style={styles.bonusInfo}>
                <Text style={styles.bonusLabel}>Tips from Riders</Text>
                <Text style={styles.bonusValue}>{formatCurrency(earnings?.tips || 0)}</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Recent Transactions */}
        <View style={styles.transactionsCard}>
          <View style={styles.transactionsHeader}>
            <Text style={styles.sectionTitle}>Recent Transactions</Text>
            <TouchableOpacity onPress={() => navigation.navigate('TransactionHistory')}>
              <Text style={styles.seeAllText}>See All</Text>
            </TouchableOpacity>
          </View>

          {transactions.map((transaction) => (
            <View key={transaction.id} style={styles.transactionItem}>
              <View
                style={[
                  styles.transactionIcon,
                  { backgroundColor: `${getTransactionColor(transaction.type)}15` },
                ]}
              >
                <Icon
                  name={getTransactionIcon(transaction.type)}
                  size={20}
                  color={getTransactionColor(transaction.type)}
                />
              </View>
              <View style={styles.transactionInfo}>
                <Text style={styles.transactionDescription}>{transaction.description}</Text>
                <Text style={styles.transactionTime}>{formatTime(transaction.createdAt)}</Text>
              </View>
              <Text
                style={[
                  styles.transactionAmount,
                  transaction.amount < 0 && styles.transactionAmountNegative,
                ]}
              >
                {transaction.amount < 0 ? '-' : '+'}{formatCurrency(transaction.amount)}
              </Text>
            </View>
          ))}
        </View>

        <View style={styles.bottomPadding} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1A1A1A',
  },
  scrollView: {
    flex: 1,
  },
  balanceCard: {
    backgroundColor: '#007AFF',
    margin: 16,
    borderRadius: 16,
    padding: 20,
  },
  balanceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  balanceLabel: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.8)',
  },
  balanceAmount: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#FFF',
    marginTop: 4,
  },
  withdrawButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    gap: 6,
  },
  withdrawButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFF',
  },
  pendingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    gap: 6,
  },
  pendingText: {
    fontSize: 13,
    color: '#FF9500',
  },
  filterContainer: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    marginBottom: 16,
    gap: 8,
  },
  filterButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: '#FFF',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  filterButtonActive: {
    backgroundColor: '#007AFF',
    borderColor: '#007AFF',
  },
  filterButtonText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#666',
  },
  filterButtonTextActive: {
    color: '#FFF',
  },
  summaryCard: {
    backgroundColor: '#FFF',
    marginHorizontal: 16,
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
  },
  summaryHeader: {
    marginBottom: 20,
  },
  summaryTitle: {
    fontSize: 14,
    color: '#666',
  },
  summaryAmount: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#1A1A1A',
    marginTop: 4,
  },
  chartContainer: {
    marginBottom: 20,
  },
  chartBars: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    height: 100,
  },
  chartBarContainer: {
    flex: 1,
    alignItems: 'center',
  },
  chartBarWrapper: {
    width: 24,
    height: 80,
    justifyContent: 'flex-end',
    marginBottom: 8,
  },
  chartBar: {
    width: '100%',
    borderRadius: 4,
    minHeight: 4,
  },
  chartLabel: {
    fontSize: 11,
    color: '#999',
  },
  chartLabelActive: {
    color: '#007AFF',
    fontWeight: '600',
  },
  statsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  statCard: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    backgroundColor: '#F8F9FA',
    borderRadius: 12,
    marginHorizontal: 4,
  },
  statValue: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1A1A1A',
    marginTop: 8,
  },
  statLabel: {
    fontSize: 12,
    color: '#666',
    marginTop: 2,
  },
  performanceCard: {
    backgroundColor: '#FFF',
    marginHorizontal: 16,
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1A1A1A',
    marginBottom: 16,
  },
  performanceRow: {
    marginBottom: 16,
  },
  performanceItem: {},
  performanceHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  performanceLabel: {
    fontSize: 14,
    color: '#666',
  },
  performanceValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1A1A1A',
  },
  progressBar: {
    height: 8,
    backgroundColor: '#F0F0F0',
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  bonusCard: {
    backgroundColor: '#FFF',
    marginHorizontal: 16,
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
  },
  bonusRow: {
    marginBottom: 12,
  },
  bonusItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  bonusIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bonusInfo: {
    flex: 1,
    marginLeft: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  bonusLabel: {
    fontSize: 14,
    color: '#333',
  },
  bonusValue: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1A1A1A',
  },
  transactionsCard: {
    backgroundColor: '#FFF',
    marginHorizontal: 16,
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
  },
  transactionsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  seeAllText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#007AFF',
  },
  transactionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  transactionIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  transactionInfo: {
    flex: 1,
    marginLeft: 12,
  },
  transactionDescription: {
    fontSize: 14,
    color: '#1A1A1A',
  },
  transactionTime: {
    fontSize: 12,
    color: '#999',
    marginTop: 2,
  },
  transactionAmount: {
    fontSize: 16,
    fontWeight: '600',
    color: '#34C759',
  },
  transactionAmountNegative: {
    color: '#FF3B30',
  },
  bottomPadding: {
    height: 40,
  },
});
