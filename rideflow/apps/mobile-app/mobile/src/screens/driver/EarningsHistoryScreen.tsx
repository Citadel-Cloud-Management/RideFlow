import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import { api } from '../../services/api';

interface EarningsPeriod {
  id: string;
  period: string;
  startDate: string;
  endDate: string;
  totalEarnings: number;
  totalRides: number;
  totalHours: number;
  bonuses: number;
  tips: number;
}

export function EarningsHistoryScreen({ navigation }: any) {
  const [earningsHistory, setEarningsHistory] = useState<EarningsPeriod[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selectedFilter, setSelectedFilter] = useState<'weekly' | 'monthly'>('weekly');

  useEffect(() => {
    loadEarningsHistory();
  }, [selectedFilter]);

  const loadEarningsHistory = async () => {
    try {
      setIsLoading(true);
      const response = await api.get('/drivers/earnings/history', {
        params: { period: selectedFilter },
      });
      setEarningsHistory(response.data?.history || []);
    } catch (error) {
      console.error('Failed to load earnings history:', error);
      // Mock data for development
      const mockData: EarningsPeriod[] = selectedFilter === 'weekly' ? [
        {
          id: '1',
          period: 'This Week',
          startDate: '2024-01-08',
          endDate: '2024-01-14',
          totalEarnings: 45200,
          totalRides: 42,
          totalHours: 38.5,
          bonuses: 5200,
          tips: 3500,
        },
        {
          id: '2',
          period: 'Last Week',
          startDate: '2024-01-01',
          endDate: '2024-01-07',
          totalEarnings: 38500,
          totalRides: 35,
          totalHours: 32,
          bonuses: 3800,
          tips: 2800,
        },
        {
          id: '3',
          period: 'Dec 25 - Dec 31',
          startDate: '2023-12-25',
          endDate: '2023-12-31',
          totalEarnings: 52000,
          totalRides: 48,
          totalHours: 42,
          bonuses: 8500,
          tips: 4200,
        },
        {
          id: '4',
          period: 'Dec 18 - Dec 24',
          startDate: '2023-12-18',
          endDate: '2023-12-24',
          totalEarnings: 41000,
          totalRides: 38,
          totalHours: 35,
          bonuses: 4000,
          tips: 3000,
        },
      ] : [
        {
          id: '1',
          period: 'January 2024',
          startDate: '2024-01-01',
          endDate: '2024-01-31',
          totalEarnings: 125750,
          totalRides: 156,
          totalHours: 145,
          bonuses: 15200,
          tips: 8500,
        },
        {
          id: '2',
          period: 'December 2023',
          startDate: '2023-12-01',
          endDate: '2023-12-31',
          totalEarnings: 142000,
          totalRides: 178,
          totalHours: 162,
          bonuses: 22000,
          tips: 12000,
        },
        {
          id: '3',
          period: 'November 2023',
          startDate: '2023-11-01',
          endDate: '2023-11-30',
          totalEarnings: 98500,
          totalRides: 124,
          totalHours: 118,
          bonuses: 8500,
          tips: 6200,
        },
      ];
      setEarningsHistory(mockData);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  const handleRefresh = () => {
    setIsRefreshing(true);
    loadEarningsHistory();
  };

  const formatCurrency = (amount: number) => {
    return `₦${amount.toLocaleString()}`;
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
  };

  if (isLoading && earningsHistory.length === 0) {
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
        <Text style={styles.headerTitle}>Earnings History</Text>
        <View style={{ width: 24 }} />
      </View>

      {/* Filter */}
      <View style={styles.filterContainer}>
        <TouchableOpacity
          style={[styles.filterButton, selectedFilter === 'weekly' && styles.filterButtonActive]}
          onPress={() => setSelectedFilter('weekly')}
        >
          <Text style={[
            styles.filterButtonText,
            selectedFilter === 'weekly' && styles.filterButtonTextActive,
          ]}>
            Weekly
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.filterButton, selectedFilter === 'monthly' && styles.filterButtonActive]}
          onPress={() => setSelectedFilter('monthly')}
        >
          <Text style={[
            styles.filterButtonText,
            selectedFilter === 'monthly' && styles.filterButtonTextActive,
          ]}>
            Monthly
          </Text>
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
        {earningsHistory.map((period) => (
          <View key={period.id} style={styles.periodCard}>
            <View style={styles.periodHeader}>
              <View>
                <Text style={styles.periodTitle}>{period.period}</Text>
                <Text style={styles.periodDates}>
                  {formatDate(period.startDate)} - {formatDate(period.endDate)}
                </Text>
              </View>
              <Text style={styles.periodAmount}>{formatCurrency(period.totalEarnings)}</Text>
            </View>

            <View style={styles.periodStats}>
              <View style={styles.periodStat}>
                <Icon name="car-outline" size={18} color="#666" />
                <Text style={styles.periodStatValue}>{period.totalRides}</Text>
                <Text style={styles.periodStatLabel}>Rides</Text>
              </View>
              <View style={styles.periodStat}>
                <Icon name="time-outline" size={18} color="#666" />
                <Text style={styles.periodStatValue}>{period.totalHours.toFixed(1)}h</Text>
                <Text style={styles.periodStatLabel}>Hours</Text>
              </View>
              <View style={styles.periodStat}>
                <Icon name="flash-outline" size={18} color="#FF9500" />
                <Text style={styles.periodStatValue}>{formatCurrency(period.bonuses)}</Text>
                <Text style={styles.periodStatLabel}>Bonuses</Text>
              </View>
              <View style={styles.periodStat}>
                <Icon name="gift-outline" size={18} color="#34C759" />
                <Text style={styles.periodStatValue}>{formatCurrency(period.tips)}</Text>
                <Text style={styles.periodStatLabel}>Tips</Text>
              </View>
            </View>
          </View>
        ))}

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
  filterContainer: {
    flexDirection: 'row',
    padding: 16,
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
  scrollView: {
    flex: 1,
  },
  periodCard: {
    backgroundColor: '#FFF',
    marginHorizontal: 16,
    marginBottom: 12,
    borderRadius: 16,
    padding: 20,
  },
  periodHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  periodTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1A1A1A',
  },
  periodDates: {
    fontSize: 13,
    color: '#666',
    marginTop: 2,
  },
  periodAmount: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#34C759',
  },
  periodStats: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
  },
  periodStat: {
    alignItems: 'center',
  },
  periodStatValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1A1A1A',
    marginTop: 4,
  },
  periodStatLabel: {
    fontSize: 11,
    color: '#666',
    marginTop: 2,
  },
  bottomPadding: {
    height: 40,
  },
});
