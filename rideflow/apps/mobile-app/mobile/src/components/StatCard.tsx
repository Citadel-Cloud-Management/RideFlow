import React from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';

interface StatCardProps {
  label: string;
  value: string | number;
  icon?: string;
  trend?: { value: number; isPositive: boolean };
  variant?: 'default' | 'primary' | 'success' | 'warning';
  style?: ViewStyle;
}

export function StatCard({
  label,
  value,
  icon,
  trend,
  variant = 'default',
  style,
}: StatCardProps) {
  return (
    <View style={[styles.container, styles[variant], style]}>
      {icon && <Text style={styles.icon}>{icon}</Text>}
      <Text style={[styles.value, styles[`${variant}Value`]]}>{value}</Text>
      <Text style={[styles.label, styles[`${variant}Label`]]}>{label}</Text>
      {trend && (
        <View style={[styles.trend, trend.isPositive ? styles.trendUp : styles.trendDown]}>
          <Text style={styles.trendText}>
            {trend.isPositive ? '↑' : '↓'} {Math.abs(trend.value)}%
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    borderRadius: 16,
    alignItems: 'center',
    minWidth: 100,
  },
  default: {
    backgroundColor: '#F3F4F6',
  },
  primary: {
    backgroundColor: '#1A1A2E',
  },
  success: {
    backgroundColor: '#DCFCE7',
  },
  warning: {
    backgroundColor: '#FEF3C7',
  },
  icon: {
    fontSize: 24,
    marginBottom: 8,
  },
  value: {
    fontSize: 24,
    fontWeight: 'bold',
  },
  defaultValue: {
    color: '#1F2937',
  },
  primaryValue: {
    color: '#FFFFFF',
  },
  successValue: {
    color: '#166534',
  },
  warningValue: {
    color: '#92400E',
  },
  label: {
    fontSize: 12,
    marginTop: 4,
  },
  defaultLabel: {
    color: '#6B7280',
  },
  primaryLabel: {
    color: 'rgba(255,255,255,0.7)',
  },
  successLabel: {
    color: '#166534',
  },
  warningLabel: {
    color: '#92400E',
  },
  trend: {
    marginTop: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
  },
  trendUp: {
    backgroundColor: '#DCFCE7',
  },
  trendDown: {
    backgroundColor: '#FEE2E2',
  },
  trendText: {
    fontSize: 10,
    fontWeight: '600',
  },
});
