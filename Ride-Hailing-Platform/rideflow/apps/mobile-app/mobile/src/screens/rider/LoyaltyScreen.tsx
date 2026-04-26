import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  RefreshControl,
  Dimensions,
  StatusBar,
  Platform,
  Share,
  Alert,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Ionicons';
import { useLoyaltyStore } from '../../store/loyaltyStore';
import { LoadingSpinner, Card } from '../../components';
import { formatNumber } from '../../utils/format';

const { width } = Dimensions.get('window');

const TIER_COLORS: Record<string, string> = {
  bronze: '#CD7F32',
  silver: '#C0C0C0',
  gold: '#FFD700',
  platinum: '#E5E4E2',
  diamond: '#B9F2FF',
};

const TIER_ICONS: Record<string, string> = {
  bronze: 'shield-outline',
  silver: 'shield',
  gold: 'trophy-outline',
  platinum: 'trophy',
  diamond: 'diamond-outline',
};

export function LoyaltyScreen() {
  const navigation = useNavigation();
  const {
    account,
    tierProgress,
    rewards,
    challenges,
    transactions,
    isLoading,
    error,
    fetchLoyaltyStatus,
    fetchRewards,
    fetchChallenges,
    redeemReward,
    joinChallenge,
    clearError,
  } = useLoyaltyStore();

  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'rewards' | 'challenges'>('overview');

  useEffect(() => {
    fetchLoyaltyStatus();
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchLoyaltyStatus();
    setRefreshing(false);
  }, []);

  const handleShareReferral = async () => {
    if (!account?.referralCode) return;

    try {
      await Share.share({
        message: `Join RideFlow with my referral code ${account.referralCode} and get bonus points on your first ride!`,
      });
    } catch (error) {
      // Handle error
    }
  };

  const handleRedeemReward = async (rewardId: string, pointsCost: number) => {
    if (!account || account.currentPoints < pointsCost) {
      Alert.alert('Insufficient Points', 'You don\'t have enough points to redeem this reward.');
      return;
    }

    Alert.alert(
      'Redeem Reward',
      `This will cost ${formatNumber(pointsCost)} points. Continue?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Redeem',
          onPress: async () => {
            try {
              await redeemReward(rewardId);
              Alert.alert('Success', 'Reward redeemed successfully!');
            } catch (error) {
              Alert.alert('Error', 'Failed to redeem reward. Please try again.');
            }
          },
        },
      ]
    );
  };

  const handleJoinChallenge = async (challengeId: string) => {
    try {
      await joinChallenge(challengeId);
      Alert.alert('Success', 'You\'ve joined the challenge!');
    } catch (error) {
      Alert.alert('Error', 'Failed to join challenge. Please try again.');
    }
  };

  if (isLoading && !account) {
    return <LoadingSpinner fullScreen />;
  }

  const tier = account?.tier?.toLowerCase() || 'bronze';
  const tierColor = TIER_COLORS[tier] || TIER_COLORS.bronze;

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={tierColor} />

      {/* Header */}
      <View style={[styles.header, { backgroundColor: tierColor }]}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <Icon name="arrow-back" size={24} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Rewards</Text>
        <TouchableOpacity style={styles.historyButton} onPress={() => navigation.navigate('PointsHistory' as never)}>
          <Icon name="time-outline" size={24} color="#FFF" />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={tierColor} />
        }
      >
        {/* Tier Card */}
        <View style={[styles.tierCard, { backgroundColor: tierColor }]}>
          <View style={styles.tierHeader}>
            <View style={styles.tierBadge}>
              <Icon name={TIER_ICONS[tier] || 'shield-outline'} size={32} color="#FFF" />
            </View>
            <View style={styles.tierInfo}>
              <Text style={styles.tierName}>{tier.charAt(0).toUpperCase() + tier.slice(1)} Member</Text>
              <Text style={styles.tierSubtext}>Keep riding to level up!</Text>
            </View>
          </View>

          <View style={styles.pointsContainer}>
            <Text style={styles.pointsValue}>{formatNumber(account?.currentPoints || 0)}</Text>
            <Text style={styles.pointsLabel}>Available Points</Text>
          </View>

          {tierProgress && tierProgress.nextTier && (
            <View style={styles.progressContainer}>
              <View style={styles.progressBar}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${tierProgress.progressPercentage}%` },
                  ]}
                />
              </View>
              <Text style={styles.progressText}>
                {formatNumber(tierProgress.pointsToNextTier)} points to {tierProgress.nextTier}
              </Text>
            </View>
          )}
        </View>

        {/* Quick Stats */}
        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{formatNumber(account?.lifetimePoints || 0)}</Text>
            <Text style={styles.statLabel}>Lifetime Points</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{account?.referralCount || 0}</Text>
            <Text style={styles.statLabel}>Referrals</Text>
          </View>
        </View>

        {/* Tab Navigation */}
        <View style={styles.tabContainer}>
          {(['overview', 'rewards', 'challenges'] as const).map((tab) => (
            <TouchableOpacity
              key={tab}
              style={[styles.tab, activeTab === tab && styles.activeTab]}
              onPress={() => setActiveTab(tab)}
            >
              <Text style={[styles.tabText, activeTab === tab && styles.activeTabText]}>
                {tab.charAt(0).toUpperCase() + tab.slice(1)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Tab Content */}
        {activeTab === 'overview' && (
          <View style={styles.tabContent}>
            {/* Referral Card */}
            <Card style={styles.referralCard}>
              <View style={styles.referralContent}>
                <Icon name="gift-outline" size={40} color="#7C3AED" />
                <View style={styles.referralInfo}>
                  <Text style={styles.referralTitle}>Invite Friends</Text>
                  <Text style={styles.referralText}>
                    Share your code and earn 500 points for each friend who signs up!
                  </Text>
                </View>
              </View>
              <View style={styles.referralCodeContainer}>
                <Text style={styles.referralCode}>{account?.referralCode || '------'}</Text>
                <TouchableOpacity style={styles.shareButton} onPress={handleShareReferral}>
                  <Icon name="share-social-outline" size={20} color="#FFF" />
                  <Text style={styles.shareButtonText}>Share</Text>
                </TouchableOpacity>
              </View>
            </Card>

            {/* Recent Transactions */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Recent Activity</Text>
              {transactions.length > 0 ? (
                transactions.slice(0, 5).map((transaction) => (
                  <View key={transaction.id} style={styles.transactionItem}>
                    <View style={styles.transactionIcon}>
                      <Icon
                        name={transaction.points > 0 ? 'add-circle' : 'remove-circle'}
                        size={24}
                        color={transaction.points > 0 ? '#22C55E' : '#EF4444'}
                      />
                    </View>
                    <View style={styles.transactionInfo}>
                      <Text style={styles.transactionDesc}>{transaction.description}</Text>
                      <Text style={styles.transactionDate}>
                        {new Date(transaction.createdAt).toLocaleDateString()}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.transactionPoints,
                        { color: transaction.points > 0 ? '#22C55E' : '#EF4444' },
                      ]}
                    >
                      {transaction.points > 0 ? '+' : ''}{formatNumber(transaction.points)}
                    </Text>
                  </View>
                ))
              ) : (
                <Text style={styles.emptyText}>No recent activity</Text>
              )}
            </View>
          </View>
        )}

        {activeTab === 'rewards' && (
          <View style={styles.tabContent}>
            {rewards.length > 0 ? (
              rewards.map((reward) => (
                <Card key={reward.id} style={styles.rewardCard}>
                  <View style={styles.rewardHeader}>
                    <View style={styles.rewardIconContainer}>
                      <Icon
                        name={
                          reward.type === 'DISCOUNT' ? 'pricetag' :
                          reward.type === 'FREE_RIDE' ? 'car' : 'gift'
                        }
                        size={28}
                        color="#7C3AED"
                      />
                    </View>
                    <View style={styles.rewardInfo}>
                      <Text style={styles.rewardName}>{reward.name}</Text>
                      <Text style={styles.rewardDesc}>{reward.description}</Text>
                    </View>
                  </View>
                  <View style={styles.rewardFooter}>
                    <View style={styles.pointsCost}>
                      <Icon name="star" size={16} color="#F59E0B" />
                      <Text style={styles.pointsCostText}>{formatNumber(reward.pointsCost)} pts</Text>
                    </View>
                    <TouchableOpacity
                      style={[
                        styles.redeemButton,
                        (account?.currentPoints || 0) < reward.pointsCost && styles.redeemButtonDisabled,
                      ]}
                      onPress={() => handleRedeemReward(reward.id, reward.pointsCost)}
                      disabled={(account?.currentPoints || 0) < reward.pointsCost}
                    >
                      <Text style={styles.redeemButtonText}>Redeem</Text>
                    </TouchableOpacity>
                  </View>
                </Card>
              ))
            ) : (
              <View style={styles.emptyContainer}>
                <Icon name="gift-outline" size={64} color="#D1D5DB" />
                <Text style={styles.emptyTitle}>No Rewards Available</Text>
                <Text style={styles.emptyText}>Check back later for exciting rewards!</Text>
              </View>
            )}
          </View>
        )}

        {activeTab === 'challenges' && (
          <View style={styles.tabContent}>
            {challenges.length > 0 ? (
              challenges.map((challenge) => (
                <Card key={challenge.id} style={styles.challengeCard}>
                  <View style={styles.challengeHeader}>
                    <View style={styles.challengeIconContainer}>
                      <Icon name="flag" size={24} color="#FFF" />
                    </View>
                    <View style={styles.challengeInfo}>
                      <Text style={styles.challengeName}>{challenge.name}</Text>
                      <Text style={styles.challengeDesc}>{challenge.description}</Text>
                    </View>
                  </View>
                  <View style={styles.challengeProgress}>
                    <View style={styles.challengeProgressBar}>
                      <View
                        style={[
                          styles.challengeProgressFill,
                          { width: `${(challenge.currentProgress / challenge.targetValue) * 100}%` },
                        ]}
                      />
                    </View>
                    <Text style={styles.challengeProgressText}>
                      {challenge.currentProgress} / {challenge.targetValue}
                    </Text>
                  </View>
                  <View style={styles.challengeFooter}>
                    <View style={styles.challengeReward}>
                      <Icon name="star" size={16} color="#F59E0B" />
                      <Text style={styles.challengeRewardText}>
                        +{formatNumber(challenge.rewardPoints)} pts
                      </Text>
                    </View>
                    <Text style={styles.challengeExpiry}>
                      Ends {new Date(challenge.endDate).toLocaleDateString()}
                    </Text>
                  </View>
                </Card>
              ))
            ) : (
              <View style={styles.emptyContainer}>
                <Icon name="flag-outline" size={64} color="#D1D5DB" />
                <Text style={styles.emptyTitle}>No Active Challenges</Text>
                <Text style={styles.emptyText}>New challenges coming soon!</Text>
              </View>
            )}
          </View>
        )}

        <View style={styles.bottomSpacer} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F9FAFB',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Platform.OS === 'ios' ? 60 : 20,
    paddingBottom: 16,
    paddingHorizontal: 16,
  },
  backButton: {
    padding: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#FFF',
  },
  historyButton: {
    padding: 8,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
  },
  tierCard: {
    borderRadius: 20,
    padding: 20,
    marginTop: -10,
    marginBottom: 16,
  },
  tierHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },
  tierBadge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  tierInfo: {
    marginLeft: 16,
  },
  tierName: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#FFF',
  },
  tierSubtext: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.8)',
    marginTop: 2,
  },
  pointsContainer: {
    alignItems: 'center',
    marginBottom: 20,
  },
  pointsValue: {
    fontSize: 48,
    fontWeight: 'bold',
    color: '#FFF',
  },
  pointsLabel: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.8)',
    marginTop: 4,
  },
  progressContainer: {
    marginTop: 8,
  },
  progressBar: {
    height: 8,
    backgroundColor: 'rgba(255,255,255,0.3)',
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: 8,
    backgroundColor: '#FFF',
    borderRadius: 4,
  },
  progressText: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.9)',
    textAlign: 'center',
    marginTop: 8,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#FFF',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  statValue: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#1F2937',
  },
  statLabel: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 4,
  },
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: '#FFF',
    borderRadius: 12,
    padding: 4,
    marginBottom: 16,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 8,
  },
  activeTab: {
    backgroundColor: '#F3F4F6',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#6B7280',
  },
  activeTabText: {
    color: '#1F2937',
  },
  tabContent: {
    flex: 1,
  },
  referralCard: {
    marginBottom: 16,
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  referralContent: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  referralInfo: {
    flex: 1,
    marginLeft: 16,
  },
  referralTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#5B21B6',
  },
  referralText: {
    fontSize: 13,
    color: '#7C3AED',
    marginTop: 4,
  },
  referralCodeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  referralCode: {
    flex: 1,
    fontSize: 20,
    fontWeight: 'bold',
    color: '#5B21B6',
    letterSpacing: 2,
  },
  shareButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#7C3AED',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    gap: 6,
  },
  shareButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFF',
  },
  section: {
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
    marginBottom: 12,
  },
  transactionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    padding: 12,
    borderRadius: 12,
    marginBottom: 8,
  },
  transactionIcon: {
    marginRight: 12,
  },
  transactionInfo: {
    flex: 1,
  },
  transactionDesc: {
    fontSize: 14,
    fontWeight: '500',
    color: '#1F2937',
  },
  transactionDate: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
  },
  transactionPoints: {
    fontSize: 16,
    fontWeight: '600',
  },
  rewardCard: {
    marginBottom: 12,
  },
  rewardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  rewardIconContainer: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#F3E8FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  rewardInfo: {
    flex: 1,
    marginLeft: 12,
  },
  rewardName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
  },
  rewardDesc: {
    fontSize: 13,
    color: '#6B7280',
    marginTop: 4,
  },
  rewardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    paddingTop: 12,
  },
  pointsCost: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  pointsCostText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#F59E0B',
  },
  redeemButton: {
    backgroundColor: '#7C3AED',
    paddingVertical: 8,
    paddingHorizontal: 20,
    borderRadius: 8,
  },
  redeemButtonDisabled: {
    backgroundColor: '#D1D5DB',
  },
  redeemButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFF',
  },
  challengeCard: {
    marginBottom: 12,
  },
  challengeHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  challengeIconContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#22C55E',
    justifyContent: 'center',
    alignItems: 'center',
  },
  challengeInfo: {
    flex: 1,
    marginLeft: 12,
  },
  challengeName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
  },
  challengeDesc: {
    fontSize: 13,
    color: '#6B7280',
    marginTop: 4,
  },
  challengeProgress: {
    marginBottom: 12,
  },
  challengeProgressBar: {
    height: 8,
    backgroundColor: '#E5E7EB',
    borderRadius: 4,
    overflow: 'hidden',
  },
  challengeProgressFill: {
    height: 8,
    backgroundColor: '#22C55E',
    borderRadius: 4,
  },
  challengeProgressText: {
    fontSize: 12,
    color: '#6B7280',
    textAlign: 'right',
    marginTop: 4,
  },
  challengeFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  challengeReward: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  challengeRewardText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#F59E0B',
  },
  challengeExpiry: {
    fontSize: 12,
    color: '#9CA3AF',
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#374151',
    marginTop: 16,
  },
  emptyText: {
    fontSize: 14,
    color: '#6B7280',
    marginTop: 8,
    textAlign: 'center',
  },
  bottomSpacer: {
    height: 100,
  },
});
