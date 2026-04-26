import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';

interface FAQItem {
  id: string;
  question: string;
  answer: string;
  category: string;
}

const FAQ_ITEMS: FAQItem[] = [
  {
    id: '1',
    question: 'How do I receive payments?',
    answer: 'Payments are automatically deposited into your registered bank account weekly. You can also request instant withdrawals from the Earnings screen for a small fee.',
    category: 'payments',
  },
  {
    id: '2',
    question: 'What happens if a passenger cancels?',
    answer: 'If a passenger cancels after you\'ve accepted the ride, you may receive a cancellation fee depending on how long you\'ve been waiting and the distance traveled.',
    category: 'rides',
  },
  {
    id: '3',
    question: 'How do I update my vehicle information?',
    answer: 'Go to Profile > Vehicle Information > Edit. Changes may require approval and verification before taking effect.',
    category: 'account',
  },
  {
    id: '4',
    question: 'What documents do I need to drive?',
    answer: 'You need a valid driver\'s license, vehicle registration, vehicle insurance, and proof of vehicle inspection. All documents must be up to date.',
    category: 'documents',
  },
  {
    id: '5',
    question: 'How are bonuses calculated?',
    answer: 'Bonuses are based on various factors including peak hours, number of completed rides, acceptance rate, and special promotions. Check the Earnings screen for current bonus opportunities.',
    category: 'payments',
  },
  {
    id: '6',
    question: 'What if I have an issue during a ride?',
    answer: 'Use the emergency button in the active ride screen for immediate assistance. For non-urgent issues, you can report them after the ride is complete.',
    category: 'safety',
  },
  {
    id: '7',
    question: 'How do ratings work?',
    answer: 'Passengers rate you after each ride on a 1-5 star scale. Your overall rating is an average of your recent ratings. Maintaining a high rating unlocks premium features and bonuses.',
    category: 'rides',
  },
  {
    id: '8',
    question: 'Can I drive in multiple cities?',
    answer: 'Yes, you can drive in any city where RideFlow operates. However, you may need to complete additional verification for some cities.',
    category: 'account',
  },
];

const CATEGORIES = [
  { id: 'all', label: 'All', icon: 'apps-outline' },
  { id: 'payments', label: 'Payments', icon: 'wallet-outline' },
  { id: 'rides', label: 'Rides', icon: 'car-outline' },
  { id: 'account', label: 'Account', icon: 'person-outline' },
  { id: 'safety', label: 'Safety', icon: 'shield-outline' },
  { id: 'documents', label: 'Documents', icon: 'document-outline' },
];

