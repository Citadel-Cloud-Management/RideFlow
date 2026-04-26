import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
  Modal,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import { api } from '../../services/api';

interface SavedPlace {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  type: 'home' | 'work' | 'favorite';
  icon?: string;
  createdAt: string;
}

interface PlaceSearchResult {
  placeId: string;
  description: string;
  mainText: string;
  secondaryText: string;
}

const PLACE_TYPES = [
  { type: 'home' as const, icon: 'home-outline', label: 'Home', color: '#007AFF' },
  { type: 'work' as const, icon: 'briefcase-outline', label: 'Work', color: '#34C759' },
  { type: 'favorite' as const, icon: 'heart-outline', label: 'Favorite', color: '#FF3B30' },
];

export function SavedPlacesScreen({ navigation }: any) {
  const [places, setPlaces] = useState<SavedPlace[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isAddModalVisible, setIsAddModalVisible] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PlaceSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [selectedType, setSelectedType] = useState<'home' | 'work' | 'favorite'>('favorite');
  const [placeName, setPlaceName] = useState('');
  const [selectedPlace, setSelectedPlace] = useState<PlaceSearchResult | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    loadSavedPlaces();
  }, []);

  useEffect(() => {
    const debounceTimer = setTimeout(() => {
      if (searchQuery.length >= 3) {
        searchPlaces();
      } else {
        setSearchResults([]);
      }
    }, 300);

    return () => clearTimeout(debounceTimer);
  }, [searchQuery]);

  const loadSavedPlaces = async () => {
    try {
      setIsLoading(true);
      const response = await api.get('/users/saved-places');
      setPlaces(response.data || []);
    } catch (error) {
      console.error('Failed to load saved places:', error);
      // Mock data for development
      setPlaces([
        {
          id: '1',
          name: 'Home',
          address: '123 Main Street, Lagos',
          lat: 6.5244,
          lng: 3.3792,
          type: 'home',
          createdAt: new Date().toISOString(),
        },
        {
          id: '2',
          name: 'Office',
          address: '456 Victoria Island, Lagos',
          lat: 6.4281,
          lng: 3.4219,
          type: 'work',
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const searchPlaces = async () => {
    setIsSearching(true);
    try {
      const response = await api.get('/places/search', {
        params: { query: searchQuery },
      });
      setSearchResults(response.data.predictions || []);
    } catch (error) {
      console.error('Search error:', error);
      // Mock search results for development
      setSearchResults([
        {
          placeId: 'mock_1',
          description: `${searchQuery} - Lagos, Nigeria`,
          mainText: searchQuery,
          secondaryText: 'Lagos, Nigeria',
        },
      ]);
    } finally {
      setIsSearching(false);
    }
  };

  const handleSelectSearchResult = (result: PlaceSearchResult) => {
    setSelectedPlace(result);
    setSearchQuery(result.mainText);
    setSearchResults([]);
  };

  const handleSavePlace = async () => {
    if (!selectedPlace && searchQuery.length < 3) {
      Alert.alert('Error', 'Please select a valid location');
      return;
    }

    if (selectedType === 'favorite' && !placeName.trim()) {
      Alert.alert('Error', 'Please enter a name for this place');
      return;
    }

    setIsSaving(true);
    try {
      const placeDetails = await api.get('/places/details', {
        params: { placeId: selectedPlace?.placeId },
      });

      const newPlace = {
        name: selectedType === 'favorite' ? placeName : PLACE_TYPES.find(t => t.type === selectedType)?.label,
        address: selectedPlace?.description || searchQuery,
        lat: placeDetails.data?.lat || 6.5244,
        lng: placeDetails.data?.lng || 3.3792,
        type: selectedType,
      };

      await api.post('/users/saved-places', newPlace);

      setPlaces((prev) => [
        ...prev,
        { ...newPlace, id: Date.now().toString(), createdAt: new Date().toISOString() } as SavedPlace,
      ]);

      resetModal();
      Alert.alert('Success', 'Place saved successfully');
    } catch (error) {
      console.error('Failed to save place:', error);
      // Still add locally for development
      const newPlace: SavedPlace = {
        id: Date.now().toString(),
        name: selectedType === 'favorite' ? placeName : PLACE_TYPES.find(t => t.type === selectedType)?.label || '',
        address: selectedPlace?.description || searchQuery,
        lat: 6.5244,
        lng: 3.3792,
        type: selectedType,
        createdAt: new Date().toISOString(),
      };
      setPlaces((prev) => [...prev, newPlace]);
      resetModal();
    } finally {
      setIsSaving(false);
    }
  };

  const resetModal = () => {
    setIsAddModalVisible(false);
    setSearchQuery('');
    setSearchResults([]);
    setSelectedType('favorite');
    setPlaceName('');
    setSelectedPlace(null);
  };

  const handleDeletePlace = (place: SavedPlace) => {
    Alert.alert(
      'Delete Place',
      `Are you sure you want to delete "${place.name}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/users/saved-places/${place.id}`);
              setPlaces((prev) => prev.filter((p) => p.id !== place.id));
            } catch (error) {
              setPlaces((prev) => prev.filter((p) => p.id !== place.id));
            }
          },
        },
      ]
    );
  };

  const handleSelectPlace = (place: SavedPlace) => {
    navigation.navigate('BookRide', {
      destination: {
        address: place.address,
        lat: place.lat,
        lng: place.lng,
      },
    });
  };

  const getPlaceIcon = (type: string) => {
    const placeType = PLACE_TYPES.find((t) => t.type === type);
    return placeType?.icon || 'location-outline';
  };

  const getPlaceColor = (type: string) => {
    const placeType = PLACE_TYPES.find((t) => t.type === type);
    return placeType?.color || '#666';
  };

  const renderPlaceItem = ({ item }: { item: SavedPlace }) => (
    <TouchableOpacity
      style={styles.placeCard}
      onPress={() => handleSelectPlace(item)}
      activeOpacity={0.7}
    >
      <View style={[styles.placeIconContainer, { backgroundColor: `${getPlaceColor(item.type)}15` }]}>
        <Icon name={getPlaceIcon(item.type)} size={24} color={getPlaceColor(item.type)} />
      </View>
      <View style={styles.placeInfo}>
        <Text style={styles.placeName}>{item.name}</Text>
        <Text style={styles.placeAddress} numberOfLines={1}>
          {item.address}
        </Text>
      </View>
      <TouchableOpacity
        style={styles.deleteButton}
        onPress={() => handleDeletePlace(item)}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
      >
        <Icon name="trash-outline" size={20} color="#FF3B30" />
      </TouchableOpacity>
    </TouchableOpacity>
  );

  const renderEmptyState = () => (
    <View style={styles.emptyContainer}>
      <Icon name="location-outline" size={64} color="#DDD" />
      <Text style={styles.emptyTitle}>No saved places</Text>
      <Text style={styles.emptySubtitle}>
        Add your frequently visited locations for quick access
      </Text>
    </View>
  );

  const renderAddModal = () => (
    <Modal
      visible={isAddModalVisible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={resetModal}
    >
      <SafeAreaView style={styles.modalContainer} edges={['top']}>
        <View style={styles.modalHeader}>
          <TouchableOpacity onPress={resetModal}>
            <Icon name="close" size={24} color="#333" />
          </TouchableOpacity>
          <Text style={styles.modalTitle}>Add Place</Text>
          <View style={styles.headerSpacer} />
        </View>

        {/* Place Type Selection */}
        <View style={styles.typeSelection}>
          <Text style={styles.sectionLabel}>Place Type</Text>
          <View style={styles.typeButtons}>
            {PLACE_TYPES.map((typeOption) => (
              <TouchableOpacity
                key={typeOption.type}
                style={[
                  styles.typeButton,
                  selectedType === typeOption.type && {
                    backgroundColor: `${typeOption.color}15`,
                    borderColor: typeOption.color,
                  },
                ]}
                onPress={() => setSelectedType(typeOption.type)}
              >
                <Icon
                  name={typeOption.icon}
                  size={20}
                  color={selectedType === typeOption.type ? typeOption.color : '#666'}
                />
                <Text
                  style={[
                    styles.typeButtonText,
                    selectedType === typeOption.type && { color: typeOption.color },
                  ]}
                >
                  {typeOption.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Custom Name (for favorites) */}
        {selectedType === 'favorite' && (
          <View style={styles.inputSection}>
            <Text style={styles.sectionLabel}>Place Name</Text>
            <TextInput
              style={styles.textInput}
              placeholder="e.g., Gym, Mom's House"
              value={placeName}
              onChangeText={setPlaceName}
            />
          </View>
        )}

        {/* Location Search */}
        <View style={styles.inputSection}>
          <Text style={styles.sectionLabel}>Location</Text>
          <View style={styles.searchContainer}>
            <Icon name="search-outline" size={20} color="#666" />
            <TextInput
              style={styles.searchInput}
              placeholder="Search for a location"
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCorrect={false}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <Icon name="close-circle" size={20} color="#999" />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Search Results */}
        {isSearching ? (
          <View style={styles.searchingContainer}>
            <ActivityIndicator size="small" color="#007AFF" />
            <Text style={styles.searchingText}>Searching...</Text>
          </View>
        ) : (
          <FlatList
            data={searchResults}
            keyExtractor={(item) => item.placeId}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={styles.searchResultItem}
                onPress={() => handleSelectSearchResult(item)}
              >
                <Icon name="location-outline" size={20} color="#666" />
                <View style={styles.searchResultText}>
                  <Text style={styles.searchResultMain}>{item.mainText}</Text>
                  <Text style={styles.searchResultSecondary}>{item.secondaryText}</Text>
                </View>
              </TouchableOpacity>
            )}
            style={styles.searchResultsList}
            keyboardShouldPersistTaps="handled"
          />
        )}

        {/* Save Button */}
        <View style={styles.modalFooter}>
          <TouchableOpacity
            style={[
              styles.saveButton,
              (!selectedPlace && searchQuery.length < 3) && styles.saveButtonDisabled,
            ]}
            onPress={handleSavePlace}
            disabled={isSaving || (!selectedPlace && searchQuery.length < 3)}
          >
            {isSaving ? (
              <ActivityIndicator color="#FFF" />
            ) : (
              <Text style={styles.saveButtonText}>Save Place</Text>
            )}
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </Modal>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Icon name="arrow-back" size={24} color="#333" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Saved Places</Text>
        <TouchableOpacity onPress={() => setIsAddModalVisible(true)}>
          <Icon name="add" size={24} color="#007AFF" />
        </TouchableOpacity>
      </View>

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#007AFF" />
        </View>
      ) : (
        <FlatList
          data={places}
          renderItem={renderPlaceItem}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContainer}
          ListEmptyComponent={renderEmptyState}
          showsVerticalScrollIndicator={false}
        />
      )}

      {renderAddModal()}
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
  headerSpacer: {
    width: 24,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listContainer: {
    padding: 16,
    paddingBottom: 32,
  },
  placeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.08,
        shadowRadius: 8,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  placeIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  placeInfo: {
    flex: 1,
    marginLeft: 12,
  },
  placeName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1A1A1A',
  },
  placeAddress: {
    fontSize: 14,
    color: '#666',
    marginTop: 2,
  },
  deleteButton: {
    padding: 8,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 60,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: '#1A1A1A',
    marginTop: 16,
  },
  emptySubtitle: {
    fontSize: 14,
    color: '#666',
    marginTop: 8,
    textAlign: 'center',
    paddingHorizontal: 40,
  },
  modalContainer: {
    flex: 1,
    backgroundColor: '#FFF',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1A1A1A',
  },
  typeSelection: {
    padding: 16,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#666',
    marginBottom: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  typeButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  typeButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    gap: 6,
  },
  typeButtonText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#666',
  },
  inputSection: {
    paddingHorizontal: 16,
    marginBottom: 16,
  },
  textInput: {
    backgroundColor: '#F8F9FA',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 14,
    fontSize: 16,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8F9FA',
    borderRadius: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  searchInput: {
    flex: 1,
    paddingVertical: 14,
    marginLeft: 8,
    fontSize: 16,
  },
  searchingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 20,
    gap: 8,
  },
  searchingText: {
    fontSize: 14,
    color: '#666',
  },
  searchResultsList: {
    flex: 1,
    paddingHorizontal: 16,
  },
  searchResultItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  searchResultText: {
    flex: 1,
    marginLeft: 12,
  },
  searchResultMain: {
    fontSize: 16,
    color: '#1A1A1A',
  },
  searchResultSecondary: {
    fontSize: 13,
    color: '#666',
    marginTop: 2,
  },
  modalFooter: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
  },
  saveButton: {
    backgroundColor: '#007AFF',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
  },
  saveButtonDisabled: {
    backgroundColor: '#B0B0B0',
  },
  saveButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFF',
  },
});
