import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import { api } from '../../services/api';

interface VehicleInfo {
  make: string;
  model: string;
  year: string;
  color: string;
  licensePlate: string;
  vehicleType: string;
}

const VEHICLE_TYPES = [
  { id: 'economy', label: 'Economy', description: 'Affordable rides' },
  { id: 'comfort', label: 'Comfort', description: 'Mid-range vehicles' },
  { id: 'premium', label: 'Premium', description: 'Luxury vehicles' },
  { id: 'xl', label: 'XL', description: 'Larger vehicles for groups' },
];

export function EditVehicleScreen({ navigation }: any) {
  const [vehicle, setVehicle] = useState<VehicleInfo>({
    make: '',
    model: '',
    year: '',
    color: '',
    licensePlate: '',
    vehicleType: 'comfort',
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    loadVehicleInfo();
  }, []);

  const loadVehicleInfo = async () => {
    try {
      setIsLoading(true);
      const response = await api.get('/drivers/vehicle');
      if (response.data) {
        setVehicle({
          make: response.data.make || '',
          model: response.data.model || '',
          year: response.data.year?.toString() || '',
          color: response.data.color || '',
          licensePlate: response.data.licensePlate || '',
          vehicleType: response.data.vehicleType || 'comfort',
        });
      }
    } catch (error) {
      console.error('Failed to load vehicle info:', error);
      // Mock data for development
      setVehicle({
        make: 'Toyota',
        model: 'Camry',
        year: '2020',
        color: 'Black',
        licensePlate: 'ABC-123-XY',
        vehicleType: 'comfort',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async () => {
    // Validation
    if (!vehicle.make.trim()) {
      Alert.alert('Error', 'Please enter the vehicle make');
      return;
    }
    if (!vehicle.model.trim()) {
      Alert.alert('Error', 'Please enter the vehicle model');
      return;
    }
    if (!vehicle.year.trim() || isNaN(parseInt(vehicle.year))) {
      Alert.alert('Error', 'Please enter a valid year');
      return;
    }
    if (!vehicle.color.trim()) {
      Alert.alert('Error', 'Please enter the vehicle color');
      return;
    }
    if (!vehicle.licensePlate.trim()) {
      Alert.alert('Error', 'Please enter the license plate number');
      return;
    }

    setIsSaving(true);
    try {
      await api.patch('/drivers/vehicle', {
        ...vehicle,
        year: parseInt(vehicle.year),
      });

      Alert.alert('Success', 'Vehicle information updated successfully', [
        { text: 'OK', onPress: () => navigation.goBack() },
      ]);
    } catch (error) {
      Alert.alert('Error', 'Failed to update vehicle information');
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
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
        <Text style={styles.headerTitle}>Edit Vehicle</Text>
        <TouchableOpacity onPress={handleSave} disabled={isSaving}>
          {isSaving ? (
            <ActivityIndicator size="small" color="#007AFF" />
          ) : (
            <Text style={styles.saveButton}>Save</Text>
          )}
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
        {/* Vehicle Details */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Vehicle Details</Text>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Make</Text>
            <TextInput
              style={styles.input}
              value={vehicle.make}
              onChangeText={(text) => setVehicle((prev) => ({ ...prev, make: text }))}
              placeholder="e.g., Toyota"
              placeholderTextColor="#999"
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Model</Text>
            <TextInput
              style={styles.input}
              value={vehicle.model}
              onChangeText={(text) => setVehicle((prev) => ({ ...prev, model: text }))}
              placeholder="e.g., Camry"
              placeholderTextColor="#999"
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Year</Text>
            <TextInput
              style={styles.input}
              value={vehicle.year}
              onChangeText={(text) => setVehicle((prev) => ({ ...prev, year: text }))}
              placeholder="e.g., 2020"
              keyboardType="numeric"
              maxLength={4}
              placeholderTextColor="#999"
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Color</Text>
            <TextInput
              style={styles.input}
              value={vehicle.color}
              onChangeText={(text) => setVehicle((prev) => ({ ...prev, color: text }))}
              placeholder="e.g., Black"
              placeholderTextColor="#999"
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>License Plate</Text>
            <TextInput
              style={styles.input}
              value={vehicle.licensePlate}
              onChangeText={(text) =>
                setVehicle((prev) => ({ ...prev, licensePlate: text.toUpperCase() }))
              }
              placeholder="e.g., ABC-123-XY"
              autoCapitalize="characters"
              placeholderTextColor="#999"
            />
          </View>
        </View>

        {/* Vehicle Type */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Vehicle Type</Text>
          <Text style={styles.sectionDescription}>
            Select the category that best fits your vehicle
          </Text>

          {VEHICLE_TYPES.map((type) => (
            <TouchableOpacity
              key={type.id}
              style={[
                styles.typeCard,
                vehicle.vehicleType === type.id && styles.typeCardSelected,
              ]}
              onPress={() => setVehicle((prev) => ({ ...prev, vehicleType: type.id }))}
            >
              <View style={styles.typeInfo}>
                <Text style={styles.typeLabel}>{type.label}</Text>
                <Text style={styles.typeDescription}>{type.description}</Text>
              </View>
              <View
                style={[
                  styles.radioButton,
                  vehicle.vehicleType === type.id && styles.radioButtonSelected,
                ]}
              >
                {vehicle.vehicleType === type.id && (
                  <Icon name="checkmark" size={14} color="#FFF" />
                )}
              </View>
            </TouchableOpacity>
          ))}
        </View>

        {/* Info */}
        <View style={styles.infoContainer}>
          <Icon name="information-circle-outline" size={20} color="#666" />
          <Text style={styles.infoText}>
            Changes to vehicle information may require verification and approval before taking effect.
          </Text>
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
  saveButton: {
    fontSize: 16,
    fontWeight: '600',
    color: '#007AFF',
  },
  scrollView: {
    flex: 1,
  },
  section: {
    backgroundColor: '#FFF',
    margin: 16,
    marginBottom: 0,
    borderRadius: 16,
    padding: 20,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1A1A1A',
    marginBottom: 4,
  },
  sectionDescription: {
    fontSize: 13,
    color: '#666',
    marginBottom: 16,
  },
  inputGroup: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 13,
    color: '#666',
    marginBottom: 6,
  },
  input: {
    backgroundColor: '#F8F9FA',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 16,
    color: '#333',
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  typeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8F9FA',
    padding: 16,
    borderRadius: 12,
    marginBottom: 12,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  typeCardSelected: {
    borderColor: '#007AFF',
    backgroundColor: '#E6F0FF',
  },
  typeInfo: {
    flex: 1,
  },
  typeLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1A1A1A',
  },
  typeDescription: {
    fontSize: 13,
    color: '#666',
    marginTop: 2,
  },
  radioButton: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#D0D0D0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  radioButtonSelected: {
    backgroundColor: '#007AFF',
    borderColor: '#007AFF',
  },
  infoContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 20,
    paddingTop: 16,
    gap: 8,
  },
  infoText: {
    flex: 1,
    fontSize: 13,
    color: '#666',
    lineHeight: 18,
  },
  bottomPadding: {
    height: 40,
  },
});