export function HelpCenterScreen({ navigation }: any) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [expandedFAQ, setExpandedFAQ] = useState<string | null>(null);

  const filteredFAQs = FAQ_ITEMS.filter((item) => {
    const matchesSearch =
      item.question.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.answer.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = selectedCategory === 'all' || item.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  const handleContact = (type: 'phone' | 'email' | 'chat') => {
    switch (type) {
      case 'phone':
        Linking.openURL('tel:+2341234567890');
        break;
      case 'email':
        Linking.openURL('mailto:support@rideflow.com');
        break;
      case 'chat':
        // Navigate to chat support
        navigation.navigate('SupportChat');
        break;
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Icon name="arrow-back" size={24} color="#333" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Help Center</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
        {/* Search */}
        <View style={styles.searchContainer}>
          <Icon name="search-outline" size={20} color="#999" />
          <TextInput
            style={styles.searchInput}
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search for help..."
            placeholderTextColor="#999"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Icon name="close-circle" size={20} color="#999" />
            </TouchableOpacity>
          )}
        </View>

        {/* Quick Actions */}
        <View style={styles.quickActions}>
          <TouchableOpacity style={styles.quickAction} onPress={() => handleContact('phone')}>
            <View style={[styles.quickActionIcon, { backgroundColor: '#34C75915' }]}>
              <Icon name="call-outline" size={24} color="#34C759" />
            </View>
            <Text style={styles.quickActionText}>Call Us</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.quickAction} onPress={() => handleContact('email')}>
            <View style={[styles.quickActionIcon, { backgroundColor: '#007AFF15' }]}>
              <Icon name="mail-outline" size={24} color="#007AFF" />
            </View>
            <Text style={styles.quickActionText}>Email</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.quickAction} onPress={() => handleContact('chat')}>
            <View style={[styles.quickActionIcon, { backgroundColor: '#FF950015' }]}>
              <Icon name="chatbubble-outline" size={24} color="#FF9500" />
            </View>
            <Text style={styles.quickActionText}>Live Chat</Text>
          </TouchableOpacity>
        </View>

        {/* Categories */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoriesContainer}
        >
          {CATEGORIES.map((category) => (
            <TouchableOpacity
              key={category.id}
              style={[
                styles.categoryChip,
                selectedCategory === category.id && styles.categoryChipActive,
              ]}
              onPress={() => setSelectedCategory(category.id)}
            >
              <Icon
                name={category.icon}
                size={16}
                color={selectedCategory === category.id ? '#FFF' : '#666'}
              />
              <Text
                style={[
                  styles.categoryChipText,
                  selectedCategory === category.id && styles.categoryChipTextActive,
                ]}
              >
                {category.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* FAQs */}
        <View style={styles.faqSection}>
          <Text style={styles.sectionTitle}>Frequently Asked Questions</Text>

          {filteredFAQs.map((item) => (
            <TouchableOpacity
              key={item.id}
              style={styles.faqItem}
              onPress={() => setExpandedFAQ(expandedFAQ === item.id ? null : item.id)}
              activeOpacity={0.7}
            >
              <View style={styles.faqHeader}>
                <Text style={styles.faqQuestion}>{item.question}</Text>
                <Icon
                  name={expandedFAQ === item.id ? 'chevron-up' : 'chevron-down'}
                  size={20}
                  color="#999"
                />
              </View>
              {expandedFAQ === item.id && (
                <Text style={styles.faqAnswer}>{item.answer}</Text>
              )}
            </TouchableOpacity>
          ))}

          {filteredFAQs.length === 0 && (
            <View style={styles.emptyContainer}>
              <Icon name="search-outline" size={48} color="#999" />
              <Text style={styles.emptyText}>No results found</Text>
              <Text style={styles.emptySubtext}>Try a different search term</Text>
            </View>
          )}
        </View>

        {/* Additional Resources */}
        <View style={styles.resourcesSection}>
          <Text style={styles.sectionTitle}>Additional Resources</Text>

          <TouchableOpacity style={styles.resourceItem}>
            <View style={[styles.resourceIcon, { backgroundColor: '#007AFF15' }]}>
              <Icon name="book-outline" size={20} color="#007AFF" />
            </View>
            <View style={styles.resourceInfo}>
              <Text style={styles.resourceTitle}>Driver Guidelines</Text>
              <Text style={styles.resourceDescription}>Learn about best practices</Text>
            </View>
            <Icon name="chevron-forward" size={20} color="#999" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.resourceItem}>
            <View style={[styles.resourceIcon, { backgroundColor: '#34C75915' }]}>
              <Icon name="videocam-outline" size={20} color="#34C759" />
            </View>
            <View style={styles.resourceInfo}>
              <Text style={styles.resourceTitle}>Video Tutorials</Text>
              <Text style={styles.resourceDescription}>Watch how-to videos</Text>
            </View>
            <Icon name="chevron-forward" size={20} color="#999" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.resourceItem}>
            <View style={[styles.resourceIcon, { backgroundColor: '#FF950015' }]}>
              <Icon name="people-outline" size={20} color="#FF9500" />
            </View>
            <View style={styles.resourceInfo}>
              <Text style={styles.resourceTitle}>Community Forum</Text>
              <Text style={styles.resourceDescription}>Connect with other drivers</Text>
            </View>
            <Icon name="chevron-forward" size={20} color="#999" />
          </TouchableOpacity>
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
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    margin: 16,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  searchInput: {
    flex: 1,
    paddingVertical: 14,
    paddingHorizontal: 12,
    fontSize: 16,
    color: '#333',
  },
  quickActions: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingHorizontal: 16,
    marginBottom: 16,
  },
  quickAction: {
    alignItems: 'center',
  },
  quickActionIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
  },
  quickActionText: {
    fontSize: 12,
    color: '#666',
    marginTop: 8,
  },
  categoriesContainer: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 8,
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#FFF',
    marginRight: 8,
    gap: 6,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  categoryChipActive: {
    backgroundColor: '#007AFF',
    borderColor: '#007AFF',
  },
  categoryChipText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#666',
  },
  categoryChipTextActive: {
    color: '#FFF',
  },
  faqSection: {
    backgroundColor: '#FFF',
    marginHorizontal: 16,
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1A1A1A',
    marginBottom: 16,
  },
  faqItem: {
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
    paddingVertical: 14,
  },
  faqHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  faqQuestion: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
    color: '#1A1A1A',
    paddingRight: 12,
  },
  faqAnswer: {
    fontSize: 14,
    color: '#666',
    lineHeight: 20,
    marginTop: 12,
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#666',
    marginTop: 12,
  },
  emptySubtext: {
    fontSize: 14,
    color: '#999',
    marginTop: 4,
  },
  resourcesSection: {
    backgroundColor: '#FFF',
    marginHorizontal: 16,
    borderRadius: 16,
    padding: 16,
  },
  resourceItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  resourceIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  resourceInfo: {
    flex: 1,
    marginLeft: 12,
  },
  resourceTitle: {
    fontSize: 15,
    fontWeight: '500',
    color: '#1A1A1A',
  },
  resourceDescription: {
    fontSize: 13,
    color: '#666',
    marginTop: 2,
  },
  bottomPadding: {
    height: 40,
  },
});
