import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Badge } from './Badge';

interface RideCardProps {
  id: string;
  date: string;
  time: string;
  pickup: string;
  dropoff: string;
  fare: string;
  status: 'completed' | 'cancelled' | 'in_progress';
  driverName?: string;
  vehicleType?: string;
  onPress?: () => void;
}

export function RideCard({
  id,
  date,
  time,
  pickup,
  dropoff,
  fare,
  status,
  driverName,
  vehicleType,
  onPress,
}: RideCardProps) {
  const statusConfig = {
    completed: { label: 'Completed', variant: 'success' as const },
    cancelled: { label: 'Cancelled', variant: 'error' as const },
    in_progress: { label: 'In Progress', variant: 'info' as const },
  };

  return (
    <TouchableOpacity
      style={styles.container}
      onPress={onPress}
      activeOpacity={0.8}
      disabled={!onPress}
    >
      <View style={styles.header}>
        <View style={styles.dateTime}>
          <Text style={styles.date}>{date}</Text>
          <Text style={styles.time}>{time}</Text>
        </View>
        <Badge
          label={statusConfig[status].label}
          variant={statusConfig[status].variant}
          size="small"
        />
      </View>

      <View style={styles.route}>
        <View style={styles.locationRow}>
          <View style={styles.dot} />
          <Text style={styles.location} numberOfLines={1}>{pickup}</Text>
        </View>
        <View style={styles.line} />
        <View style={styles.locationRow}>
          <View style={[styles.dot, styles.dropoffDot]} />
          <Text style={styles.location} numberOfLines={1}>{dropoff}</Text>
        </View>
      </View>

      <View style={styles.footer}>
        <View style={styles.details}>
          {driverName && (
            <Text style={styles.detailText}>{driverName}</Text>
          )}
          {vehicleType && (
            <Text style={styles.vehicleType}>{vehicleType}</Text>
          )}
        </View>
        <Text style={styles.fare}>{fare}</Text>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 16,
    marginVertical: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  dateTime: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  date: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1F2937',
  },
  time: {
    fontSize: 12,
    color: '#6B7280',
  },
  route: {
    paddingLeft: 8,
    marginBottom: 12,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#22C55E',
  },
  dropoffDot: {
    backgroundColor: '#EF4444',
  },
  line: {
    width: 1,
    height: 20,
    backgroundColor: '#E5E7EB',
    marginLeft: 4.5,
    marginVertical: 4,
  },
  location: {
    flex: 1,
    fontSize: 14,
    color: '#374151',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  details: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  detailText: {
    fontSize: 13,
    color: '#6B7280',
  },
  vehicleType: {
    fontSize: 12,
    color: '#9CA3AF',
    textTransform: 'capitalize',
  },
  fare: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1F2937',
  },
});
