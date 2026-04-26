import React from 'react';
import { TouchableOpacity, Text, StyleSheet, ViewStyle } from 'react-native';

interface QuickActionProps {
  icon: string;
  label: string;
  onPress: () => void;
  variant?: 'default' | 'primary' | 'accent';
  style?: ViewStyle;
}

export function QuickAction({
  icon,
  label,
  onPress,
  variant = 'default',
  style,
}: QuickActionProps) {
  return (
    <TouchableOpacity
      style={[styles.container, styles[variant], style]}
      onPress={onPress}
      activeOpacity={0.8}
    >
      <Text style={styles.icon}>{icon}</Text>
      <Text style={[styles.label, styles[`${variant}Label`]]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    borderRadius: 16,
    minWidth: 80,
  },
  default: {
    backgroundColor: '#F3F4F6',
  },
  primary: {
    backgroundColor: '#1A1A2E',
  },
  accent: {
    backgroundColor: '#FEF3C7',
  },
  icon: {
    fontSize: 28,
    marginBottom: 8,
  },
  label: {
    fontSize: 12,
    fontWeight: '500',
    textAlign: 'center',
  },
  defaultLabel: {
    color: '#374151',
  },
  primaryLabel: {
    color: '#FFFFFF',
  },
  accentLabel: {
    color: '#92400E',
  },
});
