import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import { api } from '../../services/api';

interface Transaction {
  id: string;
  type: 'ride' | 'tip' | 'bonus' | 'withdrawal' | 'adjustment';
  amount: number;
  description: string;
  createdAt: string;
  status: 'completed' | 'pending' | 'failed';
  rideId?: string;
}

type FilterType = 'all' | 'rides' | 'bonuses' | 'withdrawals';

export function TransactionHistoryScreen({ navigation }: any) {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [filter, setFilter] = useState<FilterType>('all');
  const [hasMore, setHasMore] = useState(true);
  const [page, setPage] = useState(1);

  useEffect(() => {
    loadTransactions(true);
  }, [filter]);

  const loadTransactions = async (reset: boolean = false) => {
    try {
      if (reset) {
        setIsLoading(true);
        setPage(1);
      }

      const currentPage = reset ? 1 : page;
      const response = await api.get('/drivers/transactions', {
        params: { page: currentPage, limit: 20, filter },
      });

      const newTransactions = response.data?.transactions || [];
      setTransactions(reset ? newTransactions : [...transactions, ...newTransactions]);
      setHasMore(newTransactions.length === 20);
      setPage(currentPage + 1);
    } catch (error) {
      console.error('Failed to load transactions:', error);
      // Mock data for development
      const mockTransactions: Transaction[] = [
        {
          id: '1',
          type: 'ride',
          amount: 2500,
          description: 'Ride from Ikeja to Victoria Island',
          createdAt: new Date().toISOString(),
          status: 'completed',
          rideId: 'ride-001',
        },
        {
          id: '2',
          type: 'tip',
          amount: 300,
          description: 'Tip from passenger',
          createdAt: new Date(Date.now() - 1800000).toISOString(),
          status: 'completed',
        },
        {
          id: '3',
          type: 'bonus',
          amount: 500,
          description: 'Peak hours bonus - Morning rush',
          createdAt: new Date(Date.now() - 3600000).toISOString(),
          status: 'completed',
        },
        {
          id: '4',
          type: 'ride',
          amount: 1800,
          description: 'Ride from Yaba to Surulere',
          createdAt: new Date(Date.now() - 7200000).toISOString(),
          status: 'completed',
          rideId: 'ride-002',
        },
        {
          id: '5',
          type: 'withdrawal',
          amount: -25000,
          description: 'Bank transfer to First Bank ****1234',
          createdAt: new Date(Date.now() - 86400000).toISOString(),
          status: 'completed',
        },
        {
          id: '6',
          type: 'ride',
          amount: 3200,
          description: 'Ride from Lekki to Murtala Muhammed Airport',
          createdAt: new Date(Date.now() - 90000000).toISOString(),
          status: 'completed',
          rideId: 'ride-003',
        },
        {
          id: '7',
          type: 'bonus',
          amount: 1000,
          description: 'Weekend challenge completion bonus',
          createdAt: new Date(Date.now() - 172800000).toISOString(),
          status: 'completed',
        },
        {
          id: '8',
          type: 'tip',
          amount: 500,
          description: 'Tip from passenger',
          createdAt: new Date(Date.now() - 180000000).toISOString(),
          status: 'completed',
        },
        {
          id: '9',
          type: 'withdrawal',
          amount: -15000,
          description: 'Bank transfer to GTBank ****5678',
          createdAt: new Date(Date.now() - 259200000).toISOString(),
          status: 'pending',
        },
        {
          id: '10',
          type: 'ride',
          amount: 2100,
          description: 'Ride from Ajah to Ikoyi',
          createdAt: new Date(Date.now() - 345600000).toISOString(),
          status: 'completed',
          rideId: 'ride-004',
        },
      ];

      // Apply filter
      const filteredTransactions = filter === 'all' ? mockTransactions :
        filter === 'rides' ? mockTransactions.filter(t => t.type === 'ride' || t.type === 'tip') :
        filter === 'bonuses' ? mockTransactions.filter(t => t.type === 'bonus') :
        mockTransactions.filter(t => t.type === 'withdrawal');

      setTransactions(reset ? filteredTransactions : [...transactions, ...filteredTransactions]);
      setHasMore(false);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
      setIsLoadingMore(false);
    }
  };

  const handleRefresh = useCallback(() => {
    setIsRefreshing(true);
    loadTransactions(true);
  }, [filter]);

  const handleLoadMore = () => {
    if (!isLoadingMore && hasMore) {
      setIsLoadingMore(true);
      loadTransactions(false);
    }
  };

  const formatCurrency = (amount: number) => {
    return `₦${Math.abs(amount).toLocaleString()}`;
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));

    if (hours < 1) return 'Just now';
    if (hours < 24) return `${hours}h ago`;
    if (days < 7) return `${days}d ago`;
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

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'completed': return '#34C759';
      case 'pending': return '#FF9500';
      case 'failed': return '#FF3B30';
      default: return '#666';
    }
  };

  const renderTransaction = ({ item }: { item: Transaction }) => (
    <TouchableOpacity
      style={styles.transactionItem}
      onPress={() => item.rideId && navigation.navigate('RideDetails', { rideId: item.rideId })}
      disabled={!item.rideId}
    >
      <View
        style={[
          styles.transactionIcon,
          { backgroundColor: `${getTransactionColor(item.type)}15` },
        ]}
      >
        <Icon
          name={getTransactionIcon(item.type)}
          size={20}
          color={getTransactionColor(item.type)}
        />
      </View>
      <View style={styles.transactionInfo}>
        <Text style={styles.transactionDescription}>{item.description}</Text>
        <View style={styles.transactionMeta}>
          <Text style={styles.transactionTime}>{formatDate(item.createdAt)}</Text>
          {item.status !== 'completed' && (
            <View style={[styles.statusBadge, { backgroundColor: `${getStatusColor(item.status)}15` }]}>
              <Text style={[styles.statusText, { color: getStatusColor(item.status) }]}>
                {item.status}
              </Text>
            </View>
          )}
        </View>
      </View>
      <Text
        style={[
          styles.transactionAmount,
          item.amount < 0 && styles.transactionAmountNegative,
        ]}
      >
        {item.amount < 0 ? '-' : '+'}{formatCurrency(item.amount)}
      </Text>
    </TouchableOpacity>
  );

  const renderFooter = () => {
    if (!isLoadingMore) return null;
    return (
      <View style={styles.footerLoader}>
        <ActivityIndicator size="small" color="#007AFF" />
      </View>
    );
  };

  if (isLoading && transactions.length === 0) {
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
        <Text style={styles.headerTitle}>Transaction History</Text>
        <View style={{ width: 24 }} />
      </View>

      {/* Filters */}
      <View style={styles.filterContainer}>
        {(['all', 'rides', 'bonuses', 'withdrawals'] as FilterType[]).map((f) => (
          <TouchableOpacity
            key={f}
            style={[styles.filterChip, filter === f && styles.filterChipActive]}
            onPress={() => setFilter(f)}
          >
            <Text style={[styles.filterChipText, filter === f && styles.filterChipTextActive]}>
              {f.charAt(0).toUpperCase() + f.slice(1)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <FlatList
        data={transactions}
        renderItem={renderTransaction}
        keyExtractor={(item) => item.id}
        style={styles.list}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor="#007AFF"
          />
        }
        onEndReached={handleLoadMore}
        onEndReachedThreshold={0.5}
        ListFooterComponent={renderFooter}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Icon name="receipt-outline" size={48} color="#999" />
            <Text style={styles.emptyText}>No transactions found</Text>
          </View>
        }
      />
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
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFF',
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#F0F0F0',
  },
  filterChipActive: {
    backgroundColor: '#007AFF',
  },
  filterChipText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#666',
  },
  filterChipTextActive: {
    color: '#FFF',
  },
  list: {
    flex: 1,
  },
  listContent: {
    padding: 16,
  },
  transactionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    padding: 16,
    borderRadius: 12,
    marginBottom: 8,
  },
  transactionIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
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
  transactionMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    gap: 8,
  },
  transactionTime: {
    fontSize: 12,
    color: '#999',
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  transactionAmount: {
    fontSize: 16,
    fontWeight: '600',
    color: '#34C759',
  },
  transactionAmountNegative: {
    color: '#FF3B30',
  },
  footerLoader: {
    paddingVertical: 20,
    alignItems: 'center',
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 60,
  },
  emptyText: {
    fontSize: 16,
    color: '#999',
    marginTop: 12,
  },
});
